# Directory expansion: candidate import (spec 2.1 follow-up)

Owner-approved import of `directory.facility_candidates` into `public.opportunities`. Code: `scripts/directory/import-candidates.ts` (runner), `import-rules.ts` (pure rules, unit-tested in `import-rules.test.ts`), `verify-import.ts` (post-import checks). Migration: `supabase/migrations/20261203001000_import_provenance.sql` (applied, recorded in `supabase_migrations.schema_migrations`).

```
npx tsx scripts/directory/import-candidates.ts --plan    # rules + dedupe, report only (.data-src/import/plan.json, drops.json)
npx tsx scripts/directory/import-candidates.ts --dry     # every batch inside BEGIN ... ROLLBACK
npx tsx scripts/directory/import-candidates.ts --apply   # one transaction per batch (<= 2,000 rows)
npx tsx scripts/directory/verify-import.ts --n=50        # invariants, read-API probes, random sample vs the federal files
npm run directory:test                                    # 36 tests
```

Only candidates still `pending` are read, so a second `--apply` imports nothing; `(source, external_id)` is also UNIQUE with `ON CONFLICT DO NOTHING`.

## Safety properties

- Additive: new rows only. No existing listing's `name`, `description`, `website` or `location` (or any other column) was touched; `max(updated_at)` over the 9,516 existing rows is unchanged (2026-03-24).
- Every new row has `source` (`cms_hospice` | `hrsa_health_center` | `va_facility`), `external_id` (CCN, BPHC site number, VA station number), `import_batch` and `imported_at`. `category_source = 'expansion_import'`, `taxonomy_version = 2026-12-02.1`.
- Migration adds `import_batch`, `imported_at` (+ partial index) and widens the `tags` CHECK with `medicare_volunteer_program` (still NOT VALID, like the original).
- `directory.facility_candidates.review_status` is now `accepted` (extra.import_batch set) or `rejected` (extra.reject_reason set); nothing is left `pending`.
- Batches: `expansion-<date>-<source>-NN`, `<date>` = 2026-12-01 (UTC date of the run).

## Inclusion rules

| Source | Included when | category / type / tags |
|---|---|---|
| `cms_hospice` (CMS Hospice General Information; every row is a currently Medicare-certified provider) | street address with a digit and not a PO box; city; state in the 50 + DC + PR/GU/VI; coordinates (ZIP centroid from the build; 20 more from `directory.place_centroids` by city + state, `coord_basis` recorded in the candidate row); CCN not already in `opportunities.ccn` | `hospice` / `hospice` / `{medicare_volunteer_program}` (42 CFR 418.78). Status stays `unknown`: nothing was verified per facility. `ccn` set. |
| `hrsa_health_center` (HRSA Data Warehouse, 2026-11-30) | Permanent location; not co-located with a school or a domestic-violence shelter; operating calendar not Seasonal; operating hours not 0; name does not mark it as mobile / van / school / telehealth / virtual / administrative / HQ / billing / warehouse / seasonal; street address; coordinates | `community_health_center` / `clinic` / `{}`. `hrsa_site_id` set. Website (56% of sites) and phone kept; websites are cleaned (`http://` added to bare hosts, host lower-cased, obvious TLD typos such as `.or` dropped, social pages dropped). Site names that are a bare town or program get the operating organisation as a prefix (`Horizon Health and Wellness - Casa Grande`). |
| `va_facility` (VHA layer, VAMC / HCC / CLC) | not already in the directory (see below) | `hospital` / `hospital` for medical centers and community living centers, `clinic` / `clinic` when kind is HCC or the name says clinic or outpatient; tag `va`. The source layer has no street address, so `address` is null. |

Other fields: `location` = `City, ST`; `hours_required = 'Varies'`, `acceptance_likelihood = 'medium'`, `requirements = {}`, `country_code = 'US'` (the legacy defaults); `description` is one plain sentence (hospice: "Medicare-certified hospice in Phoenix, AZ. Hospices are required to involve volunteers in patient care."; HRSA: "Federally funded community health center site operated by X in City, ST." or "... look-alike site ..."; VA: "Veterans Health Administration facility in City, ST. VA facilities run a Voluntary Service program for volunteers."). Slug = kebab-case name, plus the city when the name lacks it, then the state, then `-2`, `-3`; checked against all existing slugs (0 duplicates, all match `^[a-z0-9-]{3,120}$`).

## Dedupe

Against existing rows (never imported): CCN, BPHC site id, normalised name + city + state, and a facility within 0.3 mile (0.483 km) whose normalised name is similar (token score >= 0.5; >= 0.4 for VA). VA also drops any candidate with an existing VA-tagged or VA-named row within 1 km (one campus is one facility). Within the candidates: same organisation at the same address (HRSA: same health center number; hospice: same normalised name) and same normalised name + address (HRSA lists a grantee site and its look-alike twin under different numbers).

## Numbers (live DB)

| | rows |
|---|---|
| candidates reviewed | 18,302 (6,468 hospice, 11,721 HRSA, 113 VA) |
| imported | **17,068** (hospice 6,442; HRSA 10,588; VA 38) |
| not imported | 1,234 |
| listings after import | 26,584 (9,516 existing + 17,068 new), 26,584 distinct slugs |

Not imported, by reason:

| Reason | hospice | HRSA | VA |
|---|---|---|---|
| duplicate of an existing row: same name + city | 8 | 0 | 0 |
| duplicate of an existing row: within 0.3 mi with a similar name | 7 | 48 | 27 |
| duplicate of an existing VA campus | 0 | 0 | 48 |
| duplicate within the candidates: same organisation + address | 3 | 652 | 0 |
| duplicate within the candidates: same name + address | 1 | 179 | 0 |
| excluded: name says mobile / school / telehealth / administrative / HQ | 0 | 144 | 0 |
| excluded: no street address (PO box, no number, or missing) | 4 | 92 | 0 |
| excluded: shelter co-located / seasonal | 0 | 18 | 0 |
| no city / no coordinates | 3 | 0 | 0 |
| **total** | 26 | 1,133 | 75 |

Dropped (existing duplicates 138, within-candidate duplicates 835, exclusions 261). One slice, 180 rows (179 HRSA look-alike twins, 1 hospice), was found by the 50-row check after the first apply and was removed from the batch tables and marked `rejected`; the rule now runs in the importer.

New rows by category: community_health_center 10,588 (6,519 with a website), hospice 6,442, hospital 29, clinic 9, in all 54 jurisdictions (50 states, DC, PR, GU, VI). Every new row has latitude, longitude, state_code, city, category and slug (0 missing). Hospice coordinates are ZIP-centroid approximations (`coord_basis` is stored on the candidate row, not on the listing); do not use them for street-level distance.

## Verification

- `verify-import.ts`: random samples compared with the CMS, HRSA and VHA source files: 50 rows / 481 fields and a second 300 rows / 2,889 fields (name, address, city, state, phone, website, coordinates, ids, category and tag): **100%** correct. A field-level check cannot see duplicates; the Charlotte read-API probe did (the same site listed twice as grantee and look-alike), which led to the extra dedupe key.
- Read API (`public.mcp_search_opportunities`, view refreshed with `directory.refresh_entries()`): new rows are returned for hospice Houston TX (260), hospice Phoenix AZ (140), community_health_center Chicago IL (198), Fresno CA (90), Charlotte NC (44). `mcp_directory_stats`: 26,584 facilities, hospice 6,446, community_health_center 10,601.
- Website liveness of the 6,519 new HRSA sites is not checked by this importer; `scripts/directory/verify-links.ts` (link verification, migration 20261203001100) is the tool for that and will see them as `link_status = 'unknown'`.

## SEO prerender and dist size (`scripts/prerender-seo.ts`)

Before: 9,516 opportunity pages, dist 106.7 MB (59.5 MB of it opportunity pages at 6.3 KB each). Adding all 17,068 at the old size would have given about 215 MB. Changes:

1. The 1.5 KB fallback stylesheet was inlined in every page; it is now `dist/static-fallback.css` (only the rule that hides the static copy when JS runs stays inline).
2. Template indentation and blank lines collapsed; `twitter:title/description/image` dropped (X uses the `og:*` tags). Opportunity pages are 5.0 KB (was 6.3 KB).
3. City hub pages list at most 100 sites (HTML and JSON-LD) plus a search link.
4. New rows (rows with `import_batch`) are prerendered only when they have a website or the city has >= 3 listings; order is existing rows, new rows with a website, new rows in the biggest cities, and the 150 MiB guard (with 5 MiB reserved for sitemaps and data files) drops the tail. The SPA serves every listing page either way (`vercel.json` rewrite to `app-shell.html`).
5. Prerendered listing pages are indexable only when they have data of their own: a confirmed application status, crawler-extracted requirements, a review, or `opportunities.requirements` (`src/lib/seo/indexable.ts`; statuses from RPC `seo_directory_statuses`, crawler requirements from `seo_requirement_slugs`). The rest get `noindex, follow` and are left out of `sitemap-opportunities-*.xml`; the client applies the same rule from `/seo-data/indexable-listings.json`. If the status RPC fails the build indexes every listing, as before; if only `seo_requirement_slugs` fails it indexes by status alone. The numbers below predate this rule.

After `npm run build` (env from `.env.local`): dist 147.6 MiB (154.8 MB), 20,665 files; 19,078 opportunity pages (9,516 existing, 6,519 new with a website, 3,043 new in cities with >= 3 listings), 52 state pages, 1,168 city pages, sitemap with 19,078 opportunity URLs and 1,221 location URLs. Not prerendered: 1,777 new rows by policy (no website, city with < 3 listings) and 5,729 by the size budget (all in the "city >= 3" tier, smallest cities last). `seo-data` is 4.9 MB (largest state file, california.json, is 0.77 MB: the client hubs read it).

Open points for the lead: the file count (20.7k) is near the range where some hosts cap a deployment, so check the Vercel deployment limit before shipping; the `/map` page now downloads 26.5k points in 27 parallel pages instead of 10.

## Rollback

Per batch or everything (the rows are new, so deleting them restores the previous state exactly):

```sql
BEGIN;
-- candidates go back to the review queue
UPDATE directory.facility_candidates
   SET review_status = 'pending', extra = extra - 'import_batch'
 WHERE extra->>'import_batch' LIKE 'expansion-2026-12-01-%';
UPDATE directory.facility_candidates
   SET review_status = 'pending', extra = extra - 'reject_reason'
 WHERE review_status = 'rejected' AND extra ? 'reject_reason';   -- optional: also reopens the rejected ones
DELETE FROM public.opportunities WHERE import_batch LIKE 'expansion-2026-12-01-%';
COMMIT;
SELECT directory.refresh_entries();
```

One batch: `DELETE FROM public.opportunities WHERE import_batch = 'expansion-2026-12-01-cms_hospice-02';` (batch ids: `cms_hospice-01..04`, `hrsa_health_center-01..06`, `va_facility-01`). Rows of the 180 removed twins are no longer in any batch. The migration columns (`import_batch`, `imported_at`, the widened `tags` check) are harmless to leave in place; after a full rollback a later `import-candidates.ts --apply` would rerun the rules on the pending candidates.
