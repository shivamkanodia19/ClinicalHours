-- crawler wiring: point the directory read API at crawl.* results (spec 2.2 / 2.4).
-- Replaces directory.program_status_v and directory.status_history_v (created empty by 20261202000020) with
-- views over crawl.*, keeping EXACTLY the same column names, types and order so directory.entries_mv, the
-- 4 directory RPCs and directory.effective_status() need no change. directory.entries_mv is refreshed by
-- directory.refresh_entries() (pg_cron every 6 h) and reads these views at refresh time.
-- Plain owner-privileged views: callers (SECURITY DEFINER RPCs) need no grant on crawl.*. One transaction.
BEGIN;

-- One row per (facility, program kind): the best checked page. Facility-scoped beats system-scoped, then
-- trust (status_confidence enum order), then recency. Never-checked pages (blocked, 404, not yet fetched)
-- and pages without a program kind are left out: the facility then reads as 'unknown' like before.
CREATE OR REPLACE VIEW directory.program_status_v AS
SELECT DISTINCT ON (po.opportunity_id, p.page_kind)
       po.opportunity_id                   AS opportunity_id,
       p.page_kind                         AS page_kind,
       p.raw_status                        AS raw_status,
       p.opens_on                          AS opens_on,
       p.closes_on                         AS closes_on,
       p.apply_url                         AS apply_url,
       p.evidence                          AS evidence,
       p.confidence                        AS confidence,
       p.source                            AS source,
       p.checked_at                        AS checked_at,
       p.closed_reason                     AS closed_reason,
       coalesce(p.final_url, p.url)        AS source_url
  FROM crawl.page_opportunities po
  JOIN crawl.pages p ON p.id = po.page_id
 WHERE p.page_kind IS NOT NULL
   AND p.checked_at IS NOT NULL
 ORDER BY po.opportunity_id, p.page_kind,
          (po.scope = 'facility') DESC,
          p.confidence NULLS LAST,
          p.checked_at DESC NULLS LAST,
          p.id;

-- Status changes per facility (dates only): a check whose classified status differs from the previous known
-- one. First classification (prev 'unknown') and manual_lock / error rows are not changes.
CREATE OR REPLACE VIEW directory.status_history_v AS
SELECT DISTINCT
       po.opportunity_id                   AS opportunity_id,
       (pc.checked_at AT TIME ZONE 'UTC')::date AS changed_on,
       pc.new_status                       AS status
  FROM crawl.page_checks pc
  JOIN crawl.page_opportunities po ON po.page_id = pc.page_id
 WHERE pc.error IS NULL
   AND pc.new_status IS NOT NULL
   AND pc.prev_status IS NOT NULL
   AND pc.prev_status <> 'unknown'
   AND pc.prev_status <> pc.new_status;

REVOKE ALL ON directory.program_status_v, directory.status_history_v FROM PUBLIC, anon, authenticated;

INSERT INTO supabase_migrations.schema_migrations(version, name)
VALUES ('20261203000010', 'status_views') ON CONFLICT DO NOTHING;
COMMIT;
