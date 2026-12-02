-- Admin accuracy + owner summary (NOT applied automatically; review, then apply).
--
-- 1. Test personas (ch-persona-N@clinicalhours-test.example, auth user_metadata.test_persona)
--    were counted as real students in every analytics RPC (14 accounts on 2026-12-02:
--    +14 signups, +12 saves, +95 hours, +19 hour entries in the 30-day overview).
--    analytics_students / analytics_clean_events / the ingest trigger all rely on
--    is_internal_user(), so fixing it there fixes every metric and every future event.
-- 2. Three cheap, admin-only aggregate RPCs that give the owner the at-a-glance numbers
--    that had no home: get_growth_overview, get_product_usage, get_listing_health.
--
-- Free-tier notes: no new indexes, no new tables. Every query reads tables of ~1k users,
-- <1k saves/entries, and one pass over opportunities (~26k rows) for listing health.

-- -----------------------------------------------------------------------------
-- 1. Exclude test personas everywhere
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.analytics_is_internal_email(p_email text)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT lower(coalesce(p_email, '')) ~ '@(clinicalhours\.org|clinicalhours-test\.example|example\.(com|org|net)|test\.com|mailinator\.com)$'
      OR split_part(lower(coalesce(p_email, '')), '@', 1) ~ '(^|[._+-])test'
      OR split_part(lower(coalesce(p_email, '')), '@', 1) ~ '^clinicalhours'
      OR split_part(lower(coalesce(p_email, '')), '@', 1) ~ '^ch-persona-'
$function$;

CREATE OR REPLACE FUNCTION public.is_internal_user(p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
  SELECT p_user_id IS NOT NULL AND (
       EXISTS (SELECT 1 FROM public.analytics_excluded_users e WHERE e.user_id = p_user_id)
    OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p_user_id AND r.role IN ('admin', 'moderator'))
    OR EXISTS (SELECT 1 FROM public.hospital_members m WHERE m.user_id = p_user_id)
    OR EXISTS (SELECT 1 FROM public.clinic_members c WHERE c.user_id = p_user_id AND c.onboarding_source = 'existing_staff')
    OR EXISTS (SELECT 1 FROM auth.users u
                WHERE u.id = p_user_id
                  AND (public.analytics_is_internal_email(u.email)
                       OR u.raw_user_meta_data ? 'test_persona'))
  )
$function$;

-- Optional one-off (only if personas ever generated events; on 2026-12-02 they had none):
--   UPDATE public.tracking_events t SET is_internal = true
--    WHERE NOT t.is_internal AND t.user_id IS NOT NULL AND public.is_internal_user(t.user_id);

-- -----------------------------------------------------------------------------
-- 2. get_growth_overview: signups, activation funnel, WAU, heard-about, fill rates, premium
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_growth_overview(
  p_since timestamptz DEFAULT now() - interval '30 days',
  p_until timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, auth
SET timezone = 'UTC'
AS $fn$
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
      FROM generate_series(v_since::date, (v_until - interval '1 microsecond')::date, interval '1 day') d
  ), daily AS (
    SELECT c.created_at::date AS day,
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
$fn$;

-- -----------------------------------------------------------------------------
-- 3. get_product_usage: feature usage, top saved, top outbound-clicked
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_product_usage(
  p_since timestamptz DEFAULT now() - interval '30 days',
  p_until timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, auth
SET timezone = 'UTC'
AS $fn$
DECLARE
  v_since timestamptz := coalesce(p_since, now() - interval '30 days');
  v_until timestamptz := coalesce(p_until, now());
  v_result jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();
  IF v_until <= v_since THEN
    RAISE EXCEPTION 'p_until must be after p_since';
  END IF;

  WITH st AS MATERIALIZED (
    SELECT s.id FROM public.analytics_students s
  ), tu AS (
    SELECT e.user_id, e.metadata ->> 'tool' AS tool, e.metadata ->> 'action' AS action
      FROM public.analytics_clean_events e
     WHERE e.event_type = 'tool_used' AND e.created_at >= v_since AND e.created_at < v_until
       AND e.user_id IN (SELECT st.id FROM st)
  ), actions AS (
    SELECT coalesce(tu.tool, '(unknown)') AS tool, coalesce(tu.action, '(none)') AS action,
           count(*) AS n, count(DISTINCT tu.user_id) AS users
      FROM tu GROUP BY 1, 2
  ), oc AS (
    SELECT e.metadata ->> 'opportunity_id' AS opp_id, count(*) AS clicks,
           count(DISTINCT coalesce(e.anon_id::text, e.session_id)) AS visitors
      FROM public.analytics_clean_events e
     WHERE e.event_type = 'outbound_apply_click' AND e.created_at >= v_since AND e.created_at < v_until
       AND (e.user_id IS NULL OR e.user_id IN (SELECT st.id FROM st))
       AND e.metadata ? 'opportunity_id'
     GROUP BY 1
  ), sv AS (
    SELECT so.opportunity_id::text AS opp_id, count(*) AS saves, count(DISTINCT so.user_id) AS users
      FROM public.saved_opportunities so
     WHERE so.user_id IN (SELECT st.id FROM st) AND so.created_at >= v_since AND so.created_at < v_until
     GROUP BY 1
  )
  SELECT jsonb_build_object(
    'since', v_since, 'until', v_until,
    'features', jsonb_build_object(
      'saves',    (SELECT jsonb_build_object('rows', count(*), 'users', count(DISTINCT so.user_id)) FROM public.saved_opportunities so
                    WHERE so.user_id IN (SELECT st.id FROM st) AND so.created_at >= v_since AND so.created_at < v_until),
      'hours',    (SELECT jsonb_build_object('rows', count(*), 'users', count(DISTINCT x.user_id)) FROM public.experience_entries x
                    WHERE x.user_id IN (SELECT st.id FROM st) AND x.created_at >= v_since AND x.created_at < v_until),
      'journal',  (SELECT jsonb_build_object('rows', count(*), 'users', count(DISTINCT j.user_id)) FROM public.journal_entries j
                    WHERE j.user_id IN (SELECT st.id FROM st) AND j.created_at >= v_since AND j.created_at < v_until),
      'tracker',  (SELECT jsonb_build_object('rows', count(*), 'users', count(DISTINCT t.user_id)) FROM public.tracker_items t
                    WHERE t.user_id IN (SELECT st.id FROM st) AND t.created_at >= v_since AND t.created_at < v_until),
      'reminders',(SELECT jsonb_build_object('rows', count(*), 'users', count(DISTINCT r.user_id)) FROM public.reminders r
                    WHERE r.user_id IN (SELECT st.id FROM st) AND r.created_at >= v_since AND r.created_at < v_until),
      'imports',  (SELECT jsonb_build_object('rows', coalesce(sum(a.n), 0), 'users', coalesce(max(a.users), 0)) FROM actions a
                    WHERE a.action IN ('csv_import', 'import_completed')),
      'llm_prompt_copies', (SELECT jsonb_build_object('rows', coalesce(sum(a.n), 0), 'users', coalesce(max(a.users), 0)) FROM actions a
                    WHERE a.action = 'llm_prompt_copied'),
      'tour_started', (SELECT jsonb_build_object('rows', coalesce(sum(a.n), 0), 'users', coalesce(max(a.users), 0)) FROM actions a
                    WHERE a.tool = 'tour' AND a.action = 'tour_started'),
      'tour_finished', (SELECT jsonb_build_object('rows', coalesce(sum(a.n), 0), 'users', coalesce(max(a.users), 0)) FROM actions a
                    WHERE a.tool = 'tour' AND a.action = 'tour_finished')
    ),
    'actions', coalesce((SELECT jsonb_agg(jsonb_build_object('tool', a.tool, 'action', a.action, 'count', a.n, 'users', a.users) ORDER BY a.n DESC)
                           FROM (SELECT * FROM actions ORDER BY n DESC LIMIT 40) a), '[]'::jsonb),
    'top_saved', coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.saves DESC, q.name) FROM (
                    SELECT sv.opp_id, sv.saves, sv.users, op.name, op.slug,
                           nullif(trim(split_part(op.location, ',', 1)), '') AS city,
                           nullif(trim(split_part(op.location, ',', 2)), '') AS state
                      FROM sv LEFT JOIN public.opportunities op ON op.id::text = sv.opp_id
                     ORDER BY sv.saves DESC, op.name LIMIT 15) q), '[]'::jsonb),
    'top_outbound', coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.clicks DESC, q.name) FROM (
                    SELECT oc.opp_id, oc.clicks, oc.visitors, op.name, op.slug,
                           nullif(trim(split_part(op.location, ',', 1)), '') AS city,
                           nullif(trim(split_part(op.location, ',', 2)), '') AS state
                      FROM oc LEFT JOIN public.opportunities op ON op.id::text = oc.opp_id
                     ORDER BY oc.clicks DESC, op.name LIMIT 15) q), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$fn$;

-- -----------------------------------------------------------------------------
-- 4. get_listing_health: crawler freshness and link status
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_listing_health()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
SET timezone = 'UTC'
AS $fn$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();

  WITH o AS MATERIALIZED (
    SELECT o.link_status::text AS status, o.last_verified_at, o.imported_at FROM public.opportunities o
  ), by_status AS (
    SELECT coalesce(o.status, 'unknown') AS status, count(*) AS n FROM o GROUP BY 1
  ), last_job AS (
    SELECT j.job_type, j.status, j.completed_at, j.started_at
      FROM public.import_jobs j ORDER BY coalesce(j.completed_at, j.started_at, j.created_at) DESC LIMIT 1
  )
  SELECT jsonb_build_object(
    'generated_at', now(),
    'total', (SELECT count(*) FROM o),
    'by_status', coalesce((SELECT jsonb_agg(jsonb_build_object('status', b.status, 'count', b.n) ORDER BY b.n DESC) FROM by_status b), '[]'::jsonb),
    'verified_age', jsonb_build_object(
      'never',     (SELECT count(*) FROM o WHERE o.last_verified_at IS NULL),
      'lt_7d',     (SELECT count(*) FROM o WHERE o.last_verified_at >= now() - interval '7 days'),
      'd7_30',     (SELECT count(*) FROM o WHERE o.last_verified_at <  now() - interval '7 days'  AND o.last_verified_at >= now() - interval '30 days'),
      'd30_90',    (SELECT count(*) FROM o WHERE o.last_verified_at <  now() - interval '30 days' AND o.last_verified_at >= now() - interval '90 days'),
      'gt_90d',    (SELECT count(*) FROM o WHERE o.last_verified_at <  now() - interval '90 days')),
    'newest_verified_at', (SELECT max(o.last_verified_at) FROM o),
    'imported_last_7d',   (SELECT count(*) FROM o WHERE o.imported_at >= now() - interval '7 days'),
    'last_import_job', (SELECT to_jsonb(l) FROM last_job l)
  ) INTO v_result;

  RETURN v_result;
END;
$fn$;

-- -----------------------------------------------------------------------------
-- 5. Grants: admin RPCs are callable by signed-in users but guarded inside
--    (analytics_assert_admin -> has_role admin or service_role); never by anon.
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.get_growth_overview(timestamptz, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_product_usage(timestamptz, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_listing_health() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_growth_overview(timestamptz, timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_product_usage(timestamptz, timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_listing_health() TO authenticated, service_role;

-- Defense in depth: admin_get_student_workspace checks admin inside but was executable by anon.
REVOKE ALL ON FUNCTION public.admin_get_student_workspace(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_student_workspace(uuid) TO authenticated, service_role;
