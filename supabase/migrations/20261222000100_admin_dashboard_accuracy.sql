-- Admin dashboard accuracy pass. Idempotent. Not applied by the author; the lead reviews and applies.
--
-- 1. get_account_breakdown(): why "students" is smaller than "profiles" (admins, hospital and clinic staff,
--    test and internal emails), so the dashboard can show the reconciliation. Same rules as is_internal_user().
-- 2. get_student_overview(): the comparison window is now the same calendar days shifted back by the number of
--    days in the range (Central time, same clock cutoff on a partial last day). Before, it was the same number of
--    milliseconds ending at the start, so it began mid-day and drifted off the weekday and across DST changes.
-- 3. mcp_usage_summary(): days are Central-time days (they were UTC days), like every other number on the dashboard.
-- 4. get_dashboard_extras(): how students heard about us grouped by category, sign-ups by first-touch source
--    (profiles.signup_referrer_host / signup_source), activation for all students, and directory data quality.
-- All read-only. Admin only (analytics_assert_admin); mcp_usage_summary stays super admin only.

-- 1 ------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_account_breakdown()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'auth'
SET "TimeZone" TO 'UTC'
AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();
  WITH a AS MATERIALIZED (
    SELECT p.id, u.email_confirmed_at, u.last_sign_in_at, p.created_at,
           EXISTS (SELECT 1 FROM public.analytics_excluded_users e WHERE e.user_id = p.id) AS in_list,
           EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.role IN ('admin', 'moderator')) AS is_admin,
           (EXISTS (SELECT 1 FROM public.hospital_members m WHERE m.user_id = p.id)
            OR EXISTS (SELECT 1 FROM public.clinic_members c WHERE c.user_id = p.id AND c.onboarding_source = 'existing_staff')) AS is_staff,
           (public.analytics_is_internal_email(u.email) OR u.raw_app_meta_data ? 'test_persona') AS is_test
      FROM public.profiles p JOIN auth.users u ON u.id = p.id
  ), r AS (
    -- one reason per account, in this order, so the reasons add up to the excluded total
    SELECT a.*, CASE WHEN a.is_admin THEN 'admin'
                     WHEN a.is_staff THEN 'staff'
                     WHEN a.in_list THEN 'listed'
                     WHEN a.is_test THEN 'test'
                     ELSE 'student' END AS kind
      FROM a
  )
  SELECT jsonb_build_object(
    'accounts', (SELECT count(*) FROM r),
    'students', (SELECT count(*) FROM r WHERE kind = 'student'),
    'excluded', (SELECT count(*) FROM r WHERE kind <> 'student'),
    'admins_moderators', (SELECT count(*) FROM r WHERE kind = 'admin'),
    'hospital_clinic_staff', (SELECT count(*) FROM r WHERE kind = 'staff'),
    'excluded_list', (SELECT count(*) FROM r WHERE kind = 'listed'),
    'test_or_internal_email', (SELECT count(*) FROM r WHERE kind = 'test'),
    'students_email_confirmed', (SELECT count(*) FROM r WHERE kind = 'student' AND email_confirmed_at IS NOT NULL),
    'students_never_signed_in', (SELECT count(*) FROM r WHERE kind = 'student' AND last_sign_in_at IS NULL),
    'students_onboarded', (SELECT count(*) FROM public.profiles p JOIN r ON r.id = p.id WHERE r.kind = 'student' AND p.onboarding_complete)
  ) INTO v;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.get_account_breakdown() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_account_breakdown() TO authenticated, service_role;

-- 2 ------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_student_overview(p_since timestamptz DEFAULT (now() - interval '30 days'), p_until timestamptz DEFAULT now())
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_since timestamptz := coalesce(p_since, now() - interval '30 days');
  v_until timestamptz := coalesce(p_until, now());
  v_n int;
  v_ps timestamptz;
  v_pu timestamptz;
  v_cur jsonb;
  v_prev jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();
  IF v_until <= v_since THEN
    RAISE EXCEPTION 'p_until must be after p_since';
  END IF;
  -- Calendar days the range touches (Central). The previous period is the same days shifted back by that many
  -- days: same length, same weekdays, same clock cutoff on a partial last day.
  v_n := (public.analytics_day(v_until - interval '1 microsecond') - public.analytics_day(v_since)) + 1;
  v_ps := ((v_since AT TIME ZONE public.analytics_tz()) - make_interval(days => v_n)) AT TIME ZONE public.analytics_tz();
  v_pu := ((v_until AT TIME ZONE public.analytics_tz()) - make_interval(days => v_n)) AT TIME ZONE public.analytics_tz();

  v_cur := public._analytics_period_metrics(v_since, v_until);
  v_prev := public._analytics_period_metrics(v_ps, v_pu);

  v_cur := v_cur || jsonb_build_object('visitor_to_signup_rate',
    round((v_cur ->> 'new_signups')::numeric / nullif((v_cur ->> 'anon_visitors')::numeric, 0), 4));
  v_prev := v_prev || jsonb_build_object('visitor_to_signup_rate',
    round((v_prev ->> 'new_signups')::numeric / nullif((v_prev ->> 'anon_visitors')::numeric, 0), 4));

  RETURN v_cur || jsonb_build_object(
    'since', v_since, 'until', v_until,
    'previous_since', v_ps, 'previous_until', v_pu,
    'previous', v_prev
  );
END;
$$;

-- 3 ------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mcp_usage_summary(p_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $$
declare
  v_days int := least(greatest(coalesce(p_days, 30), 1), 180);
  v_since timestamptz;
begin
  if not public.is_super_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  -- Central-time days, like the rest of the dashboard
  v_since := public.analytics_day_start(public.analytics_day(now()) - (v_days - 1));
  return jsonb_build_object(
    'days', v_days,
    'since', v_since,
    'total_calls', (select count(*) from public.mcp_tool_calls where created_at >= v_since),
    'by_day_tool', coalesce((
      select jsonb_agg(jsonb_build_object('day', d, 'tool', tool, 'calls', n) order by d desc, n desc)
        from (select public.analytics_day(created_at) d, tool, count(*) n from public.mcp_tool_calls where created_at >= v_since group by 1, 2) x), '[]'::jsonb),
    'by_day_client', coalesce((
      select jsonb_agg(jsonb_build_object('day', d, 'client', client, 'calls', n) order by d desc, n desc)
        from (select public.analytics_day(created_at) d, coalesce(client_name, 'unknown') client, count(*) n from public.mcp_tool_calls where created_at >= v_since group by 1, 2) x), '[]'::jsonb),
    'by_tool', coalesce((
      select jsonb_agg(jsonb_build_object('tool', tool, 'calls', n, 'avg_results', avg_r, 'empty', e) order by n desc)
        from (select tool, count(*) n, round(avg(result_count)::numeric, 1) avg_r, count(*) filter (where result_count = 0) e
                from public.mcp_tool_calls where created_at >= v_since group by 1) x), '[]'::jsonb),
    'top_queries', coalesce((
      select jsonb_agg(jsonb_build_object('query_prefix', q, 'calls', n) order by n desc, q)
        from (select lower(query_prefix) q, count(*) n from public.mcp_tool_calls
               where created_at >= v_since and query_prefix is not null and query_prefix <> ''
               group by 1 order by 2 desc, 1 limit 20) x), '[]'::jsonb)
  );
end;
$$;

-- 4 ------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_dashboard_extras(p_since timestamptz DEFAULT (now() - interval '30 days'), p_until timestamptz DEFAULT now())
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'auth'
SET "TimeZone" TO 'UTC'
AS $$
DECLARE
  v_since timestamptz := coalesce(p_since, now() - interval '30 days');
  v_until timestamptz := coalesce(p_until, now());
  v jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();
  IF v_until <= v_since THEN
    RAISE EXCEPTION 'p_until must be after p_since';
  END IF;
  IF v_until - v_since > interval '400 days' THEN
    RAISE EXCEPTION 'Range too long (max 400 days)';
  END IF;

  WITH st AS MATERIALIZED (
    SELECT s.id, s.created_at, p.heard_about, p.signup_landing_path, p.signup_source,
           public.analytics_clean_referrer_host(p.signup_referrer_host) AS ref_host
      FROM public.analytics_students s JOIN public.profiles p ON p.id = s.id
  ), cohort AS (
    SELECT c.*,
           (c.signup_landing_path IS NULL AND c.ref_host IS NULL AND c.signup_source IS NULL) AS no_touch
      FROM st c WHERE c.created_at >= v_since AND c.created_at < v_until
  ), chan AS (
    SELECT CASE WHEN c.no_touch THEN 'not_recorded'
                ELSE public.analytics_classify_channel(c.ref_host, nullif(c.signup_source ->> 'utm_source', ''), nullif(c.signup_source ->> 'utm_medium', '')) END AS channel,
           c.ref_host
      FROM cohort c
  ), heard AS (
    SELECT CASE WHEN h.k IN ('google_search','ai_assistant','friend_classmate','advisor_professor','club_org','social_media','school_website','other')
                THEN h.k ELSE 'other' END AS category,
           CASE WHEN h.k IN ('google_search','ai_assistant','friend_classmate','advisor_professor','club_org','social_media','school_website','other')
                THEN nullif(trim(substr(h.raw, length(h.k) + 2)), '') ELSE h.raw END AS detail
      FROM (SELECT trim(st.heard_about) AS raw, lower(split_part(trim(st.heard_about), ':', 1)) AS k
              FROM st WHERE nullif(trim(coalesce(st.heard_about, '')), '') IS NOT NULL) h
  ), heard_cat AS (
    SELECT category, count(*) AS n FROM heard GROUP BY 1
  ), heard_detail AS (
    SELECT category, lower(detail) AS detail, count(*) AS n FROM heard WHERE detail IS NOT NULL GROUP BY 1, 2
  ), opp AS MATERIALIZED (
    SELECT o.id, nullif(trim(coalesce(o.email, '')), '') AS email
      FROM public.opportunities o
     WHERE o.id NOT IN (SELECT x.opportunity_id FROM directory.suppressions x)
  ), apply_ids AS (
    SELECT DISTINCT po.opportunity_id FROM crawl.page_opportunities po JOIN crawl.pages pg ON pg.id = po.page_id WHERE pg.apply_url IS NOT NULL
  ), vol_ids AS (
    SELECT DISTINCT po.opportunity_id FROM crawl.page_opportunities po JOIN crawl.pages pg ON pg.id = po.page_id WHERE pg.volunteer_email IS NOT NULL
  ), stat AS (
    SELECT r.status, count(*) AS n FROM public.listing_status_rows() r WHERE r.opportunity_id IN (SELECT id FROM opp) GROUP BY 1
  )
  SELECT jsonb_build_object(
    'signup_sources', jsonb_build_object(
      'total', (SELECT count(*) FROM chan),
      'by_channel', coalesce((SELECT jsonb_agg(jsonb_build_object('channel', q.channel, 'count', q.n) ORDER BY q.n DESC, q.channel)
                                FROM (SELECT channel, count(*) AS n FROM chan GROUP BY 1) q), '[]'::jsonb),
      'by_referrer', coalesce((SELECT jsonb_agg(jsonb_build_object('host', q.ref_host, 'count', q.n) ORDER BY q.n DESC, q.ref_host)
                                 FROM (SELECT ref_host, count(*) AS n FROM chan WHERE ref_host IS NOT NULL GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10) q), '[]'::jsonb)),
    'heard_about', jsonb_build_object(
      'answered', (SELECT coalesce(sum(n), 0) FROM heard_cat),
      'students', (SELECT count(*) FROM st),
      'by_category', coalesce((SELECT jsonb_agg(jsonb_build_object(
                          'category', c.category, 'count', c.n,
                          'details', coalesce((SELECT jsonb_agg(jsonb_build_object('detail', d.detail, 'count', d.n) ORDER BY d.n DESC, d.detail)
                                                 FROM (SELECT * FROM heard_detail hd WHERE hd.category = c.category ORDER BY n DESC, detail LIMIT 5) d), '[]'::jsonb))
                        ORDER BY c.n DESC, c.category) FROM heard_cat c), '[]'::jsonb)),
    'activation', jsonb_build_object(
      'students', (SELECT count(*) FROM st),
      'saved_a_place', (SELECT count(*) FROM st WHERE EXISTS (SELECT 1 FROM public.saved_opportunities so WHERE so.user_id = st.id)),
      'logged_hours', (SELECT count(*) FROM st WHERE EXISTS (SELECT 1 FROM public.experience_entries x WHERE x.user_id = st.id)),
      'saved_or_logged', (SELECT count(*) FROM st WHERE EXISTS (SELECT 1 FROM public.saved_opportunities so WHERE so.user_id = st.id)
                                                      OR EXISTS (SELECT 1 FROM public.experience_entries x WHERE x.user_id = st.id))),
    'directory', jsonb_build_object(
      'shown', (SELECT count(*) FROM opp),
      'hidden', (SELECT count(*) FROM directory.suppressions),
      'with_apply_link', (SELECT count(*) FROM opp WHERE id IN (SELECT opportunity_id FROM apply_ids)),
      'with_volunteer_email', (SELECT count(*) FROM opp WHERE email IS NOT NULL OR id IN (SELECT opportunity_id FROM vol_ids)),
      'status', coalesce((SELECT jsonb_object_agg(status, n) FROM stat), '{}'::jsonb))
  ) INTO v;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.get_dashboard_extras(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_extras(timestamptz, timestamptz) TO authenticated, service_role;
