-- Suppress listings students cannot use, plus same-name duplicates that share a website.
-- Undo: DELETE FROM directory.suppressions WHERE reason IN ('scope:correctional','dedupe:samesite'); SELECT directory.refresh_entries();
BEGIN;
INSERT INTO directory.suppressions (opportunity_id, reason)
SELECT e.id, 'scope:correctional' FROM directory.entries_mv e
 WHERE e.name ~* '(correction|prison|penitentiary|detention facility|jail|inmate)'
ON CONFLICT DO NOTHING;

INSERT INTO directory.suppressions (opportunity_id, reason)
SELECT DISTINCT b.id, 'dedupe:samesite'
  FROM directory.entries_mv a JOIN directory.entries_mv b
    ON a.slug < b.slug AND lower(a.name) = lower(b.name) AND a.state_code = b.state_code
   AND a.website IS NOT NULL AND lower(a.website) = lower(b.website)
   AND 69*sqrt(power(a.latitude-b.latitude,2)+power((a.longitude-b.longitude)*cos(radians(a.latitude)),2)) < 0.25
 WHERE (b.raw_status IS NULL OR b.raw_status = 'unknown' OR a.raw_status = b.raw_status)
ON CONFLICT DO NOTHING;
COMMIT;
SELECT directory.refresh_entries();
SELECT reason, count(*) FROM directory.suppressions GROUP BY 1 ORDER BY 1;
