-- =============================================================================
-- Admin analytics in US Central time.
--
-- Problem: analytics RPCs bucketed by UTC day while the admin Students list
-- showed browser-local dates, so "sign-ups today" disagreed (9 vs 7 on
-- 2026-12-02: two sign-ups were the evening of Dec 1 Central).
--
-- Decision: EVERY admin analytics bucket, range boundary, cohort and label uses
-- US Central time (IANA America/Chicago, DST-aware), whatever the viewer's
-- browser zone. One source of truth: public.analytics_tz(). Client mirror:
-- src/lib/analytics/centralTime.ts (ANALYTICS_TZ).
--
-- Conventions kept stable for the client:
--   * Range filters stay timestamptz comparisons, half-open [since, until),
--     against the instants the client sends. The filtered column is never
--     wrapped in a function in WHERE (indexes stay usable); conversion happens
--     only in SELECT / GROUP BY.
--   * Series buckets (get_student_timeseries, get_admin_time_series) stay
--     timestamptz: the instant of CENTRAL midnight at the start of the
--     day / Monday-start week / month (hour = the hour instant). Days are
--     therefore 23h or 25h apart across the March / November DST changes.
--   * Day-valued outputs stay `date` (Central calendar day): get_growth_overview
--     signups.daily[].day, get_retention_cohorts.cohort_week (Central Monday),
--     get_data_health zero_day_ranges, admin_saved_alerts_stats events_by_week.
--   * Rolling windows (now() - interval '7 days', "within 7 days of sign-up")
--     are elapsed time, not calendar buckets, and are unchanged.
--
-- Function bodies below are the live production definitions (pg_get_functiondef,
-- 2026-12-02) with only the bucketing lines edited. Guards
-- (analytics_assert_admin / assert_admin), SECURITY DEFINER, search_path, SET
-- options and grants are unchanged (CREATE OR REPLACE keeps existing grants).
-- No stored data is touched. Idempotent: safe to re-run.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.analytics_tz()
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$ SELECT 'America/Chicago'::text $$;

-- Central calendar day of an instant.
CREATE OR REPLACE FUNCTION public.analytics_day(p_ts timestamptz)
RETURNS date LANGUAGE sql STABLE PARALLEL SAFE SET search_path TO 'public', 'pg_temp'
AS $$ SELECT (p_ts AT TIME ZONE public.analytics_tz())::date $$;

-- The instant of Central midnight at the start of a Central calendar day.
CREATE OR REPLACE FUNCTION public.analytics_day_start(p_day date)
RETURNS timestamptz LANGUAGE sql STABLE PARALLEL SAFE SET search_path TO 'public', 'pg_temp'
AS $$ SELECT p_day::timestamp AT TIME ZONE public.analytics_tz() $$;

-- Start instant of the Central hour/day/week(Monday)/month containing p_ts.
-- Hours are plain UTC-hour instants (all Central offsets are whole hours).
CREATE OR REPLACE FUNCTION public.analytics_bucket(p_g text, p_ts timestamptz)
RETURNS timestamptz LANGUAGE sql STABLE PARALLEL SAFE SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT CASE WHEN p_g = 'hour'
              THEN date_trunc('hour', p_ts AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
              ELSE date_trunc(p_g, p_ts AT TIME ZONE public.analytics_tz()) AT TIME ZONE public.analytics_tz()
         END
$$;

-- Every bucket (start, exclusive end) covering [p_since, p_until), Central-aligned.
CREATE OR REPLACE FUNCTION public.analytics_bucket_series(p_g text, p_since timestamptz, p_until timestamptz)
RETURNS TABLE(b_start timestamptz, b_end timestamptz)
LANGUAGE sql STABLE PARALLEL SAFE SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT gs AT TIME ZONE public.analytics_tz(),
         (gs + ('1 ' || p_g)::interval) AT TIME ZONE public.analytics_tz()
    FROM generate_series(date_trunc(p_g, p_since AT TIME ZONE public.analytics_tz()),
                         (p_until - interval '1 microsecond') AT TIME ZONE public.analytics_tz(),
                         ('1 ' || p_g)::interval) gs
   WHERE p_g <> 'hour'
  UNION ALL
  SELECT h, h + interval '1 hour'
    FROM generate_series(public.analytics_bucket('hour', p_since), p_until - interval '1 microsecond', interval '1 hour') h
   WHERE p_g = 'hour'
$$;

-- Internal helpers: only SECURITY DEFINER analytics functions call them.
REVOKE ALL ON FUNCTION public.analytics_tz() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.analytics_day(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.analytics_day_start(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.analytics_bucket(text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.analytics_bucket_series(text, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_tz() TO service_role;
GRANT EXECUTE ON FUNCTION public.analytics_day(timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.analytics_day_start(date) TO service_role;
GRANT EXECUTE ON FUNCTION public.analytics_bucket(text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.analytics_bucket_series(text, timestamptz, timestamptz) TO service_role;


CREATE OR REPLACE FUNCTION public._analytics_period_metrics(p_since timestamp with time zone, p_until timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH st AS MATERIALIZED (
    SELECT s.id, s.created_at FROM public.analytics_students s
  ), ev AS MATERIALIZED (
    SELECT coalesce(e.anon_id::text, e.session_id) AS vkey,
           coalesce(e.session_key::text, e.session_id) AS skey,
           e.user_id, e.event_type, e.page_url, e.created_at
      FROM public.analytics_clean_events e
     WHERE e.created_at >= p_since AND e.created_at < p_until
       AND (e.user_id IS NULL OR e.user_id IN (SELECT st.id FROM st))
  )
  SELECT jsonb_build_object(
    'visitors',               (SELECT count(DISTINCT ev.vkey) FROM ev),
    'anon_visitors',          (SELECT count(DISTINCT ev.vkey) FROM ev WHERE ev.user_id IS NULL),
    'sessions',               (SELECT count(DISTINCT ev.skey) FROM ev),
    'page_views',             (SELECT count(*) FROM ev WHERE ev.event_type = 'page_view'),
    'new_signups',            (SELECT count(*) FROM st WHERE st.created_at >= p_since AND st.created_at < p_until),
    'active_students',        (SELECT count(DISTINCT ev.user_id) FROM ev WHERE ev.user_id IS NOT NULL),
    'returning_students',     (SELECT count(*) FROM (
                                 SELECT ev.user_id FROM ev WHERE ev.user_id IS NOT NULL
                                  GROUP BY ev.user_id
                                 HAVING count(DISTINCT public.analytics_day(ev.created_at)) >= 2) r),
    'opportunity_views',      (SELECT count(*) FROM ev WHERE ev.event_type = 'opportunity_viewed'),
    'opportunity_page_views', (SELECT count(*) FROM ev WHERE ev.event_type = 'page_view'
                                 AND public.analytics_path(ev.page_url) ~ '^/opportunities/[^/]+$'),
    'searches',               (SELECT count(*) FROM ev WHERE ev.event_type = 'opportunity_search'),
    'outbound_apply_clicks',  (SELECT count(*) FROM ev WHERE ev.event_type = 'outbound_apply_click'),
    'apply_started',          (SELECT count(*) FROM ev WHERE ev.event_type IN ('apply_started', 'apply_link_clicked')),
    'saves',                  (SELECT count(*) FROM public.saved_opportunities so JOIN st ON st.id = so.user_id
                                WHERE so.created_at >= p_since AND so.created_at < p_until),
    'hours_logged',           (SELECT coalesce(sum(x.hours), 0) FROM public.experience_entries x JOIN st ON st.id = x.user_id
                                WHERE x.created_at >= p_since AND x.created_at < p_until),
    'hours_entries',          (SELECT count(*) FROM public.experience_entries x JOIN st ON st.id = x.user_id
                                WHERE x.created_at >= p_since AND x.created_at < p_until),
    'applications',           (SELECT count(*) FROM public.student_applications a JOIN st ON st.id = a.student_id
                                WHERE a.submitted_at >= p_since AND a.submitted_at < p_until)
  )
$function$;

CREATE OR REPLACE FUNCTION public.get_student_timeseries(p_metric text, p_since timestamp with time zone DEFAULT (now() - '30 days'::interval), p_until timestamp with time zone DEFAULT now(), p_granularity text DEFAULT 'day'::text)
 RETURNS TABLE(bucket timestamp with time zone, value numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'UTC'
AS $function$
#variable_conflict use_column
DECLARE
  v_g text := lower(coalesce(p_granularity, 'day'));
  v_m text := lower(coalesce(p_metric, ''));
  v_since timestamptz := coalesce(p_since, now() - interval '30 days');
  v_until timestamptz := coalesce(p_until, now());
  v_step interval;
BEGIN
  PERFORM public.analytics_assert_admin();
  IF v_g NOT IN ('hour', 'day', 'week', 'month') THEN
    RAISE EXCEPTION 'p_granularity must be hour|day|week|month';
  END IF;
  IF v_m NOT IN ('visitors', 'sessions', 'page_views', 'signups', 'active_students', 'opportunity_views',
                 'outbound_apply_clicks', 'searches', 'saves', 'hours_logged', 'applications', 'wau', 'mau') THEN
    RAISE EXCEPTION 'Unknown metric %', p_metric;
  END IF;
  IF v_until <= v_since THEN
    RAISE EXCEPTION 'p_until must be after p_since';
  END IF;
  v_step := ('1 ' || v_g)::interval;
  IF extract(epoch FROM (v_until - v_since)) / extract(epoch FROM v_step) > 1000 THEN
    RAISE EXCEPTION 'Too many buckets; use a coarser granularity';
  END IF;

  IF v_m IN ('wau', 'mau') THEN
    RETURN QUERY
    WITH st AS MATERIALIZED (
      SELECT s.id FROM public.analytics_students s
    ), ue AS MATERIALIZED (
      SELECT e.user_id, e.created_at
        FROM public.analytics_clean_events e
        JOIN st ON st.id = e.user_id
       WHERE e.created_at >= v_since - interval '30 days'
         AND e.created_at <  v_until
    )
    SELECT b.b_start,
           (SELECT count(DISTINCT ue.user_id)
              FROM ue
             WHERE ue.created_at <  least(b.b_end, v_until)
               AND ue.created_at >= least(b.b_end, v_until)
                                    - CASE WHEN v_m = 'wau' THEN interval '7 days' ELSE interval '30 days' END
           )::numeric
      FROM public.analytics_bucket_series(v_g, v_since, v_until) AS b
     ORDER BY 1;
    RETURN;
  END IF;

  RETURN QUERY
  WITH b AS (
    SELECT x.b_start AS bk FROM public.analytics_bucket_series(v_g, v_since, v_until) x
  ), st AS MATERIALIZED (
    SELECT s.id, s.created_at FROM public.analytics_students s
  ), ev AS (
    SELECT public.analytics_bucket(v_g, e.created_at) AS bk,
           coalesce(e.anon_id::text, e.session_id) AS vkey,
           coalesce(e.session_key::text, e.session_id) AS skey,
           e.user_id, e.event_type
      FROM public.analytics_clean_events e
     WHERE v_m IN ('visitors', 'sessions', 'page_views', 'active_students', 'opportunity_views', 'outbound_apply_clicks', 'searches')
       AND e.created_at >= v_since AND e.created_at < v_until
       AND (e.user_id IS NULL OR e.user_id IN (SELECT st.id FROM st))
  ), agg AS (
    SELECT ev.bk,
           (CASE v_m
              WHEN 'visitors' THEN count(DISTINCT ev.vkey)
              WHEN 'sessions' THEN count(DISTINCT ev.skey)
              WHEN 'page_views' THEN count(*) FILTER (WHERE ev.event_type = 'page_view')
              WHEN 'active_students' THEN count(DISTINCT ev.user_id)
              WHEN 'opportunity_views' THEN count(*) FILTER (WHERE ev.event_type = 'opportunity_viewed')
              WHEN 'outbound_apply_clicks' THEN count(*) FILTER (WHERE ev.event_type = 'outbound_apply_click')
              WHEN 'searches' THEN count(*) FILTER (WHERE ev.event_type = 'opportunity_search')
            END)::numeric AS v
      FROM ev GROUP BY ev.bk
    UNION ALL
    SELECT public.analytics_bucket(v_g, st.created_at), count(*)::numeric
      FROM st WHERE v_m = 'signups' AND st.created_at >= v_since AND st.created_at < v_until
     GROUP BY 1
    UNION ALL
    SELECT public.analytics_bucket(v_g, so.created_at), count(*)::numeric
      FROM public.saved_opportunities so JOIN st ON st.id = so.user_id
     WHERE v_m = 'saves' AND so.created_at >= v_since AND so.created_at < v_until
     GROUP BY 1
    UNION ALL
    SELECT public.analytics_bucket(v_g, x.created_at), coalesce(sum(x.hours), 0)::numeric
      FROM public.experience_entries x JOIN st ON st.id = x.user_id
     WHERE v_m = 'hours_logged' AND x.created_at >= v_since AND x.created_at < v_until
     GROUP BY 1
    UNION ALL
    SELECT public.analytics_bucket(v_g, a.submitted_at), count(*)::numeric
      FROM public.student_applications a JOIN st ON st.id = a.student_id
     WHERE v_m = 'applications' AND a.submitted_at >= v_since AND a.submitted_at < v_until
     GROUP BY 1
  )
  SELECT b.bk, coalesce(sum(agg.v), 0)::numeric
    FROM b LEFT JOIN agg ON agg.bk = b.bk
   GROUP BY b.bk
   ORDER BY b.bk;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_retention_cohorts(p_weeks integer DEFAULT 12)
 RETURNS TABLE(cohort_week date, cohort_size bigint, week_offset integer, active_users bigint, retention numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
 SET "TimeZone" TO 'UTC'
AS $function$
#variable_conflict use_column
DECLARE
  v_w int := least(greatest(coalesce(p_weeks, 12), 1), 52);
BEGIN
  PERFORM public.analytics_assert_admin();

  RETURN QUERY
  WITH c AS MATERIALIZED (
    SELECT s.id AS uid, (date_trunc('week', s.created_at AT TIME ZONE public.analytics_tz()))::date AS cw
      FROM public.analytics_students s
     WHERE s.created_at >= (date_trunc('week', now() AT TIME ZONE public.analytics_tz()) - make_interval(weeks => v_w - 1)) AT TIME ZONE public.analytics_tz()
  ), act AS (
    SELECT e.user_id AS uid, (date_trunc('week', e.created_at AT TIME ZONE public.analytics_tz()))::date AS aw
      FROM public.analytics_clean_events e WHERE e.user_id IN (SELECT c.uid FROM c)
    UNION
    SELECT so.user_id, (date_trunc('week', so.created_at AT TIME ZONE public.analytics_tz()))::date
      FROM public.saved_opportunities so WHERE so.user_id IN (SELECT c.uid FROM c)
    UNION
    SELECT x.user_id, (date_trunc('week', x.created_at AT TIME ZONE public.analytics_tz()))::date
      FROM public.experience_entries x WHERE x.user_id IN (SELECT c.uid FROM c)
    UNION
    SELECT u.id, (date_trunc('week', u.last_sign_in_at AT TIME ZONE public.analytics_tz()))::date
      FROM auth.users u WHERE u.id IN (SELECT c.uid FROM c) AND u.last_sign_in_at IS NOT NULL
  ), sizes AS (
    SELECT c.cw, count(*) AS n FROM c GROUP BY c.cw
  ), grid AS (
    SELECT sz.cw, sz.n, o.off
      FROM sizes sz CROSS JOIN generate_series(0, v_w - 1) AS o(off)
     WHERE sz.cw + (o.off * 7) <= public.analytics_day(now())
  ), hits AS (
    SELECT c.cw, ((a.aw - c.cw) / 7)::int AS off, count(DISTINCT c.uid) AS n
      FROM c JOIN act a ON a.uid = c.uid AND a.aw >= c.cw
     GROUP BY 1, 2
  )
  SELECT g.cw, g.n::bigint, g.off::int,
         (CASE WHEN g.off = 0 THEN g.n ELSE coalesce(h.n, 0) END)::bigint,
         round((CASE WHEN g.off = 0 THEN g.n ELSE coalesce(h.n, 0) END)::numeric / nullif(g.n, 0), 4)
    FROM grid g LEFT JOIN hits h ON h.cw = g.cw AND h.off = g.off
   ORDER BY g.cw, g.off;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_growth_overview(p_since timestamp with time zone DEFAULT (now() - '30 days'::interval), p_until timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
 SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  v_since timestamptz := coalesce(p_since, now() - interval '30 days');
  v_until timestamptz := coalesce(p_until, now());
  v_result jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();
  IF v_until <= v_since THEN
    RAISE EXCEPTION 'p_until must be after p_since';
  END IF;
  IF v_until - v_since > interval '400 days' THEN
    RAISE EXCEPTION 'Range too long (max 400 days)';
  END IF;

  WITH st AS MATERIALIZED (
    SELECT s.id, s.created_at, s.onboarding_complete, s.is_premium, s.premium_source, s.last_sign_in_at,
           (u.raw_app_meta_data ->> 'provider' = 'google'
            OR coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb) ? 'google') AS is_google
      FROM public.analytics_students s
      JOIN auth.users u ON u.id = s.id
  ), cohort AS MATERIALIZED (
    SELECT c.* FROM st c WHERE c.created_at >= v_since AND c.created_at < v_until
  ), days AS (
    SELECT d::date AS day
      FROM generate_series(public.analytics_day(v_since), public.analytics_day(v_until - interval '1 microsecond'), interval '1 day') d
  ), daily AS (
    SELECT public.analytics_day(c.created_at) AS day,
           count(*) FILTER (WHERE c.is_google) AS google,
           count(*) FILTER (WHERE NOT c.is_google) AS email
      FROM cohort c GROUP BY 1
  ), flags AS (
    SELECT c.id,
           c.onboarding_complete AS onboarded,
           EXISTS (SELECT 1 FROM public.saved_opportunities so WHERE so.user_id = c.id) AS saved,
           EXISTS (SELECT 1 FROM public.experience_entries x WHERE x.user_id = c.id) AS hours,
           EXISTS (SELECT 1 FROM public.journal_entries j WHERE j.user_id = c.id) AS journal,
           (c.created_at <= now() - interval '7 days') AS eligible,
           (c.created_at <= now() - interval '7 days') AND (
                coalesce(c.last_sign_in_at >= c.created_at + interval '7 days', false)
             OR EXISTS (SELECT 1 FROM public.analytics_clean_events e
                         WHERE e.user_id = c.id AND e.created_at >= c.created_at + interval '7 days')
             OR EXISTS (SELECT 1 FROM public.saved_opportunities so
                         WHERE so.user_id = c.id AND so.created_at >= c.created_at + interval '7 days')
             OR EXISTS (SELECT 1 FROM public.experience_entries x
                         WHERE x.user_id = c.id AND x.created_at >= c.created_at + interval '7 days')
             OR EXISTS (SELECT 1 FROM public.journal_entries j
                         WHERE j.user_id = c.id AND j.created_at >= c.created_at + interval '7 days')
           ) AS returned
      FROM cohort c
  ), wau AS (
    SELECT count(DISTINCT e.user_id) FILTER (WHERE e.created_at >= now() - interval '7 days') AS cur,
           count(DISTINCT e.user_id) FILTER (WHERE e.created_at <  now() - interval '7 days') AS prev
      FROM public.analytics_clean_events e
      JOIN st ON st.id = e.user_id
     WHERE e.created_at >= now() - interval '14 days'
  ), pr AS (
    SELECT p.* FROM public.profiles p WHERE p.id IN (SELECT st.id FROM st)
  ), heard AS (
    SELECT lower(trim(p.heard_about)) AS answer, count(*) AS n
      FROM pr p WHERE nullif(trim(coalesce(p.heard_about, '')), '') IS NOT NULL
     GROUP BY 1
  ), ev AS (
    SELECT e.event_type, e.user_id, coalesce(e.anon_id::text, e.session_id) AS vkey, public.analytics_path(e.page_url) AS path
      FROM public.analytics_clean_events e
     WHERE e.created_at >= v_since AND e.created_at < v_until
       AND e.event_type IN ('premium_viewed', 'checkout_started', 'page_view')
       AND (e.user_id IS NULL OR e.user_id IN (SELECT st.id FROM st))
  )
  SELECT jsonb_build_object(
    'since', v_since, 'until', v_until,
    'signups', jsonb_build_object(
      'total',  (SELECT count(*) FROM cohort),
      'google', (SELECT count(*) FROM cohort WHERE is_google),
      'email',  (SELECT count(*) FROM cohort WHERE NOT is_google),
      'daily',  coalesce((SELECT jsonb_agg(jsonb_build_object(
                    'day', d.day, 'google', coalesce(a.google, 0), 'email', coalesce(a.email, 0)) ORDER BY d.day)
                  FROM days d LEFT JOIN daily a ON a.day = d.day), '[]'::jsonb)),
    'funnel', jsonb_build_object(
      'signed_up',     (SELECT count(*) FROM flags),
      'onboarded',     (SELECT count(*) FROM flags WHERE onboarded),
      'saved',         (SELECT count(*) FROM flags WHERE saved),
      'hours',         (SELECT count(*) FROM flags WHERE hours),
      'journal',       (SELECT count(*) FROM flags WHERE journal),
      'returned_eligible', (SELECT count(*) FROM flags WHERE eligible),
      'returned',      (SELECT count(*) FROM flags WHERE returned)),
    'wau', jsonb_build_object('current', (SELECT cur FROM wau), 'previous', (SELECT prev FROM wau)),
    'heard_about', jsonb_build_object(
      'answered',          (SELECT coalesce(sum(n), 0) FROM heard),
      'students_since_launch', (SELECT count(*) FROM st
                                 WHERE st.created_at >= coalesce((SELECT min(p.heard_about_at) FROM pr p), 'infinity'::timestamptz)),
      'top', coalesce((SELECT jsonb_agg(jsonb_build_object('answer', h.answer, 'count', h.n) ORDER BY h.n DESC, h.answer)
                         FROM (SELECT * FROM heard ORDER BY n DESC, answer LIMIT 15) h), '[]'::jsonb)),
    'profile_fill', jsonb_build_object(
      'total', (SELECT count(*) FROM pr),
      'fields', jsonb_build_array(
        jsonb_build_object('key', 'full_name',        'filled', (SELECT count(*) FROM pr WHERE nullif(trim(coalesce(full_name, '')), '') IS NOT NULL)),
        jsonb_build_object('key', 'university',       'filled', (SELECT count(*) FROM pr WHERE nullif(trim(coalesce(university, '')), '') IS NOT NULL)),
        jsonb_build_object('key', 'graduation_year',  'filled', (SELECT count(*) FROM pr WHERE graduation_year IS NOT NULL)),
        jsonb_build_object('key', 'major',            'filled', (SELECT count(*) FROM pr WHERE nullif(trim(coalesce(major, '')), '') IS NOT NULL)),
        jsonb_build_object('key', 'location',         'filled', (SELECT count(*) FROM pr WHERE nullif(trim(coalesce(city, '')), '') IS NOT NULL OR nullif(trim(coalesce(state, '')), '') IS NOT NULL)),
        jsonb_build_object('key', 'application_cycle','filled', (SELECT count(*) FROM pr WHERE application_cycle IS NOT NULL)),
        jsonb_build_object('key', 'journey_stage',    'filled', (SELECT count(*) FROM pr WHERE journey_stage IS NOT NULL)),
        jsonb_build_object('key', 'gpa',              'filled', (SELECT count(*) FROM pr WHERE gpa IS NOT NULL)),
        jsonb_build_object('key', 'resume',           'filled', (SELECT count(*) FROM pr WHERE nullif(trim(coalesce(resume_url, '')), '') IS NOT NULL)),
        jsonb_build_object('key', 'linkedin',         'filled', (SELECT count(*) FROM pr WHERE nullif(trim(coalesce(linkedin_url, '')), '') IS NOT NULL)),
        jsonb_build_object('key', 'avatar',           'filled', (SELECT count(*) FROM pr WHERE nullif(trim(coalesce(avatar_url, '')), '') IS NOT NULL)),
        jsonb_build_object('key', 'onboarding_complete', 'filled', (SELECT count(*) FROM pr WHERE onboarding_complete)),
        jsonb_build_object('key', 'heard_about',      'filled', (SELECT count(*) FROM pr WHERE nullif(trim(coalesce(heard_about, '')), '') IS NOT NULL))
      )),
    'premium', jsonb_build_object(
      'viewed_users',        (SELECT count(DISTINCT ev.user_id) FROM ev WHERE ev.event_type = 'premium_viewed' AND ev.user_id IS NOT NULL),
      'viewed_events',       (SELECT count(*) FROM ev WHERE ev.event_type = 'premium_viewed'),
      'page_visitors',       (SELECT count(DISTINCT ev.vkey) FROM ev WHERE ev.event_type = 'page_view' AND ev.path IN ('/premium', '/premium/purchase')),
      'checkout_users',      (SELECT count(DISTINCT ev.user_id) FROM ev WHERE ev.event_type = 'checkout_started' AND ev.user_id IS NOT NULL),
      'premium_accounts',    (SELECT count(*) FROM st WHERE st.is_premium),
      'paid_accounts',       (SELECT count(*) FROM st WHERE st.is_premium AND st.premium_source::text = 'paid'),
      'active_subscriptions',(SELECT count(*) FROM public.subscriptions sb WHERE sb.status = 'active' AND sb.user_id IN (SELECT st.id FROM st)))
  ) INTO v_result;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_data_health()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();

  WITH w AS MATERIALIZED (
    SELECT t.event_type, t.is_bot, t.is_internal, t.is_dup
      FROM public.tracking_events t WHERE t.created_at >= now() - interval '7 days'
  ), days AS (
    SELECT d::date AS day FROM generate_series(public.analytics_day(now()) - 90, public.analytics_day(now()) - 1, interval '1 day') d
  ), daily AS (
    SELECT public.analytics_day(e.created_at) AS day, count(*) AS n
      FROM public.analytics_clean_events e
     WHERE e.created_at >= public.analytics_day_start(public.analytics_day(now()) - 90)
       AND e.created_at <  public.analytics_day_start(public.analytics_day(now()))
     GROUP BY 1
  ), z AS (
    SELECT days.day FROM days LEFT JOIN daily ON daily.day = days.day WHERE coalesce(daily.n, 0) = 0
  ), isl AS (
    SELECT min(q.day) AS start_day, max(q.day) AS end_day, count(*) AS n_days
      FROM (SELECT z.day, z.day - (row_number() OVER (ORDER BY z.day))::int AS grp FROM z) q
     GROUP BY q.grp
  ), totals AS (
    SELECT count(*) AS total,
           count(*) FILTER (WHERE t.is_bot) AS bot,
           count(*) FILTER (WHERE t.is_internal AND NOT t.is_bot) AS internal,
           count(*) FILTER (WHERE t.is_dup AND NOT t.is_bot AND NOT t.is_internal) AS dup,
           count(*) FILTER (WHERE NOT t.is_bot AND NOT t.is_internal AND NOT t.is_dup) AS clean,
           count(*) FILTER (WHERE t.event_id IS NOT NULL) AS v2,
           count(*) FILTER (WHERE t.session_key IS NULL) AS unsessionized,
           min(t.created_at) AS first_at,
           max(t.created_at) AS last_at,
           max(t.created_at) FILTER (WHERE NOT t.is_bot AND NOT t.is_internal AND NOT t.is_dup) AS last_clean_at,
           max(t.created_at) FILTER (WHERE t.event_id IS NOT NULL) AS last_v2_at
      FROM public.tracking_events t
  )
  SELECT jsonb_build_object(
    'generated_at', now(),
    'first_event_at', totals.first_at,
    'last_event_at', totals.last_at,
    'last_clean_event_at', totals.last_clean_at,
    'last_v2_event_at', totals.last_v2_at,
    'totals', jsonb_build_object('events', totals.total, 'clean', totals.clean, 'bot', totals.bot,
                                 'internal', totals.internal, 'dup', totals.dup, 'v2_events', totals.v2,
                                 'unsessionized', totals.unsessionized),
    'last_7d', (SELECT jsonb_build_object(
                  'total', count(*),
                  'clean', count(*) FILTER (WHERE NOT w.is_bot AND NOT w.is_internal AND NOT w.is_dup),
                  'bot', count(*) FILTER (WHERE w.is_bot),
                  'internal', count(*) FILTER (WHERE w.is_internal AND NOT w.is_bot),
                  'dup', count(*) FILTER (WHERE w.is_dup AND NOT w.is_bot AND NOT w.is_internal),
                  'pct_filtered', round(100.0 * count(*) FILTER (WHERE w.is_bot OR w.is_internal OR w.is_dup) / nullif(count(*), 0), 1),
                  'pct_bot', round(100.0 * count(*) FILTER (WHERE w.is_bot) / nullif(count(*), 0), 1),
                  'pct_internal', round(100.0 * count(*) FILTER (WHERE w.is_internal AND NOT w.is_bot) / nullif(count(*), 0), 1),
                  'pct_dup', round(100.0 * count(*) FILTER (WHERE w.is_dup AND NOT w.is_bot AND NOT w.is_internal) / nullif(count(*), 0), 1))
                FROM w),
    'event_types_7d', coalesce((SELECT jsonb_object_agg(q.event_type, q.n) FROM (
                         SELECT w.event_type, count(*) AS n FROM w
                          WHERE NOT w.is_bot AND NOT w.is_internal AND NOT w.is_dup GROUP BY w.event_type) q), '{}'::jsonb),
    'zero_days_90d', (SELECT count(*) FROM z),
    'zero_day_ranges', coalesce((SELECT jsonb_agg(jsonb_build_object('start', isl.start_day, 'end', isl.end_day, 'days', isl.n_days)
                                                  ORDER BY isl.start_day) FROM isl), '[]'::jsonb),
    'known_gaps', jsonb_build_array(jsonb_build_object(
                    'start', '2026-10-30', 'end', '2026-11-23',
                    'note', 'No rows in any table (outage or restore gap). Metrics covering this window are under-counted.')),
    'students', (SELECT count(*) FROM public.analytics_students),
    'internal_accounts', (SELECT count(*) FROM public.profiles p WHERE public.is_internal_user(p.id))
  ) INTO v_result
  FROM totals;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_saved_alerts_stats()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();   -- admin (has_role) or service_role
  WITH cur AS (SELECT * FROM public.saved_current_status()),
  by_status AS (SELECT status, count(*) places, count(DISTINCT user_id) students FROM cur GROUP BY status),
  weekly AS (
    SELECT (date_trunc('week', created_at AT TIME ZONE public.analytics_tz()))::date AS week, count(*) FILTER (WHERE to_status <> 'closed') opened,
           count(*) FILTER (WHERE to_status = 'closed') closed
    FROM public.saved_status_events WHERE created_at > now() - interval '8 weeks' GROUP BY 1)
  SELECT jsonb_build_object(
    'saved_places', (SELECT count(*) FROM cur),
    'students_with_saved', (SELECT count(DISTINCT user_id) FROM cur),
    'students_not_open', (SELECT count(DISTINCT user_id) FROM cur WHERE status IN ('unknown','closed') AND notify_on_open),
    'alerts_switched_off', (SELECT count(*) FROM cur WHERE NOT notify_on_open),
    'by_status', coalesce((SELECT jsonb_object_agg(status, jsonb_build_object('places', places, 'students', students)) FROM by_status), '{}'::jsonb),
    'events_by_week', coalesce((SELECT jsonb_agg(jsonb_build_object('week', week, 'opened', opened, 'closed', closed) ORDER BY week) FROM weekly), '[]'::jsonb),
    'events_unseen', (SELECT count(*) FROM public.saved_status_events WHERE seen_at IS NULL),
    'events_mailed', (SELECT count(*) FROM public.saved_status_events WHERE emailed_at IS NOT NULL))
  INTO r;
  RETURN r;
END $function$;

CREATE OR REPLACE FUNCTION public.get_admin_time_series(p_metric text, p_since timestamp with time zone DEFAULT (now() - '30 days'::interval), p_until timestamp with time zone DEFAULT now(), p_granularity text DEFAULT 'day'::text, p_clinic_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(bucket timestamp with time zone, value numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_trunc text;
BEGIN
  PERFORM public.assert_admin();

  v_trunc := CASE lower(p_granularity)
    WHEN 'hour' THEN 'hour'
    WHEN 'week' THEN 'week'
    WHEN 'month' THEN 'month'
    ELSE 'day'
  END;

  IF p_metric = 'new_users' THEN
    RETURN QUERY
      SELECT public.analytics_bucket(v_trunc, p.created_at) AS bucket, count(*)::numeric AS value
      FROM public.profiles p
      WHERE p.created_at BETWEEN p_since AND p_until
      GROUP BY 1 ORDER BY 1;
  ELSIF p_metric = 'active_users' THEN
    RETURN QUERY
      SELECT public.analytics_bucket(v_trunc, te.created_at) AS bucket, count(DISTINCT te.user_id)::numeric AS value
      FROM public.tracking_events te
      WHERE te.user_id IS NOT NULL AND te.created_at BETWEEN p_since AND p_until
      GROUP BY 1 ORDER BY 1;
  ELSIF p_metric = 'logins' THEN
    RETURN QUERY
      SELECT public.analytics_bucket(v_trunc, te.created_at) AS bucket, count(*)::numeric AS value
      FROM public.tracking_events te
      WHERE te.event_type = 'login' AND te.created_at BETWEEN p_since AND p_until
      GROUP BY 1 ORDER BY 1;
  ELSIF p_metric = 'applications' THEN
    RETURN QUERY
      SELECT public.analytics_bucket(v_trunc, sa.submitted_at) AS bucket, count(*)::numeric AS value
      FROM public.student_applications sa
      WHERE sa.submitted_at BETWEEN p_since AND p_until
        AND (p_clinic_id IS NULL OR sa.position_id IN (
          SELECT hp.id FROM public.hospital_positions hp WHERE hp.hospital_page_id = p_clinic_id))
      GROUP BY 1 ORDER BY 1;
  ELSIF p_metric = 'evaluations' THEN
    RETURN QUERY
      SELECT public.analytics_bucket(v_trunc, e.created_at) AS bucket, count(*)::numeric AS value
      FROM public.volunteer_tracker_values v
      JOIN public.volunteer_tracker_columns c ON c.id = v.column_id AND c.column_type = 'rating_1_5'
      JOIN public.volunteer_tracker_entries e ON e.id = v.entry_id
      WHERE e.created_at BETWEEN p_since AND p_until
        AND v.value ~ '^[0-9]+(\.[0-9]+)?$'
        AND (p_clinic_id IS NULL OR e.clinic_id = p_clinic_id)
      GROUP BY 1 ORDER BY 1;
  ELSIF p_metric = 'avg_evaluation_score' THEN
    RETURN QUERY
      SELECT public.analytics_bucket(v_trunc, e.created_at) AS bucket, round(avg(NULLIF(v.value,'')::numeric), 2) AS value
      FROM public.volunteer_tracker_values v
      JOIN public.volunteer_tracker_columns c ON c.id = v.column_id AND c.column_type = 'rating_1_5'
      JOIN public.volunteer_tracker_entries e ON e.id = v.entry_id
      WHERE e.created_at BETWEEN p_since AND p_until
        AND v.value ~ '^[0-9]+(\.[0-9]+)?$'
        AND (p_clinic_id IS NULL OR e.clinic_id = p_clinic_id)
      GROUP BY 1 ORDER BY 1;
  ELSE
    RAISE EXCEPTION 'Unknown metric: %', p_metric;
  END IF;
END;
$function$;
