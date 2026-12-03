-- "Tell me when it opens": alerts for places a student saved.
--
--   * saved_opportunities.notify_on_open     per-place switch, default on
--   * email_preferences.saved_alerts         new email kind, default on (the student saved the place)
--   * saved_status_baseline                  last status we compared for each saved row (side table, see below)
--   * saved_status_events                    "this saved place changed", read by the dashboard, mailed by send-notifications
--   * saved_current_status()                 one set-based read of every saved place's CURRENT directory status
--   * detect_saved_status_changes()          compares current vs baseline, writes events. Service role / cron only
--   * saved_alerts_pending() / _mark()       what send-notifications mails, and marking it mailed
--   * admin_saved_alerts_stats()             audience numbers for the admin Growth page
--   * email_eligible / email_unsubscribe     new versions that know about saved_alerts
--
-- Status source: the same effective status the listing page shows (directory.entries_mv + directory.effective_status,
-- exactly as directory._search does on its default path), so stale and low-confidence pages count as "unknown",
-- and suppressed listings are skipped. Nothing here touches the crawler or the view.
-- Nothing here sends email or schedules anything. Safe to re-run.

-- ── 1. Columns ────────────────────────────────────────────────────────────
ALTER TABLE public.saved_opportunities ADD COLUMN IF NOT EXISTS notify_on_open boolean NOT NULL DEFAULT true;
ALTER TABLE public.email_preferences   ADD COLUMN IF NOT EXISTS saved_alerts   boolean NOT NULL DEFAULT true;

ALTER TABLE public.email_log DROP CONSTRAINT IF EXISTS email_log_kind_check;
ALTER TABLE public.email_log ADD CONSTRAINT email_log_kind_check
  CHECK (kind IN ('announcement','reminder','digest','openings','verification','saved_alert'));

-- ── 2. Baseline side table ────────────────────────────────────────────────
-- A side table (not columns on saved_opportunities) so the cron job never writes the student's own row:
-- no updated_at bumps, no owner-editable baseline, nothing to carry through undo, import or merge code.
-- opportunity_id is kept so a merged listing (merge_opportunity repoints the saved row) re-baselines silently.
CREATE TABLE IF NOT EXISTS public.saved_status_baseline (
  saved_id       uuid PRIMARY KEY REFERENCES public.saved_opportunities(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL,
  opportunity_id uuid NOT NULL,
  status         text NOT NULL,
  checked_on     date NOT NULL
);
ALTER TABLE public.saved_status_baseline ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.saved_status_baseline FROM anon, authenticated;

-- ── 3. Events ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.saved_status_events (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  opportunity_id uuid NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  from_status    text,
  to_status      text NOT NULL CHECK (to_status IN ('accepting','rolling','opening_soon','closed')),
  opens_on       date,
  checked_on     date NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  seen_at        timestamptz,
  emailed_at     timestamptz,
  UNIQUE (user_id, opportunity_id, to_status, checked_on)
);
CREATE INDEX IF NOT EXISTS saved_status_events_user_idx ON public.saved_status_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS saved_status_events_unmailed_idx ON public.saved_status_events (created_at)
  WHERE emailed_at IS NULL AND to_status <> 'closed';

ALTER TABLE public.saved_status_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS saved_status_events_owner_select ON public.saved_status_events;
CREATE POLICY saved_status_events_owner_select ON public.saved_status_events
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS saved_status_events_owner_update ON public.saved_status_events;
CREATE POLICY saved_status_events_owner_update ON public.saved_status_events
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
REVOKE ALL ON public.saved_status_events FROM anon, authenticated;
GRANT SELECT ON public.saved_status_events TO authenticated;
GRANT UPDATE (seen_at) ON public.saved_status_events TO authenticated;   -- the only column a student may change; no client insert or delete

-- ── 4. Which transitions alert ────────────────────────────────────────────
-- 'opened': moved up the openness ladder (not open / opening soon  ->  opening soon / accepting / rolling).
-- 'closed': an open place closed.  Anything else (rolling <-> accepting, open -> unknown, unknown -> closed): no event.
CREATE OR REPLACE FUNCTION public.saved_status_transition(p_from text, p_to text)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = '' AS $$
  SELECT CASE
    WHEN r.t > 0 AND r.t > r.f THEN 'opened'
    WHEN p_to = 'closed' AND r.f > 0 THEN 'closed'
  END
  FROM (SELECT
          CASE p_from WHEN 'accepting' THEN 2 WHEN 'rolling' THEN 2 WHEN 'opening_soon' THEN 1 ELSE 0 END AS f,
          CASE p_to   WHEN 'accepting' THEN 2 WHEN 'rolling' THEN 2 WHEN 'opening_soon' THEN 1 ELSE 0 END AS t) r
$$;

-- ── 5. Current status of every saved place (one statement) ────────────────
CREATE OR REPLACE FUNCTION public.saved_current_status()
RETURNS TABLE (saved_id uuid, user_id uuid, opportunity_id uuid, notify_on_open boolean,
               status text, opens_on date, checked_on date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.id, s.user_id, s.opportunity_id, s.notify_on_open,
         coalesce(es.status, 'unknown'::public.application_status)::text,
         e.opens_on,
         (e.checked_at AT TIME ZONE 'UTC')::date
  FROM public.saved_opportunities s
  JOIN directory.entries_mv e ON e.id = s.opportunity_id
  LEFT JOIN LATERAL (
    -- same gate as directory._search: effective_status() never runs for listings with no program
    SELECT f.* FROM (SELECT 1 WHERE e.raw_status IS NOT NULL LIMIT 1) gate
    CROSS JOIN LATERAL directory.effective_status(e.raw_status, e.opens_on, e.closes_on, e.checked_at, e.confidence, directory._today()) f
  ) es ON true
  WHERE NOT EXISTS (SELECT 1 FROM directory.suppressions x WHERE x.opportunity_id = e.id)
$$;

-- ── 6. Detection ──────────────────────────────────────────────────────────
-- Idempotent: re-running without a directory change writes nothing (events are unique, baseline writes only on change).
-- The first time a saved row is seen it is only baselined (no event), so the initial state never alerts.
-- A place whose status turns "unknown" (stale page, low confidence) keeps its last known baseline,
-- so open -> unknown -> open does not alert twice. Places with notify_on_open off are baselined but get no event.
CREATE OR REPLACE FUNCTION public.detect_saved_status_changes()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r jsonb;
BEGIN
  WITH cur AS (
    SELECT c.*, b.status AS prev_status, (b.saved_id IS NOT NULL AND b.opportunity_id = c.opportunity_id) AS baselined
    FROM public.saved_current_status() c
    LEFT JOIN public.saved_status_baseline b ON b.saved_id = c.saved_id
  ),
  ev AS (
    INSERT INTO public.saved_status_events (user_id, opportunity_id, from_status, to_status, opens_on, checked_on)
    SELECT c.user_id, c.opportunity_id, c.prev_status, c.status,
           CASE WHEN c.status = 'opening_soon' THEN c.opens_on END,
           coalesce(c.checked_on, directory._today())
    FROM cur c
    WHERE c.baselined AND c.notify_on_open
      AND public.saved_status_transition(c.prev_status, c.status) IS NOT NULL
    ON CONFLICT (user_id, opportunity_id, to_status, checked_on) DO NOTHING
    RETURNING 1
  ),
  base AS (
    INSERT INTO public.saved_status_baseline AS b (saved_id, user_id, opportunity_id, status, checked_on)
    SELECT c.saved_id, c.user_id, c.opportunity_id,
           CASE WHEN c.status = 'unknown' AND c.baselined THEN c.prev_status ELSE c.status END,
           directory._today()
    FROM cur c
    ON CONFLICT (saved_id) DO UPDATE
      SET status = excluded.status, opportunity_id = excluded.opportunity_id,
          user_id = excluded.user_id, checked_on = excluded.checked_on
      WHERE (b.status, b.opportunity_id) IS DISTINCT FROM (excluded.status, excluded.opportunity_id)
    RETURNING (xmax = 0) AS inserted
  )
  SELECT jsonb_build_object(
           'events', (SELECT count(*) FROM ev),
           'baselined_new', (SELECT count(*) FROM base WHERE inserted),
           'baseline_updated', (SELECT count(*) FROM base WHERE NOT inserted))
    INTO r;
  RETURN r;
END $$;

-- ── 7. Mailing helpers ────────────────────────────────────────────────────
-- Unmailed "opened" events of eligible, verified students from the last p_days days (so switching email on later
-- never mails old news). Closed events are never mailed. Places whose bell is off, or that the student has already
-- applied to / finished with, are skipped.
CREATE OR REPLACE FUNCTION public.saved_alerts_candidates(p_days int DEFAULT 7)
RETURNS TABLE (event_id uuid, user_id uuid, email text, full_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT ev.id, el.user_id, el.email, el.full_name
  FROM public.saved_status_events ev
  JOIN public.email_eligible('saved_alert') el ON el.user_id = ev.user_id
  JOIN public.saved_opportunities s ON s.user_id = ev.user_id AND s.opportunity_id = ev.opportunity_id AND s.notify_on_open
    AND s.status IN ('Saved','Researching')   -- not for places the student already applied to or closed out
  WHERE ev.emailed_at IS NULL AND ev.to_status <> 'closed'
    AND ev.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 30)))
$$;

-- One row per student with everything to put in their one email. Creates the unsubscribe token on demand.
CREATE OR REPLACE FUNCTION public.saved_alerts_pending(p_days int DEFAULT 7, p_limit int DEFAULT 300)
RETURNS TABLE (user_id uuid, email text, full_name text, token uuid, events jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
#variable_conflict use_column
DECLARE n int := least(greatest(coalesce(p_limit, 300), 1), 1000);
BEGIN
  INSERT INTO public.email_unsubscribe_tokens (user_id)
  SELECT x.user_id FROM (SELECT DISTINCT c.user_id FROM public.saved_alerts_candidates(p_days) c ORDER BY 1 LIMIT n) x
  ON CONFLICT (user_id) DO NOTHING;

  RETURN QUERY
  SELECT a.user_id, a.email, a.full_name, tk.token,
         jsonb_agg(jsonb_build_object(
           'id', ev.id, 'to_status', ev.to_status, 'from_status', ev.from_status, 'opens_on', ev.opens_on,
           'checked_on', ev.checked_on, 'name', o.name, 'location', o.location, 'slug', o.slug) ORDER BY ev.created_at, ev.id)
  FROM public.saved_alerts_candidates(p_days) a
  JOIN public.saved_status_events ev ON ev.id = a.event_id
  JOIN public.opportunities o ON o.id = ev.opportunity_id
  JOIN public.email_unsubscribe_tokens tk ON tk.user_id = a.user_id
  GROUP BY a.user_id, a.email, a.full_name, tk.token
  ORDER BY a.user_id
  LIMIT n;
END $$;

CREATE OR REPLACE FUNCTION public.saved_alerts_mark(p_event_ids uuid[])
RETURNS int
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH u AS (
    UPDATE public.saved_status_events SET emailed_at = now()
    WHERE id = ANY (p_event_ids) AND emailed_at IS NULL
    RETURNING 1)
  SELECT count(*)::int FROM u
$$;

-- ── 8. Audience (kind 'saved_alert' -> email_preferences.saved_alerts, default on) ─
CREATE OR REPLACE FUNCTION public.email_eligible(p_kind text)
RETURNS TABLE (user_id uuid, email text, full_name text, last_active timestamptz, city text, state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT u.id, u.email::text, p.full_name, u.last_sign_in_at, p.city, p.state
  FROM auth.users u
  JOIN public.profiles p ON p.id = u.id
  LEFT JOIN public.email_preferences e ON e.user_id = u.id
  WHERE u.email IS NOT NULL
    AND p.email_verified IS TRUE
    AND u.deleted_at IS NULL
    AND (u.banned_until IS NULL OR u.banned_until < now())
    AND COALESCE(u.is_anonymous, false) = false
    AND NOT public.is_internal_user(u.id)
    AND NOT COALESCE(e.unsubscribed_all, false)
    AND CASE p_kind
          WHEN 'announcement' THEN COALESCE(e.announcements, true)
          WHEN 'reminder'     THEN COALESCE(e.reminders, true)
          WHEN 'digest'       THEN COALESCE(e.weekly_digest, false)
          WHEN 'openings'     THEN COALESCE(e.openings, false)
          WHEN 'saved_alert'  THEN COALESCE(e.saved_alerts, true)
          ELSE false
        END
$$;

-- One unsubscribe stops everything, including saved-place alerts.
CREATE OR REPLACE FUNCTION public.email_unsubscribe(p_token uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid;
BEGIN
  SELECT t.user_id INTO uid FROM public.email_unsubscribe_tokens t WHERE t.token = p_token;
  IF uid IS NULL THEN RETURN false; END IF;
  UPDATE public.profiles SET email_opt_in = false WHERE id = uid;
  INSERT INTO public.email_preferences (user_id, announcements, reminders, weekly_digest, openings, saved_alerts, unsubscribed_all)
  VALUES (uid, false, false, false, false, false, true)
  ON CONFLICT (user_id) DO UPDATE SET
    announcements = false, reminders = false, weekly_digest = false, openings = false, saved_alerts = false, unsubscribed_all = true;
  RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.email_unsubscribe(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.email_unsubscribe(uuid) TO anon, authenticated;

-- Rows already unsubscribed get the new switch off too (they were created before the column existed).
UPDATE public.email_preferences SET saved_alerts = false WHERE unsubscribed_all IS TRUE AND saved_alerts;

-- ── 9. Admin numbers ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_saved_alerts_stats()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();   -- admin (has_role) or service_role
  WITH cur AS (SELECT * FROM public.saved_current_status()),
  by_status AS (SELECT status, count(*) places, count(DISTINCT user_id) students FROM cur GROUP BY status),
  weekly AS (
    SELECT date_trunc('week', created_at)::date AS week, count(*) FILTER (WHERE to_status <> 'closed') opened,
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
END $$;

-- ── 10. Privileges ────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION
  public.saved_status_transition(text, text), public.saved_current_status(), public.detect_saved_status_changes(),
  public.saved_alerts_candidates(int), public.saved_alerts_pending(int, int), public.saved_alerts_mark(uuid[]), public.admin_saved_alerts_stats(), public.email_eligible(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.saved_status_transition(text, text), public.saved_current_status(), public.detect_saved_status_changes(),
  public.saved_alerts_candidates(int), public.saved_alerts_pending(int, int), public.saved_alerts_mark(uuid[]), public.email_eligible(text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_saved_alerts_stats() TO authenticated, service_role;  -- guarded inside by analytics_assert_admin()

-- Run after each directory refresh (NOT scheduled by this migration). directory_refresh_entries runs at :10 every 6 h:
--   select cron.schedule('detect-saved-status-changes', '25 */6 * * *', $$select public.detect_saved_status_changes()$$);
