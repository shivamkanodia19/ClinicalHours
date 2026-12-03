-- Reliability batch D (second audit): alerts, jobs, crawler queue. Idempotent.
--   M21  A place's first crawl (unknown -> open) is 'first_check', not 'opened': no email, the dashboard still lists the event.
--   M22  cron_health(): last result of every pg_cron job, for the daily heartbeat. cron.job_run_details kept 30 days, not 7.
--   L19  crawler_writer may read crawl_priority_requests() so the crawl can check what students asked about first.

-- ── M21 ───────────────────────────────────────────────────────────────────
-- 'first_check': we had no status for the place (baseline unknown or none) and the first read says rolling or accepting.
-- Nothing changed for the student, so it is not an "opened" alert. unknown -> opening_soon stays 'opened' (a dated, real signal).
CREATE OR REPLACE FUNCTION public.saved_status_transition(p_from text, p_to text)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = '' AS $$
  SELECT CASE
    WHEN r.t = 2 AND r.f = 0 AND coalesce(p_from, 'unknown') = 'unknown' THEN 'first_check'
    WHEN r.t > 0 AND r.t > r.f THEN 'opened'
    WHEN p_to = 'closed' AND r.f > 0 THEN 'closed'
  END
  FROM (SELECT
          CASE p_from WHEN 'accepting' THEN 2 WHEN 'rolling' THEN 2 WHEN 'opening_soon' THEN 1 ELSE 0 END AS f,
          CASE p_to   WHEN 'accepting' THEN 2 WHEN 'rolling' THEN 2 WHEN 'opening_soon' THEN 1 ELSE 0 END AS t) r
$$;

-- Events are still written for first_check (the dashboard shows them); only 'opened' events are mailed.
CREATE OR REPLACE FUNCTION public.saved_alerts_candidates(p_days int DEFAULT 7)
RETURNS TABLE (event_id uuid, user_id uuid, email text, full_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT ev.id, el.user_id, el.email, el.full_name
  FROM public.saved_status_events ev
  JOIN public.email_eligible('saved_alert') el ON el.user_id = ev.user_id
  JOIN public.saved_opportunities s ON s.user_id = ev.user_id AND s.opportunity_id = ev.opportunity_id AND s.notify_on_open
    AND s.status IN ('Saved','Researching')   -- not for places the student already applied to or closed out
  WHERE ev.emailed_at IS NULL AND ev.to_status <> 'closed'
    AND public.saved_status_transition(ev.from_status, ev.to_status) = 'opened'   -- not first_check
    AND ev.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 30)))
$$;

-- ── M22 ───────────────────────────────────────────────────────────────────
-- Latest run of each pg_cron job. The heartbeat connects as crawler_writer, which cannot read the cron schema.
CREATE OR REPLACE FUNCTION public.cron_health()
RETURNS TABLE (jobname text, active boolean, last_status text, last_end timestamptz, failed_24h int)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF to_regclass('cron.job') IS NULL OR to_regclass('cron.job_run_details') IS NULL THEN RETURN; END IF;
  RETURN QUERY EXECUTE $q$
    SELECT j.jobname::text, j.active,
           (SELECT d.status FROM cron.job_run_details d WHERE d.jobid = j.jobid ORDER BY d.start_time DESC LIMIT 1)::text,
           (SELECT d.end_time FROM cron.job_run_details d WHERE d.jobid = j.jobid ORDER BY d.start_time DESC LIMIT 1),
           (SELECT count(*)::int FROM cron.job_run_details d
             WHERE d.jobid = j.jobid AND d.status = 'failed' AND d.start_time > now() - interval '24 hours')
      FROM cron.job j ORDER BY j.jobname
  $q$;
END $$;
REVOKE ALL ON FUNCTION public.cron_health() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cron_health() TO service_role;

-- run_retention(): job history 30 days instead of 7 (a weekly job needs more than one run to be visible). Body is the 20261214000100 version, otherwise unchanged.
CREATE OR REPLACE FUNCTION public.run_retention()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_checks bigint := 0;
  v_cron bigint := 0;
  v_rate bigint := 0;
  v_live bigint := 0;
  v_req bigint := 0;
BEGIN
  IF to_regclass('crawl.page_checks') IS NOT NULL THEN
    DELETE FROM crawl.page_checks
     WHERE checked_at < now() - interval '180 days'
       AND (
         (error IS NULL
          AND new_status IS NOT NULL
          AND prev_status IS NOT NULL
          AND prev_status <> 'unknown'
          AND prev_status <> new_status) IS NOT TRUE
       );
    GET DIAGNOSTICS v_checks = ROW_COUNT;
  END IF;

  IF to_regclass('cron.job_run_details') IS NOT NULL THEN
    DELETE FROM cron.job_run_details WHERE end_time < now() - interval '30 days';
    GET DIAGNOSTICS v_cron = ROW_COUNT;
  END IF;

  IF to_regclass('public.edge_function_rate_limits') IS NOT NULL THEN
    DELETE FROM public.edge_function_rate_limits WHERE updated_at < now() - interval '1 day';
    GET DIAGNOSTICS v_rate = ROW_COUNT;
  END IF;

  IF to_regclass('public.check_listing_log') IS NOT NULL THEN
    DELETE FROM public.check_listing_log WHERE created_at < now() - interval '30 days';
    GET DIAGNOSTICS v_live = ROW_COUNT;
  END IF;

  -- Handled queue requests older than 90 days. Open ones stay until the crawler handles them.
  -- listing_reports (the private survey) is deliberately NOT pruned here: the owner wants to keep those answers.
  IF to_regclass('public.status_check_requests') IS NOT NULL THEN
    DELETE FROM public.status_check_requests WHERE handled_at IS NOT NULL AND handled_at < now() - interval '90 days';
    GET DIAGNOSTICS v_req = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'page_checks', v_checks,
    'cron_job_run_details', v_cron,
    'edge_function_rate_limits', v_rate,
    'check_listing_log', v_live,
    'status_check_requests', v_req
  );
END;
$$;
REVOKE ALL ON FUNCTION public.run_retention() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_retention() TO service_role;

-- ── L19 + M22: crawler_writer (the crawl and heartbeat connection) ────────
-- crawl_priority_requests() is read-only (opportunity ids, slugs, counts). crawl_requests_mark_handled() is NOT granted:
-- status_requests_mark_covered() already clears requests after each covered page is read.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crawler_writer') THEN
    GRANT EXECUTE ON FUNCTION public.crawl_priority_requests(int, int) TO crawler_writer;
    GRANT EXECUTE ON FUNCTION public.cron_health() TO crawler_writer;
  END IF;
END $$;
