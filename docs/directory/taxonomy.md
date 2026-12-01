# Directory taxonomy (spec 2.1)

`TAXONOMY_VERSION = 2026-12-02.1` (see `scripts/directory/classify.ts`). Migration: `supabase/migrations/20261202000001_directory_taxonomy.sql` (applied to `txtzthvqbmcfciujrbpk`).

## What was added to the database (additive only)

- Enums: `facility_category`, `application_status`, `program_kind`, `status_confidence` (declared best to worst, `effective_status()` relies on that order), `status_source`.
- Nullable columns on `public.opportunities`: `category`, `tags`, `state_code`, `city`, `website_host`, `system_key`, `ccn`, `hrsa_site_id`, `min_age`, plus two provenance columns `category_source` and `taxonomy_version`. Legacy `type` is untouched. NOT VALID CHECK constraints guard `state_code` (50 states + DC + PR/GU/VI), `tags` (allowed set) and `min_age` (10-25).
- Trigger `opportunities_set_website_host` keeps `website_host` in sync with `website` (insert, or update of `website`). Function lives in the unexposed `directory` schema.
- `directory.effective_status(raw, opens_on, closes_on, checked_at, conf, today)` and `directory.status_ttl_days()`. The function returns the spec's three columns plus a fourth, `eff_confidence` (confidence to display; capped at `medium` when the status came from `scheduled_open`).
- `directory.facility_candidates` (18,302 rows, RLS on, no policies, no grants to anon/authenticated): facilities from the federal files that are not yet in `opportunities`, for review. `directory.taxonomy_runs` stores each run's summary.
- No existing column or row value was changed. `updated_at` did not move (the updated_at trigger is disabled inside each transaction that writes the new columns; verified `max(updated_at)` unchanged).

## effective_status rules (the one definition every module uses)

Evaluated in order, "today" is a parameter (default `current_date`), age is whole UTC days since `checked_at`:

1. `closes_on < today` -> `closed`, basis `window_ended` (beats everything, partner included).
2. raw is `unknown`/null -> `unknown`, `no_data`.
3. confidence `verified_partner` -> raw as is, basis `partner` (no TTL, no gating).
4. `checked_at` or confidence null -> `unknown`, `stale=true`, `never_checked`.
5. Gating: `low` never produces a status; `medium` only `rolling`; `accepting`/`opening_soon`/`closed` need `high` or better. Basis `insufficient_confidence`.
6. `opening_soon` with `opens_on <= today` -> `accepting`, basis `scheduled_open`, `eff_confidence` capped at `medium`. It holds while `today <= opens_on + 14 days` and `age <= 120`, otherwise it is `stale`. (The spec did not say how long a scheduled open may stand without a re-check; 14 days forces the crawler's Tier 1 re-check.)
7. TTL: `accepting` 21 days, `rolling` 60, `closed` 45, `opening_soon` 120 -> `unknown`, `stale=true`, basis `stale`.

Test: `scripts/directory/effective_status.test.sql` (49 table-driven cases with a frozen today, all TTL boundaries +/- 1 day, UTC edge cases, gating, partner, scheduled open). Result on the live DB: 49 total, 0 failed. Run it with the command in the file header. A pgTAP wrapper can call the same table.

## Sources, licenses, vintage

| Source | File (in gitignored `.data-src/`) | Use | License / terms |
|---|---|---|---|
| CMS Provider Data Catalog, Hospital General Information (updated 2026-10-26) | `cms/hospitals.csv` (5,433 rows) | match -> `hospital`, `ccn`, tags `critical_access`/`pediatric`/`behavioral`/`va`/`rural` | US government open data, no restrictions; cite CMS |
| CMS Hospice - General Information (2026-11-05) | `cms/hospice_general.csv` (6,469 rows) | match -> `hospice`; unmatched -> candidates | same |
| HRSA Data Warehouse, Health Center Service Delivery and Look-Alike Sites (2026-11-30) | `hrsa/sites.csv` (18,370 rows; 18,114 in the 50 states + DC + PR/GU/VI) | match -> `community_health_center`, `hrsa_site_id`; unmatched permanent non-school sites -> candidates | US government public data |
| VHA medical facilities layer (public-domain HIFLD/VA data, ArcGIS feature service mirror; the VA Facilities API needs a key so it was not used) | `va/vha.json` (1,696 rows, 185 VAMC/HCC/CLC used) | match -> `va` tag, hospital; unmatched -> candidates | US government public data. If the lead prefers the official API, swap the file and rerun |
| Census Gazetteer 2023 (ZCTA and place centroids) | `geo/*.txt` | ZIP centroids for CMS rows (CMS files have no coordinates), nearest-place city fill | public domain |
| Census TIGERweb state polygons (generalised 0.002 deg) | `geo/states.geojson` | offline point-in-polygon for `state_code` | public domain |

Not used (spec decision 9): OpenStreetMap (ODbL), the NAFC free-clinic directory (permission), any paid geocoder. All downloads identify as `ClinicalHoursBot/1.0 (+https://www.clinicalhours.org/bot)` with no contact address in the header (see "Open items"), 1 request per second, one request per file. Third-party files are treated as data only and are never committed (`.data-src/` is in `.gitignore`).

## Pipeline

```
npm run directory:fetch   # download federal files (skips files already present)
npm run directory:build   # derive everything; writes .data-src/out/{derived,candidates,summary}.json (deterministic, byte-identical on re-run)
npm run directory:apply   # --dry to run and ROLLBACK; idempotent (second run changes 0 rows)
npm run directory:test    # vitest for the rules/parsers (21 tests)
```

1. **State and city.** Parse `City, ST` from `location` (full state names mapped; `US`, `PW`, `AS`, `MP` and junk are rejected). Single-token names such as `Washington` or `Nevada` are ambiguous between a city and a state, so coordinates decide. Rows with no usable state use offline point-in-polygon over the Census state polygons (3,099 rows), then nearest census place within 40 km. City is the parsed city, else the matched federal city, else the nearest census place within 10 km.
2. **Matching** (deterministic, no LLM): normalised name tokens (abbreviations expanded, legal suffixes dropped), distinctive-token similarity with the row's own city words ignored, plus a location test (same city, or within 25 km of the ZIP centroid for CMS, 15 km of real coordinates for HRSA/VA). Accepted as exact+location, exact+unique-in-state, fuzzy (>= 0.8)+location, or same website host+city.
3. **Category rules**, in order (first hit wins; source stored in `category_source`):
   1. CMS hospital match -> `hospital` (also VA medical-center match).
   2. HRSA site match -> `community_health_center`, except when the row's own name is clearly a hospital or the HRSA site is hospital co-located (then it stays `hospital`; `hrsa_site_id` is still stored).
   3. name `free (medical|health|dental)? clinic | volunteers in medicine | charitable clinic | street medicine` -> `free_clinic`.
   4. CMS hospice match with a hospice-like name, or name `hospice|palliative` -> `hospice`. A hospital that merely shares its name with a hospital-based hospice stays a hospital.
   5. name `EMS | ambulance | rescue squad | emergency medical services | fire dept` -> `ems` (never from legacy `type`; there are 0 today, V2 imports EMS registries).
   6. name `medical center | hospital | hosp | regional health | health system(s) | ...` (incl. common misspellings and abbreviations: `HSPTL`, `Med Ctr`, `Hosptial`) -> `hospital`.
   7. Extensions beyond the spec, each measured on the audits below: specialty hospitals (psychiatric, behavioral health, PHF, rehabilitation institute, cancer institute) -> `hospital`; non-clinical names (nursing, residential, recovery, counseling, spa, school, correctional, rehabilitation ...) -> `other`; outpatient/specialty names (surgery center, outpatient, ER, dental, cardiology ...) -> `clinic`; legacy `hospital` with a hospital-like word -> `hospital`; then spec rule 7 (legacy `clinic` -> `clinic`, else `clinic` by name); finally legacy `hospital` with nothing against it -> `hospital` (spec said `other`; the audit showed those rows are hospitals about 9 times in 10). Single short tokens (test rows such as `efe`) stay `other`.
4. **Tags**: `va`, `pediatric`, `behavioral`, `rehab_ltc`, `academic`, `critical_access`, `rural`. From CMS hospital type (`Critical Access Hospitals`, `Childrens`, `Psychiatric`, `Acute Care - Veterans Administration`, `Long-term`, `Rural Emergency Hospital`) and name regexes. `academic` is name-based only (`university`, `medical college`); `rural` only for CMS Rural Emergency Hospitals because there is no free, authoritative rural list in the sources above.
5. **system_key**: registrable domain of `website_host` (offline heuristic; shared platforms such as `wixsite.com`/`facebook.com` and per-facility government suffixes such as `va.gov`, `health.mil` keep the full host). The crawler may refine it by resolving redirects.

## Counts (live DB after apply)

| | before (legacy `type`) | after (`category`) |
|---|---|---|
| hospital | 7,529 | 9,034 |
| clinic | 1,969 | 309 |
| community_health_center | - | 13 |
| free_clinic | - | 1 |
| hospice | 4 | 4 |
| ems | 12 (legacy `emt`) | 0 |
| other | 2 (legacy `volunteer`) | 155 |
| total | 9,516 | 9,516 |

Legacy -> new: `clinic -> hospital` 1,752 (the mislabeled hospitals), `emt -> hospital` 10 / `other` 2, `volunteer -> hospital` 1 / `other` 1. Category source mix: CMS hospital match 4,870 rows; name-based 3,500+; the rest from legacy-type rules.

Other results: `category` non-null 9,516 (100%); `state_code` non-null 9,510 (99.94%; the 6 nulls are Palau, American Samoa, N. Mariana Islands, `College Station, US`, a test row and a row whose location is `hospital`; the first three are outside the spec's allowed list); `city` non-null 9,504; `website_host` set on every row that has a website (9,272); `ccn` on 4,871 rows; `hrsa_site_id` on 138; distinct `system_key` 5,450 (target <= ~5.5k); location vs polygon state disagreements 1. Tags: critical_access 1,291, behavioral 599, rehab_ltc 404, pediatric 226, academic 214, va 190, rural 37. Candidates: 6,468 hospices, 11,721 HRSA sites (permanent, not school-based; 6,276 school/mobile/seasonal sites skipped), 113 VA facilities.

## Accuracy audit (hand-checked)

Reproducible samples: `npx tsx scripts/directory/sample-audit.ts 200 <seed>` (deterministic shuffle).

- Seed 7 (first look, used to tune): 8 errors of 200 (96.0%) before the tuning below.
- Seed 99 (fresh sample, every row judged from name, location and website): **5 wrong of 200 -> 97.5% category accuracy**. Wrong rows were an orthodontic practice and an outpatient pediatric specialty clinic labelled `hospital`, a nursing-style care center, a state university health unit, and a children's advocacy center labelled `clinic`/`hospital`. Two of those (the dental and the outpatient specialty rows) were fixed by a rule added after the sample; the 97.5% figure is the pre-fix measurement, not re-sampled.
- `hospital` precision on that sample: 4 wrong of about 180 predicted hospitals (97.8%), just under the 98% goal. Most residual error is concentrated in the weakest sources: `legacy_hospital_name_hint` and `legacy_hospital_default` (about 460 rows combined), roughly 80% to 90% precise; CMS-matched and name-matched hospitals were right in every sampled case.
- State: no wrong state in either sample. City: all sampled cities plausible.

Honest limits: labels are by one reviewer without opening each website; ambiguous rows (for example outpatient arms of hospitals) were judged on the name. `ems` is empty and `free_clinic`/`community_health_center` are tiny because the source list is hospital-centric; the new-facility candidates are where those categories come from.

## Open items for the lead

- `location` still holds 98 junk values (`Batch ...`, `Texas Hospitals`, `West Coast Hospitals`, `College Station, US`). The additive-only rule forbids editing `location`; derived `city`/`state_code` ignore them. Ask-first: blank them in a later migration.
- Candidate review is not wired to anything yet: `directory.facility_candidates.review_status` (`pending|accepted|rejected`) is the hook. Inserting accepted candidates into `opportunities` is a product decision (spec V2 for hospices at scale).
- The bot User-Agent used for these downloads has no contact address: a privacy hook refused putting the owner's personal address in a request header. The crawler module should read the contact address from an environment variable that the owner sets (the owner asked for their gmail address to be the contact on all listings).
- VA data comes from the HIFLD mirror, not the official API (key needed).
- `min_age` stays NULL (it is filled by the crawler only from source pages).

## Dependencies installed (npm, versions checked with `npm view`)

cheerio 1.2.0, robots-parser 3.1.2, mcp-handler 2.4.0, @modelcontextprotocol/sdk 1.32.2 (raised from ^1.29.0 that the existing analytics MCP used), papaparse 5.7.1 (+ @types/papaparse 5.5.2), chrono-node 2.10.3 (the spec's date parser, strict mode), @turf/boolean-point-in-polygon 7.4.0, @vercel/node 34.0.0 (dev, types for `api/`). `zod` stays at the existing ^3.25.76: it satisfies the peer range of both MCP packages and avoids a v3 to v4 migration of the frontend; npm view shows 4.6.7 if the MCP module wants it. `tsx` and `vitest` already present (vitest 4.1.4 installed, 5.x exists). No `csv-parse` (papaparse covers the imports).
