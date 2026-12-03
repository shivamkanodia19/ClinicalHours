-- Reliability audit 2026-12 (docs/research/2026-12-reliability-audit.md), finding H4 and the M9 heartbeat check.
-- APPLIED 2026-12-02 (tested in a rolled-back transaction with a forced follow-up failure). Idempotent. One transaction-safe file (no BEGIN/COMMIT).
--
-- 1. directory.refresh_entries() refreshed the materialized view and then cleaned the dirty list and settled status requests in
--    the same transaction. An error in either follow-up step rolled back the refresh too, so statuses stopped decaying and
--    stale positives stayed visible. The follow-up steps now run in their own sub-transaction: if they fail, the refresh and
--    directory.meta.refreshed_at still commit, and a WARNING lands in the cron log.
-- 2. The crawl heartbeat (crawler/scripts/heartbeat.ts, role crawler_writer) reads directory.meta.refreshed_at and fails when
--    the refresh is older than 13 h. It needs SELECT on that one table.

SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION directory.refresh_entries() RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_start timestamptz := clock_timestamp();
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY directory.entries_base_mv;
  INSERT INTO directory.meta (id, refreshed_at) VALUES (1, now())
  ON CONFLICT (id) DO UPDATE SET refreshed_at = excluded.refreshed_at;
  BEGIN
    -- The refresh has absorbed every live result written before it started. The 2 minute margin covers a write that was still
    -- committing (a live save has a 5 s timeout). A dirty id kept a little longer returns the same row either way.
    DELETE FROM directory.entries_dirty WHERE marked_at < v_start - interval '2 minutes';
    PERFORM public.status_requests_mark_covered(NULL);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'refresh_entries follow-up failed (refresh kept): % %', SQLSTATE, SQLERRM;
  END;
  RETURN now();
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crawler_writer') THEN
    GRANT USAGE ON SCHEMA directory TO crawler_writer;
    GRANT SELECT ON directory.meta TO crawler_writer;
  END IF;
END $$;
