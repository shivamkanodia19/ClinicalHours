-- Hide near-duplicate facilities from the MCP directory (directory.suppressions; the site's own tables are untouched).
-- Re-runnable. Undo: DELETE FROM directory.suppressions WHERE reason LIKE 'dedupe:%'; SELECT directory.refresh_entries();
-- Pairs, same state:
--   dedupe:hospital  both from the original listing set, both hospitals, within 0.12 mi, one normalized name contains the other
--   dedupe:samename  identical normalized names within 0.05 mi (any source)
-- In each pair the weaker row is suppressed: known crawl status > working website > any website > older row.
BEGIN;
WITH o AS (
  SELECT op.id, op.state_code st, op.latitude la, op.longitude lo, op.category::text cat, op.import_batch, op.created_at,
         regexp_replace(lower(regexp_replace(op.name, '^(the|ascension|harris county hospital district|tristar|hca|chi|cha|dignity health|baylor scott (&|and) white( -)?)\s+', '', 'i')), '[^a-z0-9]', '', 'g') n,
         ( CASE WHEN e.raw_status IS NOT NULL AND e.raw_status::text <> 'unknown' THEN 8 ELSE 0 END
         + CASE WHEN op.link_status IN ('ok','redirected') THEN 4 ELSE 0 END
         + CASE WHEN op.website IS NOT NULL THEN 2 ELSE 0 END ) score
  FROM public.opportunities op
  LEFT JOIN directory.entries_mv e ON e.id = op.id
  WHERE op.latitude IS NOT NULL
), pairs AS (
  SELECT a.id aid, b.id bid, a.score asc_, b.score bsc, a.created_at ac, b.created_at bc,
         69 * sqrt((a.la-b.la)^2 + ((a.lo-b.lo)*cos(radians(a.la)))^2) mi,
         a.n = b.n same, (a.import_batch IS NULL AND b.import_batch IS NULL AND a.cat = 'hospital' AND b.cat = 'hospital') hosp,
         (length(a.n) > 8 AND length(b.n) > 8 AND (position(a.n IN b.n) > 0 OR position(b.n IN a.n) > 0)) contains
  FROM o a JOIN o b ON a.id < b.id AND a.st = b.st AND abs(a.la-b.la) < 0.003 AND abs(a.lo-b.lo) < 0.003
), hits AS (
  SELECT CASE WHEN (asc_, bc) >= (bsc, ac) THEN bid ELSE aid END loser,
         CASE WHEN same AND mi <= 0.05 THEN 'dedupe:samename' ELSE 'dedupe:hospital' END reason
  FROM pairs
  WHERE (same AND mi <= 0.05) OR (hosp AND contains AND mi <= 0.12)
)
INSERT INTO directory.suppressions (opportunity_id, reason)
SELECT DISTINCT ON (loser) loser, reason FROM hits
ON CONFLICT DO NOTHING;
COMMIT;
