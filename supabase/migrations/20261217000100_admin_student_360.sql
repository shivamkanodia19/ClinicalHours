-- Admin "student 360": one page that shows everything we hold about one student (admin only).
-- NOT APPLIED. Additive and idempotent: new functions only, plus one SELECT policy for admins on the private resumes bucket.
-- Until it is applied the page falls back to admin_get_student_workspace / get_student_detail and shows a banner.
--
--   admin_student_profile(uuid, int)               header, every profiles column, resume file, counts, their data, feedback, answers
--   admin_student_timeline(uuid, ts, uuid, int, text[])   one page of the activity feed (tracking events + source tables), keyset-paginated
--   admin_student_usage(uuid)                       sessions per week, devices, top pages/searches, features, funnel
--   admin_student_list(...)                         the Students table: more columns, filters and sorts, one round trip
--   admin_log_student_access(uuid, text)            audit trail: who opened / exported / opened the resume of whom
--   admin_event_category(text, jsonb)               internal helper (event type -> feed filter group)
--
-- Safety:
--   * every RPC starts with PERFORM public.analytics_assert_admin(); EXECUTE is revoked from PUBLIC and anon and granted to
--     authenticated (+ service_role). search_path is pinned, statement_timeout is 5s.
--   * no auth secret is read: only provider names from auth.identities, email, email_confirmed_at, last_sign_in_at.
--   * journal TEXT (title, body, tags) is never selected: the profile RPC returns date, place, word count and the
--     Most Meaningful flag only. The same goes for hours amcas_description (essay text): only "has one" is returned.
--   * indexes: tracking_events(user_id, created_at DESC) WHERE user_id IS NOT NULL and (anon_id, created_at) already exist
--     (idx_tracking_events_user_created, idx_tracking_events_anon_created), as do the user_id indexes on every source table
--     used below, so no index is added. tracking_events is ~110k rows; every query here is keyed by user_id (or by the
--     student's own anon ids and session keys) and bounded by LIMIT.
--   * the audit log is public.admin_activity_log (hospital_page_id is nullable, so rows carry no hospital). Its INSERT policies
--     only admit super admins and hospital admins, so rows are written by admin_log_student_access (SECURITY DEFINER) instead.
--   * resumes: the bucket is private and only the owner (and the clinic that received an application) can read a file, so an
--     admin cannot create a signed URL today. This adds one SELECT policy for admins. Every open is logged ('student_open_resume').

-- ---------------------------------------------------------------------------
-- 0. Event type -> feed group (used by the timeline filter)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_event_category(p_type text, p_meta jsonb)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = pg_catalog
AS $fn$
  SELECT CASE
    WHEN p_type = 'page_view' THEN 'pages'
    WHEN p_type IN ('opportunity_search', 'filter_changed') THEN 'search'
    WHEN p_type = 'opportunity_viewed' THEN 'listings'
    WHEN p_type IN ('opportunity_saved', 'opportunity_unsaved', 'tracker_status_changed') THEN 'saves'
    WHEN p_type IN ('outbound_apply_click', 'apply_link_clicked', 'apply_started', 'apply_submitted') THEN 'apply'
    WHEN p_type IN ('hours_logged', 'hours_edited', 'hours_deleted') THEN 'hours'
    WHEN p_type IN ('login', 'logout', 'auth_viewed', 'signup', 'signup_started', 'signup_completed', 'identify',
                    'email_verified', 'profile_completed', 'guest_mode_entered') THEN 'account'
    WHEN p_type IN ('premium_viewed', 'checkout_started') THEN 'premium'
    WHEN p_type IN ('web_vitals', 'client_error') THEN 'system'
    WHEN p_type = 'tool_used' THEN
      CASE coalesce(p_meta ->> 'feature', p_meta ->> 'tool')
        WHEN 'hours' THEN 'hours'
        WHEN 'journal' THEN 'journal'
        WHEN 'feedback' THEN 'feedback'
        ELSE 'features'
      END
    ELSE 'other'
  END
$fn$;
REVOKE ALL ON FUNCTION public.admin_event_category(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_event_category(text, jsonb) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 1. Audit trail
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_log_student_access(p_user_id uuid, p_action text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth, pg_temp
SET statement_timeout = '5s'
AS $fn$
DECLARE
  v_email text;
BEGIN
  PERFORM public.analytics_assert_admin();
  IF p_action NOT IN ('view', 'export_json', 'export_csv', 'open_resume') THEN
    RAISE EXCEPTION 'Unknown action %', p_action USING ERRCODE = '22023';
  END IF;
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  INSERT INTO public.admin_activity_log (hospital_page_id, actor_email, action_type, target_type, metadata)
  VALUES (NULL, coalesce(v_email, current_user::text), 'student_' || p_action, 'student',
          jsonb_build_object('student_id', p_user_id, 'actor_id', auth.uid()));
END;
$fn$;
REVOKE ALL ON FUNCTION public.admin_log_student_access(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_log_student_access(uuid, text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Profile: header + every profiles column + their data (bounded lists, totals alongside)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_student_profile(p_user_id uuid, p_limit integer DEFAULT 200)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, auth, pg_temp
SET statement_timeout = '5s'
AS $fn$
DECLARE
  v_lim int := least(greatest(coalesce(p_limit, 200), 1), 5000);
  v_resume text;
  v jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();
  SELECT p.resume_url INTO v_resume FROM public.profiles p WHERE p.id = p_user_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  WITH ev AS MATERIALIZED (
    SELECT t.created_at, coalesce(t.session_key::text, t.session_id) AS sk
      FROM public.tracking_events t
     WHERE t.user_id = p_user_id AND NOT t.is_bot AND NOT t.is_dup
       AND t.event_type NOT IN ('web_vitals', 'client_error')
     ORDER BY t.created_at DESC
     LIMIT 20000
  )
  SELECT jsonb_build_object(
    'generated_at', now(),
    'header', (
      SELECT jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'email', u.email, 'avatar_url', p.avatar_url,
        'providers', coalesce(
            (SELECT jsonb_agg(DISTINCT i.provider) FROM auth.identities i WHERE i.user_id = p.id),
            CASE WHEN u.raw_app_meta_data ->> 'provider' IS NULL THEN '[]'::jsonb
                 ELSE jsonb_build_array(u.raw_app_meta_data ->> 'provider') END),
        'email_confirmed_at', u.email_confirmed_at,
        'created_at', p.created_at,
        'last_sign_in_at', u.last_sign_in_at,
        'last_active_at', (SELECT max(ev.created_at) FROM ev),
        'first_seen_at', (SELECT min(ev.created_at) FROM ev),
        'days_active', (SELECT count(DISTINCT (ev.created_at AT TIME ZONE 'America/Chicago')::date) FROM ev),
        'sessions', (SELECT count(DISTINCT ev.sk) FROM ev),
        'is_internal', public.is_internal_user(p.id),
        'is_premium', p.is_premium)
        FROM public.profiles p LEFT JOIN auth.users u ON u.id = p.id
       WHERE p.id = p_user_id),
    -- Every profiles column, so a new column shows up without a code change.
    'profile', (SELECT to_jsonb(p) FROM public.profiles p WHERE p.id = p_user_id),
    'resume', CASE
      WHEN v_resume IS NULL OR btrim(v_resume) = '' THEN NULL
      ELSE coalesce(
        (SELECT jsonb_build_object('path', o.name, 'size_bytes', nullif(o.metadata ->> 'size', '')::bigint,
                                   'mime', o.metadata ->> 'mimetype', 'uploaded_at', o.created_at, 'missing', false)
           FROM storage.objects o WHERE o.bucket_id = 'resumes' AND o.name = v_resume LIMIT 1),
        jsonb_build_object('path', v_resume, 'missing', true))
    END,
    'counts', jsonb_build_object(
      'saved', (SELECT count(*) FROM public.saved_opportunities s WHERE s.user_id = p_user_id),
      'saved_with_bell', (SELECT count(*) FROM public.saved_opportunities s WHERE s.user_id = p_user_id AND s.notify_on_open),
      'own_places', (SELECT count(*) FROM public.tracker_items t WHERE t.user_id = p_user_id),
      'hours_entries', (SELECT count(*) FROM public.experience_entries x WHERE x.user_id = p_user_id),
      'hours_total', (SELECT coalesce(sum(x.hours), 0) FROM public.experience_entries x WHERE x.user_id = p_user_id),
      'journal', (SELECT count(*) FROM public.journal_entries j WHERE j.user_id = p_user_id),
      'shift_schedules', (SELECT count(*) FROM public.shift_schedules s WHERE s.user_id = p_user_id),
      'feedback', (SELECT count(*) FROM public.student_feedback f WHERE f.user_id = p_user_id),
      'survey_answers', (SELECT count(*) FROM public.listing_reports r WHERE r.user_id = p_user_id),
      'check_requests', (SELECT count(*) FROM public.status_check_requests c WHERE c.user_id = p_user_id),
      'reviews', (SELECT count(*) FROM public.reviews r WHERE r.user_id = p_user_id),
      'questions', (SELECT count(*) FROM public.opportunity_questions q WHERE q.user_id = p_user_id),
      'answers', (SELECT count(*) FROM public.question_answers a WHERE a.user_id = p_user_id),
      'emails', (SELECT count(*) FROM public.email_log e WHERE e.user_id = p_user_id),
      'alerts', (SELECT count(*) FROM public.saved_status_events e WHERE e.user_id = p_user_id),
      'alerts_unseen', (SELECT count(*) FROM public.saved_status_events e WHERE e.user_id = p_user_id AND e.seen_at IS NULL),
      'applications', (SELECT count(*) FROM public.student_applications a WHERE a.student_id = p_user_id),
      'projects', (SELECT count(*) FROM public.user_projects u WHERE u.user_id = p_user_id)),

    -- Saved places / tracker -------------------------------------------------
    'saved', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', s.id, 'opportunity_id', s.opportunity_id, 'name', o.name, 'slug', o.slug, 'type', o.type::text,
               'location', coalesce(o.location, nullif(concat_ws(', ', o.city, o.state_code), '')),
               'status', s.status, 'applied', s.applied, 'applied_on', s.applied_on, 'deadline', s.deadline,
               'reminder_date', s.reminder_date, 'last_contact_date', s.last_contact_date, 'role_title', s.role_title,
               'contact_name', s.contact_name, 'contact_email', s.contact_email, 'notes', s.notes,
               'bell', coalesce(s.notify_on_open, false), 'created_at', s.created_at, 'updated_at', s.updated_at,
               'baseline_status', b.status, 'baseline_checked_on', b.checked_on) ORDER BY s.created_at DESC)
        FROM (SELECT * FROM public.saved_opportunities WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT v_lim) s
        LEFT JOIN public.opportunities o ON o.id = s.opportunity_id
        LEFT JOIN public.saved_status_baseline b ON b.saved_id = s.id), '[]'::jsonb),
    'own_places', coalesce((
      SELECT jsonb_agg(to_jsonb(t) - 'user_id' ORDER BY t.created_at DESC)
        FROM (SELECT * FROM public.tracker_items WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT v_lim) t), '[]'::jsonb),

    -- Hours -------------------------------------------------------------------
    'hours', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', x.id, 'entry_date', x.entry_date, 'opportunity_id', x.opportunity_id, 'slug', o.slug,
               'place', coalesce(o.name, x.custom_organization_name), 'hours', x.hours, 'activity_type', x.activity_type,
               'care_level', x.care_level, 'note', x.moment, 'supervisor_name', x.supervisor_name,
               'has_amcas_description', coalesce(btrim(x.amcas_description), '') <> '',
               'created_at', x.created_at) ORDER BY x.entry_date DESC, x.created_at DESC)
        FROM (SELECT * FROM public.experience_entries WHERE user_id = p_user_id
               ORDER BY entry_date DESC, created_at DESC LIMIT v_lim) x
        LEFT JOIN public.opportunities o ON o.id = x.opportunity_id), '[]'::jsonb),
    'hours_by_place', coalesce((
      SELECT jsonb_agg(g ORDER BY g.hours DESC)
        FROM (SELECT coalesce(o.name, x.custom_organization_name, 'Unspecified') AS place,
                     sum(x.hours) AS hours, count(*) AS entries, max(x.entry_date) AS last_date
                FROM public.experience_entries x LEFT JOIN public.opportunities o ON o.id = x.opportunity_id
               WHERE x.user_id = p_user_id
               GROUP BY 1 ORDER BY sum(x.hours) DESC NULLS LAST LIMIT 100) g), '[]'::jsonb),
    'hours_by_care', coalesce((
      SELECT jsonb_agg(g)
        FROM (SELECT coalesce(x.care_level, 'unset') AS care_level, sum(x.hours) AS hours, count(*) AS entries
                FROM public.experience_entries x WHERE x.user_id = p_user_id GROUP BY 1) g), '[]'::jsonb),
    'shifts', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', s.id, 'place', coalesce(o.name, s.organization_name), 'activity_type', s.activity_type,
               'care_level', s.care_level, 'weekday', s.weekday, 'start_time', s.start_time, 'hours', s.hours,
               'starts_on', s.starts_on, 'ends_on', s.ends_on, 'paused', s.paused, 'created_at', s.created_at)
               ORDER BY s.created_at DESC)
        FROM (SELECT * FROM public.shift_schedules WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT 100) s
        LEFT JOIN public.opportunities o ON o.id = s.opportunity_id), '[]'::jsonb),

    -- Journal: METADATA ONLY. title / body / tags are deliberately not selected. -----------------
    'journal', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', j.id, 'entry_date', j.entry_date, 'place', coalesce(o.name, j.experience_label),
               'words', coalesce(array_length(regexp_split_to_array(btrim(j.body), '\s+'), 1), 0)
                        * (btrim(j.body) <> '')::int,
               'most_meaningful', j.is_most_meaningful, 'hours', j.hours, 'source', j.source,
               'created_at', j.created_at) ORDER BY j.entry_date DESC, j.created_at DESC)
        FROM (SELECT id, entry_date, opportunity_id, experience_label, body, is_most_meaningful, hours, source, created_at
                FROM public.journal_entries WHERE user_id = p_user_id
               ORDER BY entry_date DESC, created_at DESC LIMIT v_lim) j
        LEFT JOIN public.opportunities o ON o.id = j.opportunity_id), '[]'::jsonb),

    -- Email -------------------------------------------------------------------
    'email_prefs', (SELECT to_jsonb(e) - 'user_id' FROM public.email_preferences e WHERE e.user_id = p_user_id),
    'email_log', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'subject', e.subject, 'status', e.status,
                                          'attempts', e.attempts, 'created_at', e.created_at) ORDER BY e.created_at DESC)
        FROM (SELECT * FROM public.email_log WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT 100) e), '[]'::jsonb),
    'subscriptions', coalesce((
      SELECT jsonb_agg(to_jsonb(s) - 'user_id' ORDER BY s.created_at DESC)
        FROM public.subscriptions s WHERE s.user_id = p_user_id), '[]'::jsonb),
    'alerts', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', e.id, 'place', o.name, 'slug', o.slug, 'from_status', e.from_status, 'to_status', e.to_status,
               'opens_on', e.opens_on, 'checked_on', e.checked_on, 'created_at', e.created_at,
               'seen_at', e.seen_at, 'emailed_at', e.emailed_at) ORDER BY e.created_at DESC)
        FROM (SELECT * FROM public.saved_status_events WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT 100) e
        LEFT JOIN public.opportunities o ON o.id = e.opportunity_id), '[]'::jsonb),

    -- Everything they told us ---------------------------------------------------
    'feedback', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', f.id, 'created_at', f.created_at, 'page', f.page, 'kind', f.kind,
                                          'body', f.body, 'read_at', f.read_at) ORDER BY f.created_at DESC)
        FROM (SELECT * FROM public.student_feedback WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT v_lim) f), '[]'::jsonb),
    'survey', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', r.id, 'opportunity_id', r.opportunity_id, 'place', o.name, 'slug', o.slug, 'question', r.question,
               'answer', r.answer, 'note', r.note, 'created_at', r.created_at) ORDER BY r.created_at DESC)
        FROM (SELECT * FROM public.listing_reports WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT v_lim) r
        LEFT JOIN public.opportunities o ON o.id = r.opportunity_id), '[]'::jsonb),
    'check_requests', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', c.id, 'place', o.name, 'slug', o.slug, 'created_at', c.created_at,
                                          'handled_at', c.handled_at) ORDER BY c.created_at DESC)
        FROM (SELECT * FROM public.status_check_requests WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT 100) c
        LEFT JOIN public.opportunities o ON o.id = c.opportunity_id), '[]'::jsonb),
    'reviews', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', r.id, 'place', o.name, 'slug', o.slug, 'rating', r.rating,
                                          'comment', r.comment, 'created_at', r.created_at) ORDER BY r.created_at DESC)
        FROM (SELECT * FROM public.reviews WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT 100) r
        LEFT JOIN public.opportunities o ON o.id = r.opportunity_id), '[]'::jsonb),
    'questions', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', q.id, 'place', o.name, 'slug', o.slug, 'title', q.title, 'body', q.body,
                                          'created_at', q.created_at) ORDER BY q.created_at DESC)
        FROM (SELECT * FROM public.opportunity_questions WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT 100) q
        LEFT JOIN public.opportunities o ON o.id = q.opportunity_id), '[]'::jsonb),
    'answers', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', a.id, 'question', q.title, 'body', a.body, 'accepted', a.is_accepted,
                                          'created_at', a.created_at) ORDER BY a.created_at DESC)
        FROM (SELECT * FROM public.question_answers WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT 100) a
        LEFT JOIN public.opportunity_questions q ON q.id = a.question_id), '[]'::jsonb),
    'applications', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', a.id, 'position_id', a.position_id, 'status', a.status,
                                          'submitted_at', a.submitted_at, 'reviewed_at', a.reviewed_at)
               ORDER BY a.submitted_at DESC NULLS LAST)
        FROM (SELECT * FROM public.student_applications WHERE student_id = p_user_id
               ORDER BY submitted_at DESC NULLS LAST LIMIT 100) a), '[]'::jsonb)
  ) INTO v;

  RETURN v;
END;
$fn$;
REVOKE ALL ON FUNCTION public.admin_student_profile(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_student_profile(uuid, integer) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Timeline: one page, newest first. Keyset cursor = (p_before, p_before_id), so rows that share a timestamp
--    (a batch of events inserted together) are neither skipped nor repeated between pages.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_student_timeline(
  p_user_id uuid,
  p_before timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 50,
  p_types text[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, auth, pg_temp
SET statement_timeout = '5s'
AS $fn$
DECLARE
  v_lim int := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_n int := v_lim + 1;
  v_before timestamptz := coalesce(p_before, 'infinity'::timestamptz);
  v_bid uuid := coalesce(p_before_id, '00000000-0000-0000-0000-000000000000'::uuid);
  -- 'system' (web vitals, client errors) is only returned when asked for.
  v_types text[] := coalesce(p_types, ARRAY['pages', 'search', 'listings', 'saves', 'apply', 'features', 'hours', 'account',
                                            'premium', 'journal', 'feedback', 'email', 'check', 'posts', 'other']);
  v_joined timestamptz;
  v_anons uuid[];
  v_items jsonb;
  v_sessions jsonb;
  v_has_more boolean;
BEGIN
  PERFORM public.analytics_assert_admin();
  SELECT p.created_at INTO v_joined FROM public.profiles p WHERE p.id = p_user_id;
  IF v_joined IS NULL THEN
    RETURN NULL;
  END IF;

  -- Browsers this student used while signed in; their earlier signed-out activity is "before sign-up".
  SELECT array_agg(DISTINCT q.a) INTO v_anons
    FROM (SELECT t.anon_id AS a FROM public.tracking_events t
           WHERE t.user_id = p_user_id AND t.anon_id IS NOT NULL AND t.created_at <= v_joined + interval '1 day'
           ORDER BY t.created_at LIMIT 100) q;

  WITH u AS (
    -- tracking events while signed in
    (SELECT t.id, t.created_at AS at, 'event'::text AS src, t.event_type AS typ,
            public.admin_event_category(t.event_type, t.metadata) AS cat,
            public.analytics_path(t.page_url) AS path,
            CASE WHEN jsonb_typeof(t.metadata) = 'object' THEN t.metadata ELSE '{}'::jsonb END AS detail,
            jsonb_build_object('event_type', t.event_type, 'page_url', t.page_url, 'referrer_url', t.referrer_url,
                               'anon_id', t.anon_id, 'session', coalesce(t.session_key::text, t.session_id),
                               'device_type', t.device_type, 'browser', t.browser, 'os', t.os, 'country', t.country,
                               'is_internal', t.is_internal, 'properties', t.metadata) AS raw,
            coalesce(t.session_key::text, t.session_id) AS sk, false AS pre
       FROM public.tracking_events t
      WHERE t.user_id = p_user_id AND NOT t.is_bot AND NOT t.is_dup
        AND t.created_at <= v_before AND (t.created_at < v_before OR t.id < v_bid)
        AND public.admin_event_category(t.event_type, t.metadata) = ANY (v_types)
      ORDER BY t.created_at DESC, t.id DESC LIMIT v_n)
    UNION ALL
    -- the same browser before the account existed
    (SELECT t.id, t.created_at, 'event', t.event_type,
            public.admin_event_category(t.event_type, t.metadata),
            public.analytics_path(t.page_url),
            CASE WHEN jsonb_typeof(t.metadata) = 'object' THEN t.metadata ELSE '{}'::jsonb END,
            jsonb_build_object('event_type', t.event_type, 'page_url', t.page_url, 'referrer_url', t.referrer_url,
                               'anon_id', t.anon_id, 'session', coalesce(t.session_key::text, t.session_id),
                               'device_type', t.device_type, 'browser', t.browser, 'os', t.os, 'country', t.country,
                               'properties', t.metadata),
            coalesce(t.session_key::text, t.session_id), true
       FROM public.tracking_events t
      WHERE v_anons IS NOT NULL AND t.user_id IS NULL AND t.anon_id = ANY (v_anons)
        AND NOT t.is_bot AND NOT t.is_dup AND t.created_at <= v_joined + interval '10 minutes'
        AND t.created_at <= v_before AND (t.created_at < v_before OR t.id < v_bid)
        AND public.admin_event_category(t.event_type, t.metadata) = ANY (v_types)
      ORDER BY t.created_at DESC, t.id DESC LIMIT v_n)
    UNION ALL
    -- account milestones
    SELECT x.id, x.at, 'db', x.typ, 'account', NULL::text, x.detail, x.detail, NULL::text, false
      FROM (
        SELECT p.id AS id, p.created_at AS at, 'account_created'::text AS typ,
               jsonb_build_object('signup_landing_path', p.signup_landing_path, 'signup_referrer_host', p.signup_referrer_host,
                                  'provider', u.raw_app_meta_data ->> 'provider') AS detail
          FROM public.profiles p LEFT JOIN auth.users u ON u.id = p.id WHERE p.id = p_user_id
        UNION ALL
        SELECT md5(p.id::text || ':verified')::uuid, u.email_confirmed_at, 'email_confirmed', '{}'::jsonb
          FROM public.profiles p JOIN auth.users u ON u.id = p.id WHERE p.id = p_user_id AND u.email_confirmed_at IS NOT NULL
        UNION ALL
        SELECT md5(p.id::text || ':heard')::uuid, p.heard_about_at, 'heard_about_answered',
               jsonb_build_object('answer', p.heard_about)
          FROM public.profiles p WHERE p.id = p_user_id AND p.heard_about IS NOT NULL AND p.heard_about_at IS NOT NULL
      ) x
     WHERE 'account' = ANY (v_types) AND x.at IS NOT NULL
       AND x.at <= v_before AND (x.at < v_before OR x.id < v_bid)
    UNION ALL
    -- places saved (skipped when the matching opportunity_saved event is already in the feed)
    (SELECT s.id, s.created_at, 'db', 'place_saved', 'saves', NULL,
            jsonb_build_object('name', o.name, 'slug', o.slug, 'status', s.status, 'opportunity_id', s.opportunity_id),
            jsonb_build_object('name', o.name, 'slug', o.slug, 'status', s.status, 'opportunity_id', s.opportunity_id,
                               'applied', s.applied, 'bell', s.notify_on_open),
            NULL, false
       FROM public.saved_opportunities s LEFT JOIN public.opportunities o ON o.id = s.opportunity_id
      WHERE 'saves' = ANY (v_types) AND s.user_id = p_user_id
        AND s.created_at <= v_before AND (s.created_at < v_before OR s.id < v_bid)
        AND NOT EXISTS (SELECT 1 FROM public.tracking_events e
                         WHERE e.user_id = p_user_id AND e.event_type = 'opportunity_saved'
                           AND e.created_at BETWEEN s.created_at - interval '2 minutes' AND s.created_at + interval '2 minutes')
      ORDER BY s.created_at DESC, s.id DESC LIMIT v_n)
    UNION ALL
    -- tracker row edited later (updated_at is the only timestamp we keep)
    (SELECT md5(s.id::text || ':updated')::uuid, s.updated_at, 'db', 'tracker_updated', 'saves', NULL,
            jsonb_build_object('name', o.name, 'slug', o.slug, 'status', s.status),
            jsonb_build_object('name', o.name, 'status', s.status, 'applied', s.applied, 'applied_on', s.applied_on,
                               'role_title', s.role_title),
            NULL, false
       FROM public.saved_opportunities s LEFT JOIN public.opportunities o ON o.id = s.opportunity_id
      WHERE 'saves' = ANY (v_types) AND s.user_id = p_user_id AND s.updated_at > s.created_at + interval '1 minute'
        AND s.updated_at <= v_before AND (s.updated_at < v_before OR md5(s.id::text || ':updated')::uuid < v_bid)
      ORDER BY s.updated_at DESC LIMIT v_n)
    UNION ALL
    -- their own (non-directory) places
    (SELECT t.id, t.created_at, 'db', 'own_place_added', 'saves', NULL,
            jsonb_build_object('name', t.organization_name, 'status', t.status),
            jsonb_build_object('name', t.organization_name, 'status', t.status, 'role_title', t.role_title),
            NULL, false
       FROM public.tracker_items t
      WHERE 'saves' = ANY (v_types) AND t.user_id = p_user_id
        AND t.created_at <= v_before AND (t.created_at < v_before OR t.id < v_bid)
      ORDER BY t.created_at DESC, t.id DESC LIMIT v_n)
    UNION ALL
    -- hours logged
    (SELECT x.id, x.created_at, 'db', 'hours_entry', 'hours', NULL,
            jsonb_build_object('hours', x.hours, 'place', coalesce(o.name, x.custom_organization_name),
                               'activity_type', x.activity_type, 'care_level', x.care_level, 'entry_date', x.entry_date),
            jsonb_build_object('hours', x.hours, 'place', coalesce(o.name, x.custom_organization_name),
                               'activity_type', x.activity_type, 'care_level', x.care_level, 'entry_date', x.entry_date,
                               'note', x.moment),
            NULL, false
       FROM public.experience_entries x LEFT JOIN public.opportunities o ON o.id = x.opportunity_id
      WHERE 'hours' = ANY (v_types) AND x.user_id = p_user_id
        AND x.created_at <= v_before AND (x.created_at < v_before OR x.id < v_bid)
        AND NOT EXISTS (SELECT 1 FROM public.tracking_events e
                         WHERE e.user_id = p_user_id AND e.event_type = 'hours_logged'
                           AND e.created_at BETWEEN x.created_at - interval '2 minutes' AND x.created_at + interval '2 minutes')
      ORDER BY x.created_at DESC, x.id DESC LIMIT v_n)
    UNION ALL
    -- recurring shifts set up
    (SELECT s.id, s.created_at, 'db', 'shift_schedule_created', 'hours', NULL,
            jsonb_build_object('place', coalesce(o.name, s.organization_name), 'weekday', s.weekday, 'hours', s.hours),
            jsonb_build_object('place', coalesce(o.name, s.organization_name), 'weekday', s.weekday, 'hours', s.hours,
                               'start_time', s.start_time, 'starts_on', s.starts_on, 'ends_on', s.ends_on, 'paused', s.paused),
            NULL, false
       FROM public.shift_schedules s LEFT JOIN public.opportunities o ON o.id = s.opportunity_id
      WHERE 'hours' = ANY (v_types) AND s.user_id = p_user_id
        AND s.created_at <= v_before AND (s.created_at < v_before OR s.id < v_bid)
      ORDER BY s.created_at DESC, s.id DESC LIMIT v_n)
    UNION ALL
    -- journal entries: metadata only, never the text
    (SELECT j.id, j.created_at, 'db', 'journal_entry_created', 'journal', NULL,
            jsonb_build_object('entry_date', j.entry_date, 'place', coalesce(o.name, j.experience_label),
                               'words', coalesce(array_length(regexp_split_to_array(btrim(j.body), '\s+'), 1), 0)
                                        * (btrim(j.body) <> '')::int,
                               'most_meaningful', j.is_most_meaningful),
            jsonb_build_object('entry_date', j.entry_date, 'place', coalesce(o.name, j.experience_label),
                               'most_meaningful', j.is_most_meaningful, 'source', j.source),
            NULL, false
       FROM public.journal_entries j LEFT JOIN public.opportunities o ON o.id = j.opportunity_id
      WHERE 'journal' = ANY (v_types) AND j.user_id = p_user_id
        AND j.created_at <= v_before AND (j.created_at < v_before OR j.id < v_bid)
        AND NOT EXISTS (SELECT 1 FROM public.tracking_events e
                         WHERE e.user_id = p_user_id AND e.event_type = 'tool_used' AND e.metadata ->> 'feature' = 'journal'
                           AND e.metadata ->> 'action' = 'entry_created'
                           AND e.created_at BETWEEN j.created_at - interval '2 minutes' AND j.created_at + interval '2 minutes')
      ORDER BY j.created_at DESC, j.id DESC LIMIT v_n)
    UNION ALL
    -- free-text feedback
    (SELECT f.id, f.created_at, 'db', 'feedback_submitted', 'feedback', f.page,
            jsonb_build_object('kind', f.kind, 'page', f.page, 'body', f.body),
            jsonb_build_object('kind', f.kind, 'page', f.page, 'body', f.body, 'read_at', f.read_at),
            NULL, false
       FROM public.student_feedback f
      WHERE 'feedback' = ANY (v_types) AND f.user_id = p_user_id
        AND f.created_at <= v_before AND (f.created_at < v_before OR f.id < v_bid)
      ORDER BY f.created_at DESC, f.id DESC LIMIT v_n)
    UNION ALL
    -- listing survey answers
    (SELECT r.id, r.created_at, 'db', 'survey_answered', 'feedback', NULL,
            jsonb_build_object('place', o.name, 'slug', o.slug, 'question', r.question, 'answer', r.answer, 'note', r.note),
            jsonb_build_object('place', o.name, 'question', r.question, 'answer', r.answer, 'note', r.note),
            NULL, false
       FROM public.listing_reports r LEFT JOIN public.opportunities o ON o.id = r.opportunity_id
      WHERE 'feedback' = ANY (v_types) AND r.user_id = p_user_id
        AND r.created_at <= v_before AND (r.created_at < v_before OR r.id < v_bid)
      ORDER BY r.created_at DESC, r.id DESC LIMIT v_n)
    UNION ALL
    -- "ask us to check"
    (SELECT c.id, c.created_at, 'db', 'check_requested', 'check', NULL,
            jsonb_build_object('place', o.name, 'slug', o.slug, 'handled_at', c.handled_at),
            jsonb_build_object('place', o.name, 'handled_at', c.handled_at),
            NULL, false
       FROM public.status_check_requests c LEFT JOIN public.opportunities o ON o.id = c.opportunity_id
      WHERE 'check' = ANY (v_types) AND c.user_id = p_user_id
        AND c.created_at <= v_before AND (c.created_at < v_before OR c.id < v_bid)
      ORDER BY c.created_at DESC, c.id DESC LIMIT v_n)
    UNION ALL
    -- live checks they triggered (check_listing_log.requester is 'u:<user id>')
    (SELECT md5('live:' || l.id::text)::uuid, l.created_at, 'db', 'live_check', 'check', NULL,
            jsonb_build_object('place', o.name, 'slug', o.slug, 'outcome', l.outcome),
            jsonb_build_object('place', o.name, 'outcome', l.outcome, 'ms', l.ms, 'hosts', l.hosts),
            NULL, false
       FROM public.check_listing_log l LEFT JOIN public.opportunities o ON o.id = l.opportunity_id
      WHERE 'check' = ANY (v_types) AND l.requester = 'u:' || p_user_id::text
        AND l.created_at <= v_before AND (l.created_at < v_before OR md5('live:' || l.id::text)::uuid < v_bid)
      ORDER BY l.created_at DESC LIMIT v_n)
    UNION ALL
    -- "tell me when it opens" alerts they were sent
    (SELECT e.id, e.created_at, 'db', 'status_alert', 'check', NULL,
            jsonb_build_object('place', o.name, 'slug', o.slug, 'from_status', e.from_status, 'to_status', e.to_status,
                               'seen', e.seen_at IS NOT NULL, 'emailed', e.emailed_at IS NOT NULL),
            jsonb_build_object('place', o.name, 'from_status', e.from_status, 'to_status', e.to_status, 'opens_on', e.opens_on,
                               'seen_at', e.seen_at, 'emailed_at', e.emailed_at),
            NULL, false
       FROM public.saved_status_events e LEFT JOIN public.opportunities o ON o.id = e.opportunity_id
      WHERE 'check' = ANY (v_types) AND e.user_id = p_user_id
        AND e.created_at <= v_before AND (e.created_at < v_before OR e.id < v_bid)
      ORDER BY e.created_at DESC, e.id DESC LIMIT v_n)
    UNION ALL
    -- reviews / questions / answers they posted
    (SELECT r.id, r.created_at, 'db', 'review_posted', 'posts', NULL,
            jsonb_build_object('place', o.name, 'slug', o.slug, 'rating', r.rating),
            jsonb_build_object('place', o.name, 'rating', r.rating, 'comment', r.comment),
            NULL, false
       FROM public.reviews r LEFT JOIN public.opportunities o ON o.id = r.opportunity_id
      WHERE 'posts' = ANY (v_types) AND r.user_id = p_user_id
        AND r.created_at <= v_before AND (r.created_at < v_before OR r.id < v_bid)
      ORDER BY r.created_at DESC, r.id DESC LIMIT v_n)
    UNION ALL
    (SELECT q.id, q.created_at, 'db', 'question_posted', 'posts', NULL,
            jsonb_build_object('place', o.name, 'slug', o.slug, 'title', q.title),
            jsonb_build_object('place', o.name, 'title', q.title, 'body', q.body),
            NULL, false
       FROM public.opportunity_questions q LEFT JOIN public.opportunities o ON o.id = q.opportunity_id
      WHERE 'posts' = ANY (v_types) AND q.user_id = p_user_id
        AND q.created_at <= v_before AND (q.created_at < v_before OR q.id < v_bid)
      ORDER BY q.created_at DESC, q.id DESC LIMIT v_n)
    UNION ALL
    (SELECT a.id, a.created_at, 'db', 'answer_posted', 'posts', NULL,
            jsonb_build_object('question', q.title),
            jsonb_build_object('question', q.title, 'body', a.body, 'accepted', a.is_accepted),
            NULL, false
       FROM public.question_answers a LEFT JOIN public.opportunity_questions q ON q.id = a.question_id
      WHERE 'posts' = ANY (v_types) AND a.user_id = p_user_id
        AND a.created_at <= v_before AND (a.created_at < v_before OR a.id < v_bid)
      ORDER BY a.created_at DESC, a.id DESC LIMIT v_n)
    UNION ALL
    -- email we sent them
    (SELECT e.id, e.created_at, 'db', 'email_sent', 'email', NULL,
            jsonb_build_object('kind', e.kind, 'subject', e.subject, 'status', e.status),
            jsonb_build_object('kind', e.kind, 'subject', e.subject, 'status', e.status, 'attempts', e.attempts),
            NULL, false
       FROM public.email_log e
      WHERE 'email' = ANY (v_types) AND e.user_id = p_user_id
        AND e.created_at <= v_before AND (e.created_at < v_before OR e.id < v_bid)
      ORDER BY e.created_at DESC, e.id DESC LIMIT v_n)
    UNION ALL
    -- premium
    (SELECT s.id, s.created_at, 'db', 'subscription_created', 'premium', NULL,
            jsonb_build_object('plan', s.plan_type, 'status', s.status),
            jsonb_build_object('plan', s.plan_type, 'status', s.status, 'current_period_end', s.current_period_end,
                               'cancel_at_period_end', s.cancel_at_period_end),
            NULL, false
       FROM public.subscriptions s
      WHERE 'premium' = ANY (v_types) AND s.user_id = p_user_id
        AND s.created_at <= v_before AND (s.created_at < v_before OR s.id < v_bid)
      ORDER BY s.created_at DESC, s.id DESC LIMIT v_n)
  ), page AS MATERIALIZED (
    SELECT * FROM u ORDER BY u.at DESC, u.id DESC LIMIT v_n
  ), keys AS (
    SELECT DISTINCT page.sk FROM page WHERE page.sk IS NOT NULL
  ), sess AS (
    SELECT q.sk,
           min(q.created_at) AS first_at, max(q.created_at) AS last_at, count(*) AS events,
           count(*) FILTER (WHERE q.event_type = 'page_view') AS page_views,
           (array_agg(public.analytics_path(q.page_url) ORDER BY q.created_at) FILTER (WHERE q.event_type = 'page_view'))[1] AS entry_path,
           (array_agg(q.device_type ORDER BY q.created_at) FILTER (WHERE q.device_type IS NOT NULL))[1] AS device_type,
           (array_agg(q.browser ORDER BY q.created_at) FILTER (WHERE q.browser IS NOT NULL))[1] AS browser,
           (array_agg(q.os ORDER BY q.created_at) FILTER (WHERE q.os IS NOT NULL))[1] AS os,
           (array_agg(q.first_referrer_host ORDER BY q.created_at) FILTER (WHERE q.first_referrer_host IS NOT NULL))[1] AS referrer_host
      FROM (
        SELECT t.session_key::text AS sk, t.created_at, t.event_type, t.page_url, t.device_type, t.browser, t.os, t.first_referrer_host
          FROM public.tracking_events t
         WHERE t.session_key IN (SELECT CASE WHEN k.sk ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN k.sk::uuid END FROM keys k)
           AND NOT t.is_bot AND NOT t.is_dup AND t.event_type NOT IN ('web_vitals', 'client_error')
        UNION ALL
        SELECT t.session_id, t.created_at, t.event_type, t.page_url, t.device_type, t.browser, t.os, t.first_referrer_host
          FROM public.tracking_events t
         WHERE t.session_key IS NULL AND t.session_id IN (SELECT k.sk FROM keys k)
           AND NOT t.is_bot AND NOT t.is_dup AND t.event_type NOT IN ('web_vitals', 'client_error')
      ) q
     GROUP BY q.sk
  )
  SELECT
    (SELECT coalesce(jsonb_agg(jsonb_build_object(
              'id', pg.id, 'at', pg.at, 'source', pg.src, 'type', pg.typ, 'category', pg.cat, 'path', pg.path,
              'detail', pg.detail, 'raw', pg.raw, 'session', pg.sk, 'pre_signup', pg.pre) ORDER BY pg.at DESC, pg.id DESC), '[]'::jsonb)
       FROM (SELECT * FROM page ORDER BY page.at DESC, page.id DESC LIMIT v_lim) pg),
    (SELECT coalesce(jsonb_object_agg(s.sk, jsonb_build_object(
              'first_at', s.first_at, 'last_at', s.last_at, 'events', s.events, 'page_views', s.page_views,
              'entry_path', s.entry_path, 'device_type', s.device_type, 'browser', s.browser, 'os', s.os,
              'referrer_host', s.referrer_host)), '{}'::jsonb) FROM sess s),
    (SELECT count(*) > v_lim FROM page)
  INTO v_items, v_sessions, v_has_more;

  RETURN jsonb_build_object('items', v_items, 'sessions', v_sessions, 'has_more', v_has_more);
END;
$fn$;
REVOKE ALL ON FUNCTION public.admin_student_timeline(uuid, timestamptz, uuid, integer, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_student_timeline(uuid, timestamptz, uuid, integer, text[]) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Usage summary (events only; table counts come from admin_student_profile)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_student_usage(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, auth, pg_temp
SET statement_timeout = '5s'
AS $fn$
DECLARE
  v_joined timestamptz;
  v jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();
  SELECT p.created_at INTO v_joined FROM public.profiles p WHERE p.id = p_user_id;
  IF v_joined IS NULL THEN
    RETURN NULL;
  END IF;

  WITH ev AS MATERIALIZED (
    SELECT t.created_at, t.event_type, t.metadata, public.analytics_path(t.page_url) AS path,
           t.device_type, t.browser, t.os, coalesce(t.session_key::text, t.session_id) AS sk
      FROM public.tracking_events t
     WHERE t.user_id = p_user_id AND NOT t.is_bot AND NOT t.is_dup
       AND t.event_type NOT IN ('web_vitals', 'client_error')
     ORDER BY t.created_at DESC
     LIMIT 20000
  ), wk AS (
    SELECT g::date AS wk
      FROM generate_series(date_trunc('week', now() AT TIME ZONE 'America/Chicago') - interval '25 weeks',
                           date_trunc('week', now() AT TIME ZONE 'America/Chicago'), interval '1 week') g
  )
  SELECT jsonb_build_object(
    'first_seen_at', (SELECT min(ev.created_at) FROM ev),
    'last_seen_at', (SELECT max(ev.created_at) FROM ev),
    'events', (SELECT count(*) FROM ev),
    'sessions', (SELECT count(DISTINCT ev.sk) FROM ev),
    'active_days', (SELECT count(DISTINCT (ev.created_at AT TIME ZONE 'America/Chicago')::date) FROM ev),
    'page_views', (SELECT count(*) FROM ev WHERE ev.event_type = 'page_view'),
    'searches', (SELECT count(*) FROM ev WHERE ev.event_type = 'opportunity_search'),
    'zero_result_searches', (SELECT count(*) FROM ev WHERE ev.event_type = 'opportunity_search'
                                AND (ev.metadata ->> 'zero_results' = 'true' OR ev.metadata ->> 'result_count' = '0')),
    'listing_views', (SELECT count(*) FROM ev WHERE ev.event_type = 'opportunity_viewed'),
    'apply_clicks', (SELECT count(*) FROM ev WHERE ev.event_type = 'outbound_apply_click'),
    'weekly', (SELECT coalesce(jsonb_agg(jsonb_build_object('week', w.wk, 'sessions', coalesce(s.n, 0)) ORDER BY w.wk), '[]'::jsonb)
                 FROM wk w
                 LEFT JOIN (SELECT date_trunc('week', ev.created_at AT TIME ZONE 'America/Chicago')::date AS wk,
                                   count(DISTINCT ev.sk) AS n FROM ev GROUP BY 1) s ON s.wk = w.wk),
    'devices', (SELECT coalesce(jsonb_agg(d ORDER BY d.sessions DESC), '[]'::jsonb)
                  FROM (SELECT coalesce(ev.device_type, 'unknown') AS device_type, coalesce(ev.browser, 'unknown') AS browser,
                               coalesce(ev.os, 'unknown') AS os, count(DISTINCT ev.sk) AS sessions, max(ev.created_at) AS last_at
                          FROM ev GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 12) d),
    'top_pages', (SELECT coalesce(jsonb_agg(d ORDER BY d.views DESC), '[]'::jsonb)
                    FROM (SELECT ev.path, count(*) AS views, max(ev.created_at) AS last_at
                            FROM ev WHERE ev.event_type = 'page_view' AND ev.path <> ''
                           GROUP BY 1 ORDER BY 2 DESC LIMIT 10) d),
    'top_searches', (SELECT coalesce(jsonb_agg(d ORDER BY d.searches DESC), '[]'::jsonb)
                       FROM (SELECT lower(btrim(ev.metadata ->> 'query')) AS query, count(*) AS searches,
                                    max(ev.created_at) AS last_at,
                                    (array_agg(nullif(ev.metadata ->> 'result_count', '') ORDER BY ev.created_at DESC))[1] AS last_results
                               FROM ev WHERE ev.event_type = 'opportunity_search' AND btrim(coalesce(ev.metadata ->> 'query', '')) <> ''
                              GROUP BY 1 ORDER BY 2 DESC LIMIT 10) d),
    'features', (SELECT coalesce(jsonb_agg(d ORDER BY d.feature, d.uses DESC), '[]'::jsonb)
                   FROM (SELECT coalesce(ev.metadata ->> 'feature', ev.metadata ->> 'tool', 'other') AS feature,
                                coalesce(ev.metadata ->> 'action', ev.metadata ->> 'button', ev.metadata ->> 'name', '-') AS action,
                                count(*) AS uses, max(ev.created_at) AS last_at
                           FROM ev WHERE ev.event_type = 'tool_used'
                          GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 80) d),
    'funnel', jsonb_build_object(
      'onboarded', coalesce((SELECT p.onboarding_complete FROM public.profiles p WHERE p.id = p_user_id), false),
      'saved', EXISTS (SELECT 1 FROM public.saved_opportunities s WHERE s.user_id = p_user_id)
               OR EXISTS (SELECT 1 FROM public.tracker_items t WHERE t.user_id = p_user_id),
      'applied', EXISTS (SELECT 1 FROM ev WHERE ev.event_type IN ('outbound_apply_click', 'apply_submitted'))
                 OR EXISTS (SELECT 1 FROM public.saved_opportunities s WHERE s.user_id = p_user_id AND s.applied)
                 OR EXISTS (SELECT 1 FROM public.student_applications a WHERE a.student_id = p_user_id),
      'logged_hours', EXISTS (SELECT 1 FROM public.experience_entries x WHERE x.user_id = p_user_id),
      'journaled', EXISTS (SELECT 1 FROM public.journal_entries j WHERE j.user_id = p_user_id),
      'returned_week2', EXISTS (SELECT 1 FROM ev WHERE ev.created_at >= v_joined + interval '7 days'
                                                     AND ev.created_at < v_joined + interval '14 days'))
  ) INTO v;

  RETURN v;
END;
$fn$;
REVOKE ALL ON FUNCTION public.admin_student_usage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_student_usage(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Students list: more columns, filters and sorts (replaces nothing; get_student_list stays for the fallback)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_student_list(
  p_search text DEFAULT NULL,
  p_sort text DEFAULT 'last_active',
  p_desc boolean DEFAULT true,
  p_segment text DEFAULT NULL,
  p_heard text DEFAULT NULL,
  p_has_feedback boolean DEFAULT NULL,
  p_path text DEFAULT NULL,
  p_include_internal boolean DEFAULT false,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  user_id uuid, full_name text, email text, university text, graduation_year integer, city text, state text,
  path text, joined_at timestamptz, last_active_at timestamptz, sessions bigint, saves bigint, hours_logged numeric,
  heard_key text, heard_detail text, feedback_count bigint, is_premium boolean, is_internal boolean, segment text,
  total_count bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, auth, pg_temp
SET statement_timeout = '5s'
AS $fn$
#variable_conflict use_column
DECLARE
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
  v_like text;
  v_sort text := lower(coalesce(p_sort, 'last_active'));
  v_desc boolean := coalesce(p_desc, true);
  v_seg text := nullif(nullif(lower(coalesce(p_segment, '')), 'all'), '');
  v_heard text := nullif(nullif(lower(coalesce(p_heard, '')), 'all'), '');
  v_path text := nullif(nullif(lower(coalesce(p_path, '')), 'all'), '');
BEGIN
  PERFORM public.analytics_assert_admin();
  IF v_seg IS NOT NULL AND v_seg NOT IN ('new', 'active', 'cooling', 'dormant', 'never') THEN
    RAISE EXCEPTION 'Unknown segment %', p_segment USING ERRCODE = '22023';
  END IF;
  IF v_q IS NOT NULL THEN
    v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  END IF;

  RETURN QUERY
  WITH st AS MATERIALIZED (
    SELECT p.id AS s_id, p.full_name AS s_name, u.email::text AS s_email, p.university AS s_uni, p.graduation_year AS s_grad,
           p.city AS s_city, p.state AS s_state, p.pre_med_track AS s_path, p.created_at AS s_joined,
           u.last_sign_in_at AS s_signin, p.is_premium AS s_premium, p.heard_about AS s_heard,
           public.is_internal_user(p.id) AS s_internal
      FROM public.profiles p JOIN auth.users u ON u.id = p.id
     WHERE v_q IS NULL
        OR p.full_name ILIKE v_like OR u.email ILIKE v_like OR p.university ILIKE v_like OR p.city ILIKE v_like
  ), sf AS (
    SELECT st.* FROM st WHERE coalesce(p_include_internal, false) OR NOT st.s_internal
  ), ev AS (
    SELECT t.user_id AS uid, max(t.created_at) AS last_ev,
           count(DISTINCT coalesce(t.session_key::text, t.session_id)) AS n
      FROM public.tracking_events t
     WHERE t.user_id IN (SELECT sf.s_id FROM sf) AND NOT t.is_bot AND NOT t.is_dup
       AND t.event_type NOT IN ('web_vitals', 'client_error')
     GROUP BY t.user_id
  ), sv AS (
    SELECT s.user_id AS uid, count(*) AS c FROM public.saved_opportunities s
     WHERE s.user_id IN (SELECT sf.s_id FROM sf) GROUP BY s.user_id
  ), hr AS (
    SELECT x.user_id AS uid, sum(coalesce(x.hours, 0)) AS h FROM public.experience_entries x
     WHERE x.user_id IN (SELECT sf.s_id FROM sf) GROUP BY x.user_id
  ), fb AS (
    SELECT f.user_id AS uid, count(*) AS c FROM public.student_feedback f
     WHERE f.user_id IN (SELECT sf.s_id FROM sf) GROUP BY f.user_id
  ), r AS (
    SELECT sf.*,
           CASE WHEN sf.s_signin IS NULL AND ev.last_ev IS NULL THEN NULL
                ELSE greatest(coalesce(sf.s_signin, '-infinity'::timestamptz), coalesce(ev.last_ev, '-infinity'::timestamptz)) END AS r_last,
           coalesce(ev.n, 0)::bigint AS r_sessions, coalesce(sv.c, 0)::bigint AS r_saves,
           coalesce(hr.h, 0)::numeric AS r_hours, coalesce(fb.c, 0)::bigint AS r_fb,
           CASE WHEN btrim(coalesce(sf.s_heard, '')) = '' THEN 'none'
                WHEN lower(split_part(sf.s_heard, ':', 1)) IN ('google_search', 'ai_assistant', 'friend_classmate', 'advisor_professor',
                                                              'club_org', 'social_media', 'school_website', 'other')
                  THEN lower(split_part(sf.s_heard, ':', 1))
                ELSE 'other' END AS r_hkey,
           CASE WHEN btrim(coalesce(sf.s_heard, '')) = '' THEN NULL
                WHEN lower(split_part(sf.s_heard, ':', 1)) IN ('google_search', 'ai_assistant', 'friend_classmate', 'advisor_professor',
                                                              'club_org', 'social_media', 'school_website', 'other')
                  THEN nullif(btrim(substr(sf.s_heard, position(':' IN sf.s_heard) + 1)), '')
                ELSE btrim(sf.s_heard) END AS r_hdetail
      FROM sf
      LEFT JOIN ev ON ev.uid = sf.s_id
      LEFT JOIN sv ON sv.uid = sf.s_id
      LEFT JOIN hr ON hr.uid = sf.s_id
      LEFT JOIN fb ON fb.uid = sf.s_id
  ), sg AS (
    SELECT r.*,
           CASE
             WHEN r.s_joined >= now() - interval '14 days' THEN 'new'
             WHEN r.r_last IS NULL OR r.r_last < r.s_joined + interval '1 day' THEN 'never'
             WHEN r.r_last >= now() - interval '7 days' THEN 'active'
             WHEN r.r_last >= now() - interval '30 days' THEN 'cooling'
             ELSE 'dormant'
           END AS r_segment
      FROM r
  ), f AS (
    SELECT sg.*, count(*) OVER () AS r_total
      FROM sg
     WHERE (v_seg IS NULL OR sg.r_segment = v_seg)
       AND (v_heard IS NULL OR sg.r_hkey = v_heard)
       AND (p_has_feedback IS NULL OR (sg.r_fb > 0) = p_has_feedback)
       AND (v_path IS NULL OR coalesce(sg.s_path, 'none') = v_path)
  )
  SELECT f.s_id, f.s_name, f.s_email, f.s_uni, f.s_grad, f.s_city, f.s_state, f.s_path, f.s_joined, f.r_last, f.r_sessions,
         f.r_saves, f.r_hours, f.r_hkey, f.r_hdetail, f.r_fb, f.s_premium, f.s_internal, f.r_segment, f.r_total
    FROM f
   ORDER BY
     CASE WHEN v_sort = 'name' AND v_desc THEN lower(f.s_name) END DESC NULLS LAST,
     CASE WHEN v_sort = 'name' AND NOT v_desc THEN lower(f.s_name) END ASC NULLS LAST,
     CASE WHEN v_sort = 'school' AND v_desc THEN lower(f.s_uni) END DESC NULLS LAST,
     CASE WHEN v_sort = 'school' AND NOT v_desc THEN lower(f.s_uni) END ASC NULLS LAST,
     CASE WHEN v_sort = 'city' AND v_desc THEN lower(f.s_city) END DESC NULLS LAST,
     CASE WHEN v_sort = 'city' AND NOT v_desc THEN lower(f.s_city) END ASC NULLS LAST,
     CASE WHEN v_sort = 'path' AND v_desc THEN f.s_path END DESC NULLS LAST,
     CASE WHEN v_sort = 'path' AND NOT v_desc THEN f.s_path END ASC NULLS LAST,
     CASE WHEN v_sort = 'heard' AND v_desc THEN f.r_hkey END DESC NULLS LAST,
     CASE WHEN v_sort = 'heard' AND NOT v_desc THEN f.r_hkey END ASC NULLS LAST,
     CASE WHEN v_sort = 'joined' AND v_desc THEN f.s_joined END DESC NULLS LAST,
     CASE WHEN v_sort = 'joined' AND NOT v_desc THEN f.s_joined END ASC NULLS LAST,
     CASE WHEN v_sort = 'sessions' AND v_desc THEN f.r_sessions END DESC NULLS LAST,
     CASE WHEN v_sort = 'sessions' AND NOT v_desc THEN f.r_sessions END ASC NULLS LAST,
     CASE WHEN v_sort = 'saves' AND v_desc THEN f.r_saves END DESC NULLS LAST,
     CASE WHEN v_sort = 'saves' AND NOT v_desc THEN f.r_saves END ASC NULLS LAST,
     CASE WHEN v_sort = 'hours' AND v_desc THEN f.r_hours END DESC NULLS LAST,
     CASE WHEN v_sort = 'hours' AND NOT v_desc THEN f.r_hours END ASC NULLS LAST,
     CASE WHEN v_sort = 'feedback' AND v_desc THEN f.r_fb END DESC NULLS LAST,
     CASE WHEN v_sort = 'feedback' AND NOT v_desc THEN f.r_fb END ASC NULLS LAST,
     CASE WHEN v_sort = 'last_active' AND NOT v_desc THEN f.r_last END ASC NULLS LAST,
     f.r_last DESC NULLS LAST,
     f.s_joined DESC,
     f.s_id
   LIMIT v_limit OFFSET v_offset;
END;
$fn$;
REVOKE ALL ON FUNCTION public.admin_student_list(text, text, boolean, text, text, boolean, text, boolean, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_student_list(text, text, boolean, text, text, boolean, text, boolean, integer, integer) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Resumes: let admins read a student's file (needed to create a signed URL; the bucket stays private)
-- ---------------------------------------------------------------------------
DO $do$
BEGIN
  DROP POLICY IF EXISTS "Admins read student resumes" ON storage.objects;
  CREATE POLICY "Admins read student resumes" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'resumes' AND public.has_role((SELECT auth.uid()), 'admin'));
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Could not create the admin resume read policy (not the owner of storage.objects). Create it in the dashboard SQL editor.';
END
$do$;
