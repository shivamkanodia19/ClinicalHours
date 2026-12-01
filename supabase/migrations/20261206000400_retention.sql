-- Weekly retention for append-only tables on the free-tier database (500 MB).
-- Deletes: crawl.page_checks > 180 days (rows that record a status change are kept: directory.status_history_v reads them), cron.job_run_details > 7 days,
-- public.edge_function_rate_limits rows not updated for 1 day.
-- Does NOT touch public.tracking_events (owner decision).
-- Idempotent: safe to run more than once.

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
BEGIN
  IF to_regclass('crawl.page_checks') IS NOT NULL THEN
    -- Keep status-change rows; the condition mirrors directory.status_history_v. IS NOT TRUE also deletes rows where it is NULL.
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
    DELETE FROM cron.job_run_details WHERE end_time < now() - interval '7 days';
    GET DIAGNOSTICS v_cron = ROW_COUNT;
  END IF;

  IF to_regclass('public.edge_function_rate_limits') IS NOT NULL THEN
    DELETE FROM public.edge_function_rate_limits WHERE updated_at < now() - interval '1 day';
    GET DIAGNOSTICS v_rate = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'page_checks', v_checks,
    'cron_job_run_details', v_cron,
    'edge_function_rate_limits', v_rate
  );
END;
$$;

REVOKE ALL ON FUNCTION public.run_retention() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.run_retention() FROM anon, authenticated;
-- service_role keeps EXECUTE so the function can be run manually.
GRANT EXECUTE ON FUNCTION public.run_retention() TO service_role;

-- Weekly, Sunday 04:30 UTC.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'run_retention_weekly') THEN
      PERFORM cron.unschedule('run_retention_weekly');
    END IF;
    PERFORM cron.schedule('run_retention_weekly', '30 4 * * 0', 'select public.run_retention()');
  END IF;
END $$;
