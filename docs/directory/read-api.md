# Directory read API (spec 2.3)

The only surface the MCP server (and later the site) uses to read the directory. Applied by
`supabase/migrations/20261202000020_directory_read_api.sql`. Tests: `supabase/tests/directory_read_api.test.sql`.

## What exists

| Object | Purpose |
|---|---|
| `directory.entries_mv` | One row per facility with a slug: taxonomy columns, coordinates, best program (raw status), all programs as jsonb. Unexposed. |
| `directory.program_status_v`, `directory.status_history_v` | Interface views the freshness pipeline fills. Zero rows today, so every facility is `unknown`. |
| `directory.zip_centroids` (33,791) | Census 2023 ZCTA gazetteer centroids plus a state from point-in-polygon. |
| `directory.place_centroids` (32,052) | Census 2023 place gazetteer centroids, names normalised by `directory.norm_place()` ("St." = "Saint"). |
| `directory.suppressions` | Kill switch. A row hides a facility immediately (checked at call time, not only at refresh). |
| `directory.meta` | `refreshed_at`, `last_crawl_run_id`. |
| `directory.refresh_entries()` | `REFRESH ... CONCURRENTLY` plus meta update. `service_role` only. pg_cron job `directory_refresh_entries` runs it at minute 10 every 6 hours. |
| `public.mcp_search_opportunities`, `mcp_get_opportunity`, `mcp_list_upcoming_openings`, `mcp_directory_stats` | The 4 RPCs. `SECURITY DEFINER`, `STABLE`, `search_path` pinned to empty, EXECUTE revoked from PUBLIC and granted to `anon` and `authenticated` only. |
| `public.seo_directory_statuses()`, `public.seo_requirement_slugs()` | Build-time SEO RPCs, not used by MCP. Statuses: one `jsonb` of confirmed statuses keyed by slug (migration `20261206000300`). Requirement slugs: one `text[]` of slugs with crawler-extracted requirements, suppressions excluded (migration `20261207000100`). Both read once per production build by `scripts/prerender-seo.ts`. |

`anon` and `authenticated` have no USAGE on schema `directory` and no privilege on any object in it; the schema is not exposed by PostgREST (verified: `Accept-Profile: directory` returns PGRST106, direct table reads return 406).

Status is never read raw. Every RPC applies `directory.effective_status()` at call time, so a dead crawler cannot keep a stale `accepting` alive.

## Contracts

All results are `jsonb`. Validation errors are SQLSTATE `22023` with an actionable message, which PostgREST returns as HTTP 400 `{code, message}`. Invalid enum values are `22P02`.

Every response has `as_of` (UTC date statuses were evaluated for) and `data_version` (opaque string that changes when `entries_mv` is refreshed; use it in cache keys and do not show it to users).

### `mcp_search_opportunities(p_query, p_state, p_city, p_zip, p_radius_miles=25, p_categories, p_statuses, p_programs, p_max_min_age, p_limit=10, p_offset=0)`

Returns `{results[], total, next_offset, status_counts{accepting,opening_soon,rolling,closed,unknown}, suggestions[], as_of, data_version}`.

- Needs at least one of `p_query`, `p_state`, `p_zip` (a query made only of punctuation does not count).
- `p_limit` clamps to 1..25, `p_offset` to 0..100, `p_radius_miles` to 1..100. `p_query` is cut to 80 characters and reduced to lowercase alphanumeric tokens (max 6), so there is no LIKE or regex injection.
- `p_zip` must be 5 digits and present in the ZCTA table. `p_city` needs `p_state`, at most 60 characters; if `p_zip` is also given the ZIP wins. `p_max_min_age` is 13..21. Filter arrays hold at most 10 values.
- Geo: ZIP or city centroid, bounding-box prefilter, haversine miles. Facilities in the named city are also included when they have no usable coordinates.
- Text: every token must appear in `name + city`; if no facility matches every token anywhere, it falls back to trigram similarity (typo tolerance).
- Order: status rank (accepting, opening_soon, rolling, closed, unknown), then distance, then relevance, then name, then slug (stable pagination).
- `p_programs` picks, per facility, the best program among the requested kinds and reports that program's own status. Facilities with no known program of that kind are excluded.
- `p_max_min_age` keeps facilities with no stated minimum age (their `min_age` is `null`).
- `next_offset` is `null` when there is no next page or the 100-row offset cap is reached. **The opaque cursor is the MCP layer's job**: encode `next_offset` (for example base64 of `{"o":N}`), decode it back to `p_offset`, and reject anything that does not parse. The hard cap lives in SQL, so a forged cursor cannot read past offset 100 + limit 25.
- `suggestions` is non-empty only when `total = 0`: `{"type":"widen_radius","radius_miles":N,"total":N}` and `{"type":"drop_filter","filter":"statuses|categories|programs|max_min_age","total":N}`, only where the relaxed query would return results.

### OpportunitySummary (the exact key allowlist)

```
slug, name, category, tags[], city, state, distance_miles|null,
application{ status, program|null, opens_on|null, closes_on|null, closed_reason|null, checked_on|null,
             stale, confidence|null, source|null, evidence|null, apply_url|null },
min_age|null, links{ facility_website|null }
```

Rules built into the serializer:

- When the effective status is `unknown`, `evidence`, `opens_on` and `closes_on` are `null` (they would describe a stale or low-confidence reading). `stale`, `checked_on`, `confidence` and `apply_url` stay.
- `evidence` is capped at 200 characters, control characters are stripped, and text matching the prompt-injection deny-list (`ignore all|previous`, `system prompt`, `you are an|the ai|assistant`, `<|`) is dropped.
- `apply_url`, `source_url` and `facility_website` are returned only if they are `http(s)` URLs up to 500 characters.
- `links.clinicalhours` (UTM link) is not produced here; the MCP layer builds it from the slug.
- No ids, UUIDs, raw timestamps, coordinates, email, hours, requirements or description are ever returned.

### `mcp_get_opportunity(p_slug)`

`p_slug` must match `^[a-z0-9-]{3,120}$` (else `22023`). Returns SQL `NULL` (JSON `null`) for an unknown or suppressed slug; the MCP layer turns that into the spec's "No opportunity found" error. Otherwise:

```
{ opportunity: OpportunitySummary + { programs[], status_history[], phone|null }, as_of, data_version }
programs[]:       program, status, opens_on, closes_on, checked_on, confidence, source, evidence, apply_url, source_url   (best first)
status_history[]: { date, status }, newest first, at most 6
phone:            main facility number only, and only if it looks like a plain phone number
```

### `mcp_list_upcoming_openings(p_state, p_from=today, p_to=today+60, p_categories, p_limit=10, p_offset=0)`

Returns `{results[], total, next_offset, as_of, data_version}`: one OpportunitySummary per facility whose effective status for some program is `opening_soon` with `opens_on` inside the range, using that program, sorted by `opens_on`. `p_to` before `p_from`, or a span over 180 days, is `22023`.

### `mcp_directory_stats(p_state)`

Returns `{scope ('US' or state), facilities, by_category{}, by_status{5 keys}, checked_last_30_days_pct, data_as_of, status_method, data_version}`. `by_status` is the effective status of each facility's best program.

## For the freshness pipeline

Replace `directory.program_status_v` and `directory.status_history_v` with `CREATE OR REPLACE VIEW` over `crawl.*` and `hospital_positions`, keeping these exact columns and types:

```
program_status_v(opportunity_id uuid, page_kind program_kind, raw_status application_status, opens_on date,
                 closes_on date, apply_url text, evidence text, confidence status_confidence,
                 source status_source, checked_at timestamptz, closed_reason text, source_url text)
status_history_v(opportunity_id uuid, changed_on date, status application_status)
```

Then call `directory.refresh_entries()` (grant EXECUTE to `crawler_writer`). Nothing else changes. The MV picks the best program per facility by source (partner, manual, website), then effective status, then freshest; `programs` keeps all of them.

## Performance (live DB, 9,516 rows, zero crawl data, average of 15 calls inside the database)

| Call | ms |
|---|---|
| search by state (TX, 960 rows), limit 25 | 21 |
| search by ZIP, 25 mi / 100 mi | 14 / 14 |
| search by city + state | 10 |
| search by facility name ("mayo clinic") | 9 |
| search single common word nationwide ("hospital", 5,155 matches) | 72 |
| get_opportunity | 3 |
| list_upcoming_openings | 3 |
| directory_stats (US / one state) | 17 / 5 |

Notes: `effective_status()` is plpgsql (about 13 us per call), so cost grows with the number of facilities that have a program, up to roughly 120 ms for a nationwide scan when every facility has crawl data. The MCP layer's 10-minute cache absorbs stats; state and ZIP searches stay near 20 ms. If that matters later, inline the status rules as a SQL function in the taxonomy module.

## Data sources

ZIP and place centroids come from the US Census Bureau 2023 Gazetteer files (public domain); the ZIP state comes from TIGERweb state polygons. `scripts/directory/gen-geo-data.mjs` regenerates the two data blocks embedded in the migration from `.data-src/geo` (gitignored). ZCTAs are not exactly postal ZIPs: PO-box-only ZIPs are missing and return a clear "ZIP ... was not found" error.

## Operations

- Suppress a facility: `insert into directory.suppressions(opportunity_id, reason) values ('<uuid>', 'reason');` (effective immediately; the next refresh drops it from the view). Lift by deleting the row.
- Manual refresh: `select directory.refresh_entries();` as `service_role`.
- The test file replaces the interface views and refreshes the view inside a transaction that is rolled back; it briefly locks `directory.entries_mv`, so do not run it during heavy traffic.
