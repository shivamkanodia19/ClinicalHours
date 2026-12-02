-- Round 4 listing data fixes. NOT APPLIED: review the row counts, then apply by hand.
-- Every update is guarded (only touches rows still in the bad state) so re-running is a no-op.
BEGIN;

-- 1. Type chip vs About text: imported CMS hospitals filed as "clinic" whose description starts "General Acute Care Hospital"
--    (about 49 rows, e.g. Mayo Clinic Arizona). The listing page shows the type column, so correct the column.
UPDATE public.opportunities
   SET type = 'hospital'
 WHERE type = 'clinic'
   AND description ILIKE 'General Acute Care Hospital%';

-- 2. Raw import suffixes in names ("Valle del Sol_502"). The UI already hides these; this cleans the stored value (8 rows).
--    Slugs are left alone so existing links keep working.
UPDATE public.opportunities
   SET name = btrim(regexp_replace(regexp_replace(name, '(_\s*[0-9]+)+\s*$', ''), '_', ' ', 'g'))
 WHERE name ~ '_[0-9]+$';

-- 3. Missing word in the OSU Total Health Care Center descriptions ("operated by Ohio State University, the in Columbus").
UPDATE public.opportunities
   SET description = replace(description, 'Ohio State University, the in Columbus', 'Ohio State University, in Columbus')
 WHERE slug IN ('osu-total-health-care-center-outpatient-care-east-columbus', 'osu-total-health-care-center-rardin-columbus')
   AND description LIKE '%University, the in Columbus%';

COMMIT;
