-- Manually seed volunteer pages for Dallas flagship hospitals whose listed website is stale, so discovery
-- never reached the real volunteer page (2026-12-01 coverage check). Additive: inserts crawl rows only.
-- Undo: DELETE FROM crawl.pages WHERE discovered_via = 'manual';  (page_opportunities cascades or delete first)
BEGIN;
INSERT INTO crawl.hosts(host) VALUES ('www.parklandhealth.org'), ('utswmed.org') ON CONFLICT DO NOTHING;
WITH seeds(url, host, system_key, page_kind, opp) AS (VALUES
  ('https://www.parklandhealth.org/volunteers', 'www.parklandhealth.org', 'parklandhospital.com', 'general_volunteer', '535e0fd7-8794-41b9-958e-5e5e4c5388bd'::uuid),
  ('https://utswmed.org/patient-resources/support-services/volunteer-services/', 'utswmed.org', 'utsouthwestern.edu', 'general_volunteer', 'a82346b5-da30-49b4-a940-eb404ba00103'::uuid)
), ins AS (
  INSERT INTO crawl.pages (url, host, system_key, page_kind, discovered_via, tier, next_check_at)
  SELECT url, host, system_key, page_kind::program_kind, 'manual', 1, timestamptz '2026-01-01'
    FROM seeds
  ON CONFLICT (url) DO UPDATE SET tier = 1, next_check_at = timestamptz '2026-01-01'
  RETURNING id, url
)
INSERT INTO crawl.page_opportunities (page_id, opportunity_id, scope)
SELECT ins.id, seeds.opp, 'facility' FROM ins JOIN seeds USING (url)
ON CONFLICT DO NOTHING;
SELECT id, url, tier FROM crawl.pages WHERE discovered_via = 'manual';
COMMIT;
