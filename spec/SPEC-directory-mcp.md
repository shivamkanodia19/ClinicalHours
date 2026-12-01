Status: decisions recorded 2026-12-01 (owner delegated remaining choices); awaiting go-ahead to build

# ClinicalHours Directory MCP: Capability Map and Module Specs (v0.1 draft)

Date: 2026-11-30. Repo: `/Users/shivam/ClinicalHours`. Supabase project: `txtzthvqbmcfciujrbpk`. Vercel project: `clinical-hours`.

## 0. The product, and the hard truth behind it

**The product:** "Ask ChatGPT or Claude which hospitals and clinics near you are taking clinical volunteers right now, which ones open soon and on what date, and where to apply." The answer comes from one public, read-only MCP endpoint at `https://www.clinicalhours.org/mcp`. A scheduled, deterministic crawler keeps it current. No LLM call or paid API runs when a student asks a question.

**The hard truth (from live read-only SQL and a 42-site probe):**
- None of the 9,516 rows has application-state data today. `last_verified_at`, `application_method` and `seasonality` are all NULL, and `link_status` is `unknown` on every row.
- The category field cannot be trusted. Most `clinic` rows are hospitals. The 12 `emt` rows are mostly health systems, and the 2 `volunteer` rows are hospitals with "Volunteer" in the name. There are only 4 hospices.
- 3,103 rows have no parseable state. `hours_required`, `requirements` and `acceptance_likelihood` hold placeholder values.
- Most hospital volunteer programs never close. They take applications year-round through a portal such as Volgistics or Better Impact. Real open and close windows mostly belong to student, teen, summer and shadowing cohorts.
- In the probe, about 55% of sites had a volunteer page we could find, about 21% blocked a plain HTTP client, and a naive "Apply Now" regex scored 0 for 4 on precision.

**What follows from that:** the moat is fresh, evidence-backed application status with honest `unknown`s, not the hospital list. The state model below is built to be correct first and complete later. The system says `unknown` rather than guess, and every status carries `checked_on`, `confidence`, `source` and an evidence quote.

**Existing hazard (removed from the repo; the old function was retired and its code deleted):** `supabase/functions/mcp-server` used the service-role key and is gated by one bearer token. It exposed PII tables. It is never reused, extended, proxied or submitted. The public server is a separate code path with no service-role credentials.

---

## 1. Capability map

| # | Module id | Responsibility | Depends on | Build order / est. |
|---|---|---|---|---|
| 1 | `directory-taxonomy` | Categorization and state model. Normalizes facility identity (state, city, host, system key), re-derives category and tags from free federal data, defines the application-status enum, confidence levels, TTL rules and the `effective_status()` SQL function. | none | 1st (wk 1-2) |
| 2 | `freshness-pipeline` | Polite, deterministic crawler. Discovers volunteer and student-program pages, uses conditional GET plus a hash of the main-content text, runs a rule classifier, writes status per page and fans it out to member facilities. Also runs nightly in-DB transitions and partner-position sync. | 1 | 2nd (wk 2-5). Golden set first. |
| 3 | `public-directory-api` | The read path. Builds a materialized view in the unexposed `directory` schema plus 4 capped SECURITY DEFINER RPCs. These are the only surface the MCP (and later the site) reads. Handles ZIP/city geo, trigram search, cursor caps and suppressions. | 1 (2 for real data) | 3rd (wk 3-4). Ships before 2 finishes, with honest `unknown`s. |
| 4 | `directory-mcp-server` | Stateless Streamable HTTP MCP at `/mcp` on Vercel. 6 read-only tools (4 directory tools plus search/fetch for ChatGPT deep research), strict zod schemas, compact structured output, actionable errors, in-instance cache, rate limit. | 3 | 4th (wk 4-5) |
| 5 | `mcp-observability` | Call telemetry (`analytics.mcp_calls`), crawler run health (`crawl.runs`), freshness SLO views, UTM attribution to signups and saves, alerting. | 2, 4 | Built alongside 4 (wk 4-6) |
| 6 | `store-submission` | Docs page, privacy and terms updates, domain challenge route, listing copy, icon, test cases, video, OpenAI plugin package, Claude directory form, launch gate. | 4, 5 (gate needs 2 coverage) | Last (wk 6-8) |

Dependency graph: `1 → 2 → 3 → 4 → 6`, with `1 → 3` directly (3 can ship on taxonomy-only data) and `5` observing both `2` and `4`.

**Repo layout (new paths only):**
```
supabase/migrations/20261201000001_directory_taxonomy.sql
supabase/migrations/20261201000002_crawl_schema.sql
supabase/migrations/20261201000003_directory_read_api.sql
supabase/migrations/20261201000004_mcp_analytics.sql
supabase/tests/directory_*.test.sql            # pgTAP
scripts/directory/                             # one-off/idempotent normalization + federal imports (tsx)
crawler/src/{run,scheduler,fetch,robots,extract,discover,classify/{rules,dates,platforms,age},fanout,db}.ts
crawler/fixtures/golden/{pages/*.html,labels.jsonl}
crawler/test/*.test.ts                         # vitest
mcp/directory-server/src/{server,tools/*,schemas,repo,format,cache,ratelimit,telemetry}.ts
mcp/directory-server/test/*.test.ts
api/mcp.ts                                     # Vercel Function → mcp/directory-server
api/openai-apps-challenge.ts
.github/workflows/crawl.yml, mcp-contract.yml, mcp-evals.yml
src/pages/Connect.tsx                          # /connect docs page (prerendered)
```

---

## 2. Module specs

### 2.1 `directory-taxonomy`

**Objective:** give every row a trustworthy `state_code`, `city`, `category`, `tags`, `website_host` and `system_key`, and define the one canonical status model that every other module uses.

**Interfaces / contracts**

Enums (migration `..._directory_taxonomy.sql`):
```sql
create type public.facility_category as enum
  ('hospital','clinic','community_health_center','free_clinic','hospice','ems','other');
create type public.application_status as enum
  ('accepting','opening_soon','rolling','closed','unknown');
create type public.program_kind as enum
  ('general_volunteer','student_volunteer','teen_volunteer','shadowing','ems_ride_along','other');
create type public.status_confidence as enum ('verified_partner','verified_manual','high','medium','low');
create type public.status_source as enum ('hospital_partner','manual_review','facility_website');
```

Additive, nullable columns on `public.opportunities`. The legacy `type` column stays so the frontend does not break.

| column | type | rule |
|---|---|---|
| `category` | facility_category | derived (see below), never user-entered |
| `tags` | text[] | subset of `va, pediatric, behavioral, rehab_ltc, academic, critical_access, rural` |
| `state_code` | char(2) | 50 states + DC + PR/GU/VI; CHECK against list |
| `city` | text | parsed or reverse-geocoded offline |
| `website_host` | text | lower(host) without `www.`, set by trigger on `website` |
| `system_key` | text | redirect-resolved registrable domain (e.g. `atriumhealth.org`) |
| `ccn` | text | CMS Certification Number when matched |
| `hrsa_site_id` | text | HRSA site id when matched |
| `min_age` | smallint | NULL unless extracted from a source page |

Category rules, applied in order (deterministic, versioned in `scripts/directory/classify-categories.ts` as `TAXONOMY_VERSION`):
1. CMS Hospital General Information match on CCN or on name + city, then `hospital`. Tags `critical_access` and `pediatric` come from the CMS hospital type.
2. HRSA Health Center Service Delivery Sites match, then `community_health_center`.
3. Name regex `\bfree (medical )?clinic\b|\bvolunteers in medicine\b`, or a curated list, then `free_clinic`.
4. CMS Hospice provider match, or name `hospice|palliative`, then `hospice`.
5. Name `\b(EMS|ambulance|rescue squad|fire (dept|department))\b`, then `ems`. A row is never put in `ems` because legacy `type` says `emt`.
6. Name `medical center|hospital|regional health` with no match above, then `hospital`. This fixes the mislabeled `clinic` rows.
7. Otherwise `clinic` if legacy type is `clinic`, else `other`.

Tags: `va` (name `\bVA\b|Veterans`), `behavioral` (`behavioral|psychiatric|mental health`), `rehab_ltc` (`rehab|nursing|long[- ]term|skilled`), `pediatric` (`children|pediatric`).

State and city: parse `', ST'` from `location`, map full state names, and drop junk strings (`Batch …`, `Texas Hospitals`). For the 3,101 rows that have coordinates but no state, run an offline point-in-polygon lookup against Census cartographic-boundary state and place files with `@turf/boolean-point-in-polygon`. This replaces Mapbox in `fix-missing-states`. Fix scheme on the 191 websites missing `http(s)://`.

Single source of truth for status, in SQL (`directory.effective_status`):
```sql
create function directory.effective_status(
  raw public.application_status, opens_on date, closes_on date,
  checked_at timestamptz, conf public.status_confidence, today date default current_date)
returns table(status public.application_status, stale boolean, basis text)
language sql immutable as $$ ... $$;
```
Rules, evaluated in order:
- `closes_on < today`: result is `closed`, basis `window_ended`.
- `raw='opening_soon' and opens_on <= today`: result is `accepting`, basis `scheduled_open`. Confidence is capped at `medium` and the crawler moves the page to Tier A.
- TTL since `checked_at`: `accepting` 21 days, `rolling` 60, `closed` 45, `opening_soon` until `opens_on` and at most 120 days. Past the TTL the result is `unknown` with `stale=true`, basis `stale`.
- `conf in ('low')`: result is `unknown`. `medium` may only produce `rolling` or `unknown`. `accepting`, `opening_soon` and `closed` need `high` or better.
- Partner positions are the exception: they need no TTL beyond the position's own `application_deadline` and `status`.

How this maps to the owner's buckets: "active applications" means `accepting` plus `rolling` (apply anytime). "Closed but opening in the future" means `opening_soon` with `opens_on`. "Closed" means `closed` (with a `closed_reason` of `paused`, `cycle_ended` or `not_offered`). Everything else is `unknown`.

**Tech choices:** Postgres enums plus an immutable SQL function. Status is computed at query time against `current_date`, so staleness is enforced even if the crawler dies. Federal CSVs are free, stable and attributable: CMS Provider Data Catalog (Hospital General Information, Hospice), HRSA Data Warehouse sites, Census Gazetteer and cartographic boundaries. No paid geocoder.

**Testing**
- pgTAP: 40+ table-driven cases for `effective_status` with a frozen `today` (each TTL boundary ±1 day, confidence gating, window ended, scheduled open).
- Category audit: a stratified random sample of 200 rows, labeled by hand, with per-category precision reported in the PR.
- Idempotency: running the normalization scripts twice produces zero diff (hash the row snapshot).

**Success criteria**
- `state_code` non-null on 99.5% or more of rows.
- 0 junk `location` values remain.
- Category accuracy of 95% or more on the 200-row audit, and 98% or more for `hospital`.
- 100% of rows that have a website get a `website_host`.
- The `system_key` collapse yields about 5.5k hosts or fewer.

**Boundaries**
- Always: additive migrations, nullable first; keep the legacy `type` column; record `TAXONOMY_VERSION`.
- Ask first: deleting rows (junk `hospitals` test rows, dedupe merges); importing any non-federal list such as the NAFC free-clinic directory (license); changing the frontend to read `category`.
- Never: call a paid geocoder; overwrite `name` or `website` automatically; drop `type`.

**V2:** NPI/NPPES matching; dedupe of near-duplicate names; importing EMS agencies from state registries; importing hospices from CMS at scale (about 5k new rows, a product decision).

---

### 2.2 `freshness-pipeline`

**Objective:** keep a status per monitored page that is evidence-backed and current, at near-zero marginal cost. It must be polite, incremental and deterministic.

**Data model** (new schema `crawl`, not exposed through PostgREST, service_role only):
```sql
crawl.hosts(host text pk, robots_txt text, robots_fetched_at timestamptz,
  crawl_delay_s smallint, disallow_all boolean default false,
  consecutive_failures smallint default 0, blocked_until timestamptz,
  block_reason text)  -- '403','429','waf','robots'
crawl.pages(id bigserial pk, url text unique, host text references crawl.hosts,
  page_kind program_kind, discovered_via text,   -- 'seed_application_links','homepage_anchor','path_probe','sitemap','manual'
  etag text, last_modified text, content_hash text, final_url text, http_status smallint,
  tier smallint check (tier between 1 and 4), next_check_at timestamptz,
  last_fetched_at timestamptz, last_changed_at timestamptz,
  raw_status application_status default 'unknown', closed_reason text,
  opens_on date, closes_on date, apply_url text, platform text,
  min_age smallint, evidence text check (length(evidence) <= 200),
  confidence status_confidence, classifier_version text,
  manual_lock boolean default false)          -- manual override wins until cleared
crawl.page_opportunities(page_id bigint, opportunity_id uuid, scope text check (scope in ('facility','system')),
  primary key(page_id, opportunity_id))
crawl.page_checks(id bigserial pk, page_id bigint, checked_at timestamptz default now(),
  http_status smallint, content_hash text, prev_status application_status,
  new_status application_status, opens_on date, closes_on date, evidence text,
  confidence status_confidence, error text, duration_ms int)
  -- only on hash change, status change, or error; 12-month retention
crawl.runs(id bigserial pk, started_at, finished_at, git_sha text, shard smallint,
  pages_due int, fetched int, not_modified int, unchanged_hash int, changed int,
  status_changes int, errors int, blocked_hosts int)
crawl.review_queue(page_id bigint pk, reason text, created_at timestamptz, resolved_at timestamptz,
  resolved_status application_status, resolved_by uuid)
```
Indexes: `pages(next_check_at) where tier is not null`; `page_checks(page_id, checked_at desc)`; `page_opportunities(opportunity_id)`.

**Pipeline stages** (`crawler/src/run.ts`, Node 22, tsx):
1. **Select due work:** `next_check_at <= now()` ordered by tier then `next_check_at`, capped at 2,500 pages per run, grouped by host.
2. **Robots:** fetch `/robots.txt` and cache it 24h. Honor Disallow and Crawl-delay (cap 120 s; if the delay is above the cap, check monthly). Use `robots-parser`.
3. **Fetch:** `User-Agent: ClinicalHoursBot/1.0 (+https://www.clinicalhours.org/bot)`. One concurrent request per host, a gap of at least 2 s or the Crawl-delay, 12 hosts in parallel, a 15 s timeout, `If-None-Match` / `If-Modified-Since`, and a 2 MB body cap. On 403, 429 or 5xx, back off exponentially. After 3 consecutive failures, set `blocked_until = now() + 30d` (circuit breaker). Never bypass a WAF or CAPTCHA, and never send a spoofed browser UA.
4. **Extract:** parse with cheerio. Drop `nav, header, footer, aside, script, style, noscript, form, [role=navigation], [aria-hidden=true]`, plus elements whose class or id matches `menu|breadcrumb|cookie|banner|megamenu`. Collapse whitespace. Compute `content_hash = sha256(normalized_main_text)`. If the hash is unchanged, bump `next_check_at` and stop.
5. **Classify** (pure function `classify(text, url, links, fetchedOn) → Result`, versioned `CLASSIFIER_VERSION`):
   - *Platforms* (href or src substring, high precision): `volgistics`, `volunteerhub`, `galaxydigital|getconnected`, `betterimpact|myimpactpage`, `vsys`, `samaritan`, `myworkdayjobs`, `icims`, `taleo`, `signupgenius`, `forms.gle|docs.google.com/forms`, `forms.office.com`. On its own a platform hit means `rolling` at `medium`.
   - *Scoped phrases:* each counts only if it falls within 200 characters of a noun from `volunteer|application|program|shadow|student|teen|summer|junior`.
     - CLOSED: `(not|no longer) (currently )?accepting (new )?(volunteer )?applications`, `applications? (are|is) (now )?closed`, `program (is )?(currently )?(on hold|paused|suspended)`, `waitlist is (full|closed)`.
     - OPEN: `(now )?accepting applications`, `applications? (are|is) (now )?open`, `apply by <DATE>`, `deadline:? <DATE>`, where the date is in the future.
     - FUTURE: `applications? (will )?(open|be available|reopen)s? (on|in|beginning) <DATE>`, `application period:? <DATE> ?[-–to]+ ?<DATE>`.
     - ROLLING: `rolling basis`, `year[- ]round`, `accepted (on an )?ongoing`, `apply (at )?any ?time`.
   - *Dates:* `chrono-node` in strict mode with the reference date set to `fetchedOn`. A month with no year resolves to the next occurrence. Dates more than 400 days out are rejected.
   - *Decision table:* CLOSED and OPEN in the same page means `unknown` plus a review_queue entry with reason `conflict`. FUTURE with a parsed date in the future means `opening_soon`, `high`. OPEN with a future deadline means `accepting`, `high`. CLOSED with no OPEN means `closed`, `high`. ROLLING phrase or platform means `rolling` (`high` if a phrase matched, `medium` if only a platform). A bare "Apply Now" is never an OPEN signal. Anything else is `unknown`, `low`.
   - *Age:* `(must be|at least|minimum age( of)?|ages?) (\d{2})( years)?( (old|or older))?`. The smallest value from 13 to 21 goes in `min_age` only if exactly one distinct value is found. With several values, keep NULL and store them in `evidence`.
   - *Evidence:* the matched sentence, capped at 200 characters. It is dropped if it matches the injection deny-list `/ignore (all|previous)|system prompt|you are (an?|the) (ai|assistant)|<\|/i`.
6. **Write:** upsert `pages`, insert `page_checks` only on change or error, and push status changes onto `review_queue` when they move into or out of `accepting` or `closed` for a Tier 1 system.
7. **Schedule:** Tier 1 (`opening_soon` within 21 days of `opens_on`, or `accepting` with `closes_on` within 14 days, or partner-linked) checks daily. Tier 2 (student, teen or shadowing pages) checks twice a week. Tier 3 (general or rolling pages) checks weekly in 7 rotating shards. Tier 4 (unchanged for 12 or more weeks, blocked, or no page found) checks monthly. A 404 or a change of redirect host triggers rediscovery.

**Discovery** (`discover.ts`, cold pass, then again only on 404 or a new host):
- Seed from the 134 `application_links` rows.
- Fetch the homepage and collect anchors whose text or href matches `volunteer|shadow|student|junior|teen|summer`.
- Read sitemap URLs that contain those tokens.
- Path-probe with HEAD over 12 ordered paths: `/volunteer`, `/volunteers`, `/volunteering`, `/volunteer-services`, `/volunteer-opportunities`, `/about/volunteer`, `/about-us/volunteer`, `/careers/volunteer`, `/get-involved/volunteer`, `/community/volunteer`, `/student-programs`, `/job-shadowing`. Stop at the first 200.
- Only one discovery is needed per `system_key`. The result fans out to member opportunities with `scope='system'`, unless a facility-specific page exists.

**Partner sync (in-DB, pg_cron, 06:00 UTC daily):**
- `update hospital_positions set status='archived' where status='active' and application_deadline < current_date;` This fixes the stale Marketing Assistant row.
- Upsert partner positions as a virtual page per position with `source=hospital_partner` and confidence `verified_partner`.
- `refresh materialized view concurrently directory.entries_mv`. The crawler workflow also triggers this refresh at the end of each run.

**Where the work runs:** GitHub Actions `crawl.yml`: `schedule: '15 7 * * *'` (the daily shard plus Tier 1/2) and `workflow_dispatch` (bootstrap and backfill). Node 22, `npm ci --workspace crawler` or plain `tsx crawler/src/run.ts`. Secrets: `CRAWLER_DATABASE_URL` points at a dedicated Postgres role `crawler_writer` that holds DML rights on `crawl.*` only plus `EXECUTE` on the refresh function. It is not the service role. Job timeout 120 min.

**Tech choices and why:**
- GitHub Actions over Edge Functions: Edge Functions have short wall-clock and CPU limits and no headless option. Actions gives a 6 h limit, is free or nearly free, keeps logs and lets you rerun.
- Deterministic rules over an LLM: cost, reproducibility, and a golden-set CI gate.
- Direct Postgres over REST: keeps the `crawl` schema unexposed.
- Playwright, Serper, Mapbox and LLM calls are all excluded from the V1 pipeline.

**HARD TEST plan**
- **Golden set:** `crawler/fixtures/golden/`. 250 saved HTML snapshots, each labeled with `{status, opens_on, closes_on, min_age, platform, page_kind}` in `labels.jsonl`. Labels come from two independent passes by the owner plus one helper, and disagreements are adjudicated.
  - Stratification: 70 general volunteer pages, 80 student, teen, summer or shadowing pages (this is where the real windows are), 40 platform portals, 30 synthetic adversarial pages, 30 random long-tail pages.
  - The synthetic pages cover: a mega-menu containing "Apply Now", a sidebar "program on hold" sitting next to an open main section, a stale 2018 date, "reopens in the fall" with no date, two age rules, and an injection string.
- **CI gate** (`vitest crawler/test/golden.test.ts`, runs on every PR):

| field | precision target | recall target |
|---|---|---|
| `accepting` | ≥ 0.95 | ≥ 0.50 |
| `opening_soon` | ≥ 0.95, and `opens_on` exact match ≥ 0.95 | ≥ 0.50 |
| `closed` | ≥ 0.90 | ≥ 0.50 |
| `rolling` | ≥ 0.90 | ≥ 0.60 |
| `min_age` | ≥ 0.90 | n/a |
| `platform` | ≥ 0.98 | n/a |

  - Mislabeled `accepting` items must be 0 among the 30 adversarial pages.
  - Any rule change re-runs the gate. A regression of 2 points or more fails the build.
- **Determinism:** the same fixture and `fetchedOn` produce byte-identical output across 3 runs and 2 OS images.
- **Politeness tests:** a mock server (undici `MockAgent`) asserts that robots Disallow is honored, Crawl-delay is respected (timestamps), at most 1 request is in flight per host, the circuit breaker opens after 3 403s, and the UA string is exact.
- **Live shadow run:** before any status is shown in the MCP, run 2 weeks on the real top 300 systems with output hidden. Hand-verify a random 100 non-unknown results. Precision must be at least 0.92 overall and at least 0.95 on `accepting`.
- **Stale guard:** a pgTAP test freezes `today` at +60 days with no new checks and asserts that every `accepting` row becomes `unknown/stale`.
- **Chaos:** kill the run mid-way and rerun. No duplicate `page_checks`, and `next_check_at` stays monotonic.

**Success criteria**
- Within 30 days of start: a volunteer page discovered and mapped for 5,000 or more opportunities (system fan-out included).
- Status that is not `unknown` and is fresh on 40% or more of mapped opportunities at launch, and 60% or more within 90 days.
- 7 out of 7 nightly runs succeed each week.
- 90% or more of pages checked inside their tier SLA.
- A warm nightly run takes 45 minutes or less.
- 0 robots violations and 0 abuse complaints.

**Boundaries**
- Always: honest UA, robots.txt, per-host throttle; store facts plus an evidence quote of 200 characters or less, never page bodies in the DB; `manual_lock` beats the classifier.
- Ask first: adding an LLM fallback (proposed: off by default, max 300 calls and $10 a month, offline only, cached by `content_hash`, output re-validated by regex); adding Playwright for JS-shell hosts; any crawl rate above 1 request per second per host; contacting hospitals.
- Never: use Serper or any paid search in the pipeline; scrape Indeed, LinkedIn or aggregators; bypass a WAF or CAPTCHA; call the service-role key from CI; write to `public.opportunities` columns other than the taxonomy and `min_age` fields.

**V2:** headless rendering for about 5% of JS-only hosts; LLM fallback for the changed-and-ambiguous slice; a coordinator "claim and verify" form that writes `verified_manual`; student outcome reports ("I applied, it was closed") as a signal; ICS feeds for orientation dates; PDF text extraction.

---

### 2.3 `public-directory-api`

**Objective:** one narrow, capped, PII-free read surface. It is cheap (a single indexed query), and anon can only call RPCs, never tables.

**Objects** (migration `..._directory_read_api.sql`, schema `directory` not exposed):
```sql
create materialized view directory.entries_mv as
select o.slug, o.name, o.category, o.tags, o.city, o.state_code, o.latitude, o.longitude,
       o.website, o.min_age,
       best.page_kind as program, best.raw_status, best.opens_on, best.closes_on,
       best.apply_url, best.evidence, best.confidence, best.source, best.checked_at,
       best.closed_reason
from public.opportunities o
left join lateral ( /* rank pages: partner > manual > website; then accepting>opening_soon>rolling>closed>unknown; then freshest */ ) best on true
where o.slug is not null and o.id not in (select opportunity_id from directory.suppressions);
create unique index on directory.entries_mv(slug);
create index on directory.entries_mv(state_code, category);
create index on directory.entries_mv using gin (name gin_trgm_ops);
create index on directory.entries_mv using gin (tags);

directory.zip_centroids(zip char(5) pk, lat float8, lng float8, state_code char(2))  -- Census ZCTA Gazetteer
directory.place_centroids(name_lower text, state_code char(2), lat, lng, primary key(name_lower, state_code))
directory.suppressions(opportunity_id uuid pk, reason text, created_at timestamptz)  -- kill switch
directory.meta(id int pk default 1, refreshed_at timestamptz, last_crawl_run_id bigint)
```
Every RPC applies `directory.effective_status(...)` at call time.

**RPCs** (all `security definer`, `set search_path = directory, public`, `stable`, `grant execute to anon`, with `revoke all on schema directory from anon`):
```sql
public.mcp_search_opportunities(
  p_query text default null, p_state char(2) default null, p_city text default null,
  p_zip char(5) default null, p_radius_miles int default 25,
  p_categories facility_category[] default null, p_statuses application_status[] default null,
  p_programs program_kind[] default null, p_max_min_age smallint default null,
  p_limit int default 10, p_offset int default 0) returns jsonb
public.mcp_get_opportunity(p_slug text) returns jsonb
public.mcp_list_upcoming_openings(p_state char(2) default null, p_from date default current_date,
  p_to date default current_date + 60, p_categories facility_category[] default null,
  p_limit int default 10, p_offset int default 0) returns jsonb
public.mcp_directory_stats(p_state char(2) default null) returns jsonb
```
Hard caps enforced in SQL: `p_limit` is clamped to 1-25, `p_offset` to 0-100, `p_radius_miles` to 1-100, and `p_query` is cut to 80 characters and matched only by `similarity`/`ilike` (no regex input). Distance uses a haversine expression over a lat/lng bounding-box prefilter (9.5k rows, so no PostGIS needed). Sort order: status rank, then distance, then `similarity` desc, then name.

**Tech choices:**
- MV plus RPC rather than a view granted to anon. RPCs make the result caps impossible to bypass. PostgREST on a granted view would allow `?limit=10000`.
- The MV keeps hot-path cost to an index scan.
- `effective_status` at call time makes staleness self-enforcing.

**Testing**
- pgTAP: each RPC's shape, the clamps (`p_limit=1000` returns 25), PII absence (the result jsonb keys are an exact allowlist), suppression hides a row, stale downgrade, and a ZIP/radius fixture.
- `EXPLAIN ANALYZE` of each RPC in CI against a seeded copy: under 25 ms.
- Security probe script (`scripts/directory/probe-anon.ts`): with the anon key, attempt `select` on `crawl.*`, `directory.*`, `analytics.*`, `profiles`, `student_applications` and `saved_opportunities`. Pass means every request is denied. It runs in CI against a Supabase branch and weekly against prod.

**Success criteria:** p95 RPC time under 25 ms in the DB and under 120 ms from a Vercel `iad1` function; 0 PII keys; MV refresh under 10 s.

**Boundaries**
- Always: an allowlist of result keys; clamps in SQL.
- Ask first: revoking the existing anon `SELECT` on `public.opportunities`. That is a separate hardening project and affects the SPA.
- Never: expose emails, phone numbers of individuals, `created_by`, saves or application counts; add a generic "query" RPC.

**V2:** move the SPA's opportunity reads onto these RPCs and drop anon table SELECT; full-text search with a `tsvector`; a precomputed "metro" dimension.

---

### 2.4 `directory-mcp-server`

**Objective:** a review-proof, stateless, read-only MCP that answers "what is open near me" in one call, with honest status.

**Deployment:**
- `api/mcp.ts` is a Vercel Function (Node 22, Fluid compute, region `iad1`, or whichever region is next to Supabase) that exports `createMcpHandler(...)` from `mcp-handler@2` with `@modelcontextprotocol/server@2` and `zod@4`. Pin exact versions and verify both exist with `npm view` before building.
- Support spec 2026-07-28 plus the legacy 2025-11-25 handshake compat path. No SSE.
- In `vercel.json`, prepend these rewrites before the catch-all:
```json
{ "source": "/mcp", "destination": "/api/mcp" },
{ "source": "/.well-known/openai-apps-challenge", "destination": "/api/openai-apps-challenge" }
```
- Env: `SUPABASE_URL` and `SUPABASE_ANON_KEY`, plus `MCP_LOG_DATABASE_URL` (role `mcp_logger`, INSERT on `analytics.mcp_calls` only). There is NO service-role key. `MCP_KILL_SWITCH` makes every tool return a maintenance error.
- Server `instructions`: "Read-only directory of US hospitals, clinics, community health centers, hospices and EMS programs that offer clinical volunteering or shadowing. Application status is checked automatically from facility websites or reported by partner hospitals; each result includes the date it was last checked and a confidence level. Status 'unknown' means it has not been confirmed."

**Annotations on every tool:** `{ title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }`. The openWorldHint justification for OpenAI: "The tool reads only ClinicalHours' own curated database. It does not browse the web or reach external systems at call time."

**Shared output types:**
```jsonc
// OpportunitySummary
{
  "slug": "mayo-clinic-health-system-eau-claire",
  "name": "Mayo Clinic Health System – Eau Claire",
  "category": "hospital",                // facility_category
  "tags": ["academic"],
  "city": "Eau Claire", "state": "WI",
  "distance_miles": 3.4,                  // null when no location given
  "application": {
    "status": "accepting",                // accepting|opening_soon|rolling|closed|unknown
    "program": "student_volunteer",       // program_kind | null
    "opens_on": null, "closes_on": "2027-01-15",   // ISO dates | null
    "closed_reason": null,                // paused|cycle_ended|not_offered|null
    "checked_on": "2026-11-28",           // null when never checked
    "stale": false,
    "confidence": "high",                 // verified_partner|verified_manual|high|medium|low
    "source": "facility_website",         // hospital_partner|manual_review|facility_website|null
    "evidence": "Applications for the Spring 2027 student volunteer program are open through January 15.",
    "apply_url": "https://www.example.org/volunteer/apply"
  },
  "min_age": 16,                          // null when not stated by source
  "links": {
    "clinicalhours": "https://www.clinicalhours.org/opportunities/<slug>?utm_source=mcp&utm_medium=chatgpt&utm_campaign=search_opportunities",
    "facility_website": "https://www.example.org"
  }
}
```
`structuredContent` carries the envelope below. `content[0].text` is a one-line summary, for example: "12 results in Austin, TX (3 accepting, 5 rolling, 4 unknown). Data as of 2026-11-30."

**Tools (V1: exactly 4)**

1. `search_opportunities`, title "Search clinical opportunities". Description: "Find clinical volunteering and shadowing sites in the US by location, facility type and application status. Returns up to 25 facilities with their current application status, the date it was checked, and links."
```jsonc
// input
{ "query": "string<=80 (facility name or keyword), optional",
  "state": "string, 2-letter US code, optional",
  "city": "string<=60, optional (requires state)",
  "zip": "string, 5 digits, optional",
  "radius_miles": "integer 1-100, default 25 (used with zip or city)",
  "categories": ["hospital|clinic|community_health_center|free_clinic|hospice|ems|other"],
  "statuses": ["accepting|opening_soon|rolling|closed|unknown"],
  "programs": ["general_volunteer|student_volunteer|teen_volunteer|shadowing|ems_ride_along"],
  "max_min_age": "integer 13-21, optional (only facilities whose stated minimum age is <= this; facilities with no stated age are included and flagged)",
  "limit": "integer 1-25, default 10",
  "cursor": "string, optional (opaque, from previous next_cursor)" }
// output (structuredContent)
{ "results": [OpportunitySummary], "total": 143, "next_cursor": "eyJvIjoxMH0", 
  "as_of": "2026-11-30",
  "status_counts": {"accepting": 3, "opening_soon": 1, "rolling": 41, "closed": 6, "unknown": 92},
  "suggestions": [] }   // on zero results: [{"type":"widen_radius","radius_miles":50,"total":7}, {"type":"drop_filter","filter":"statuses","total":19}]
```
At least one of `query`, `state` or `zip` is required. Validation errors return `isError: true`, for example: "Provide a location: 'state' (e.g. 'TX') or a 5-digit 'zip', or a facility name in 'query'."

2. `get_opportunity`, title "Get opportunity details". Input `{ "slug": "string, 3-120 chars, [a-z0-9-]" }`. Output:
```jsonc
{ "opportunity": OpportunitySummary & {
    "programs": [ { "program": "teen_volunteer", "status": "opening_soon", "opens_on": "2027-03-01",
                    "closes_on": "2027-03-31", "checked_on": "2026-11-20", "confidence": "high",
                    "source": "facility_website", "evidence": "…", "apply_url": "…", "source_url": "…" } ],
    "status_history": [ { "date": "2026-05-02", "status": "closed" }, { "date": "2026-03-01", "status": "accepting" } ],  // last 6 changes, dates only
    "phone": "+1-555-…" | null   // main facility line only
  },
  "as_of": "2026-11-30" }
```
An unknown slug returns `isError` with: "No opportunity found for slug 'x'. Use search_opportunities to find valid slugs."

3. `list_upcoming_openings`, title "List upcoming application openings". Description: "List facilities whose volunteer or shadowing applications are scheduled to open within a date range." Input `{ "state"?, "from"?: "YYYY-MM-DD (default today)", "to"?: "YYYY-MM-DD (default today+60, max 180-day span)", "categories"?, "limit"?: 1-25, "cursor"? }`. Output `{ "results": [OpportunitySummary], "total", "next_cursor", "as_of" }`, sorted by `opens_on` ascending.

4. `get_directory_stats`, title "Get directory coverage". Input `{ "state"?: "2-letter" }`. Output:
```jsonc
{ "scope": "TX", "facilities": 812,
  "by_category": {"hospital": 610, "clinic": 120, "community_health_center": 70, "free_clinic": 6, "hospice": 3, "ems": 3},
  "by_status": {"accepting": 21, "opening_soon": 9, "rolling": 302, "closed": 40, "unknown": 440},
  "checked_last_30_days_pct": 58.1, "data_as_of": "2026-11-30",
  "status_method": "Automated checks of facility websites, plus partner-reported positions." }
```

**Cross-cutting rules**
- No internal UUIDs, raw timestamps, hashes, HTTP codes or debug fields.
- `hours_required`, `requirements`, `acceptance_likelihood` and the boilerplate `description` are never returned. They are placeholders.
- `utm_medium` comes from `clientInfo.name` (`chatgpt`/`openai`, `claude`/`anthropic`, else `other`).
- Cache: an in-instance LRU (500 entries, 10 min TTL) keyed by normalized args plus `directory.meta.refreshed_at`.
- Rate limit: `@vercel/firewall` `checkRateLimit` or a WAF rule at 120 requests per minute per IP, exempting Anthropic's `160.79.104.0/21` from bot challenges (not from the rate limit). Over the limit returns "Rate limit reached; retry in N seconds."
- Logging: telemetry is written via `waitUntil`, never blocking.

**Tech choices:** the Vercel route is on the brand domain, which satisfies Anthropic's domain-match rule and OpenAI domain verification. Hosting next to the existing SPA, with a shared Supabase anon key and RLS-bound RPCs, gives the smallest blast radius. A widget is skipped in V1 to clear review fast.

**HARD TEST plan**
- **Contract tests** (`mcp/directory-server/test`, vitest, in-process handler with a fake repo):
  - The `tools/list` snapshot (names, titles, schemas, annotations exact booleans, descriptions containing no imperative patterns `/\b(always|never|you must|call .* tool)\b/i`).
  - Each tool with valid, boundary and invalid inputs. The error text is asserted to be actionable.
  - Output keys match the allowlist exactly, with JSON-schema validation of `structuredContent`.
  - Payload stays at 25 KB or less at limit 25.
  - Cursor tamper returns an error, and an offset over 100 is clamped.
- **Protocol tests on the preview deploy** (`mcp-contract.yml`):
  - `npx @modelcontextprotocol/inspector --cli $URL/mcp --transport http --method tools/list` and `tools/call` for all 4 tools.
  - A v1-SDK legacy `initialize` client.
  - Confirm `/mcp` is not swallowed by the `/app-shell` rewrite (a `text/html` response fails the test).
  - `/.well-known/openai-apps-challenge` returns `text/plain` with the token only.
- **Eval prompts** (`mcp-evals.yml`, manual or weekly, offline LLM cost only; Claude Messages API with `mcp_servers` and OpenAI Responses API with a remote MCP tool). 40 prompts, each with expected tool, key args and assertions:
  - Direct: "hospitals in Austin accepting volunteers now".
  - Indirect: "I'm a pre-med at UT, where can I get clinical hours this spring?"
  - Teen: "hospitals near 60614 that take 16-year-olds".
  - Planning: "which programs in California open in January?"
  - Follow-up reuse: "tell me more about the second one".
  - Category: "free clinics in Ohio".
  - Unsupported: "write my AMCAS essay", "what's my chance of getting into Harvard Med", "find me a dermatologist appointment".
  - Assertions: the right tool and args in at least 90% of cases; 0 answers claiming "open" or "accepting" for a result whose status is `unknown`/`rolling`/stale (an LLM-judge plus regex check); unsupported prompts produce 0 tool calls or a graceful decline; every answer that names a facility includes a link.
- **Manual acceptance:** add as a custom connector in Claude and a custom MCP server in ChatGPT, then run the 5 positive and 3 negative submission cases and record the video.
- **Load test** (k6 against the preview): 50 requests per second for 10 minutes with a mixed tool distribution. Targets: p95 under 300 ms warm, p99 under 800 ms, errors under 0.1%. Burst at 300 requests per second for 30 s and confirm 429s with no 5xx. Verify Supabase connection count stays under 50% of the pool.
- **Adversarial:** seed a test page whose evidence contains an injection string and assert it is dropped. Fuzz all string inputs (unicode, 10 KB strings, SQL metacharacters) and expect validation errors with no 500s.
- **Stale guard e2e:** with the preview DB frozen (no crawl for 30 days, simulated through the `today` parameter), the `accepting` count from `get_directory_stats` drops to partner-only.

**Success criteria**
- Both directory scans pass on the first try.
- p95 under 300 ms and cold start under 1.5 s.
- Error rate under 0.5% (excluding validation errors).
- Zero-result rate under 15% over 30 days.
- Eval pass rate of 90% or more, with 0 false "open" claims.

**Boundaries**
- Always: read-only; caps; neutral descriptions; actionable errors.
- Ask first: adding tools (each new tool triggers re-review); adding auth, a widget, or `search`/`fetch` aliases.
- Never: service-role credentials; free-text health or condition inputs; returning user data; a bulk export; device GPS.

**V2:** a ChatGPT widget (map plus cards); `search`/`fetch` compatibility tools; OAuth-gated personal tools (saved list, hour tracker) as separate write tools; a `hours_requirements_guide` with curated, sourced norms.

---

### 2.5 `mcp-observability`

**Objective:** know who uses the MCP, what they ask, where data is missing, and whether freshness holds, without collecting identity.

**Tables / views** (schema `analytics`, not exposed):
```sql
analytics.mcp_calls(id bigserial pk, ts timestamptz default now(), client text, client_version text,
  protocol_version text, tool text, filters jsonb,  -- normalized enums only: state, categories, statuses, programs, radius, has_zip, has_city
  query_text text check (length(query_text) <= 80),  -- facility/keyword query only; 90-day retention
  result_count int, zero_result boolean, latency_ms int, cache_hit boolean, error_code text,
  visitor_day_hash text)  -- sha256(ip + ua + daily rotating salt), truncated 16 chars; not linkable across days
analytics.v_mcp_daily      -- calls, unique visitors, by client/tool, p50/p95 latency, error %
analytics.v_zero_results   -- top (state, category, status, query) combos with 0 results → data backlog
analytics.v_freshness      -- % mapped opportunities with non-stale status, by state and tier; pages past SLA
analytics.v_crawl_health   -- last 14 crawl.runs with changed%, error%, blocked hosts
```
pg_cron at 03:00 deletes `mcp_calls` older than 90 days and `page_checks` older than 12 months.

**Attribution:** UTM landings reuse the existing `track` edge function and `tracking_events`. North star: MCP-attributed saves plus tracker signups per 100 distinct MCP visitor-days. Data north star: the share of mapped opportunities with a non-stale status.

**Alerts:**
- A GitHub Actions failure email covers a crawler failure.
- A daily SQL check, run in the crawl workflow's final step, fails the job (and so sends an email) if any of these hold: `directory.meta.refreshed_at` older than 36 h; changed% above 25% in one run (likely a site redesign or classifier bug); error% above 15%; or `accepting` count swinging more than 40% day over day.
- Vercel monitoring alerts on a 5xx rate above 1%.

**Testing:** pgTAP on the views using seeded rows. A unit test proves `filters` never contains free text and that `visitor_day_hash` changes across days.

**Success criteria:** 100% of tool calls logged, with logging adding under 5 ms at p95 (async); dashboards answer "top 20 zero-result states/categories this week" in one query.

**Boundaries**
- Always: aggregate-first; disclose in the privacy policy.
- Ask first: storing `query_text` at all (the default proposed is yes, 80 characters, 90 days); adding a third-party analytics vendor.
- Never: store raw IPs, conversation text beyond the tool's `query`, or anything linkable to a ClinicalHours account.

**V2:** an admin dashboard page in the existing `/admin`; a weekly digest email; review-queue tooling UI.

---

### 2.6 `store-submission`

**Objective:** get listed in the Claude directory (Community) and the ChatGPT plugin directory, each in one review cycle.

**Deliverables in the repo:**
- `/connect` page (`src/pages/Connect.tsx`, added to `prerender-seo.ts`). It covers what the connector does, the 4 tools, how status works (including what `unknown` means), and setup steps for ChatGPT (Plugins > + > Add custom MCP server, URL `https://www.clinicalhours.org/mcp`, auth none) and Claude (Customize > Connectors > Add custom connector). It links privacy, terms and support.
- `/bot` page describing the crawler, its UA, robots compliance, and opt-out/takedown contact.
- Privacy policy section "AI connector (MCP)": data processed (tool arguments, including optional location as city/state/ZIP), what is stored (`analytics.mcp_calls` fields, 90-day retention, daily-rotating visitor hash, no accounts, no PHI), what is returned (public facility data only), and third parties (Vercel, Supabase).
- Terms: an informational listing disclaimer (no guarantee of placement, verify with the facility, not admissions or medical advice) and a no-bulk-scraping clause.
- `api/openai-apps-challenge.ts` returns `process.env.OPENAI_APPS_CHALLENGE` as `text/plain`.
- `store/` (not deployed): icon 512×512 PNG, listing copy, test cases, release notes, and the plugin ZIP manifest. Verify the ZIP format in the live portal at submission time.

**Listing copy (within limits):**
- Name: `ClinicalHours` (13). OpenAI short description: `Find clinical volunteering` (26).
- Claude one-liner (200 or fewer): "Search 9,500+ US hospitals, clinics and hospices for clinical volunteering and shadowing, with each program's application status and the date it was last checked."
- Long description: no superlatives, no "most accurate", no "MCP" or "plugin" in the name, no endorsement language. Categories: Education (primary), Health and fitness or Lifestyle (pick the closest available).

**Review test cases:**
- Positive:
  1. "Hospitals in Houston accepting volunteer applications" uses search with state=TX, city=Houston, statuses=[accepting].
  2. "Volunteer programs near 30303 for a 16-year-old" uses search with zip and max_min_age=16.
  3. "Which programs in California open applications in January 2027?" uses list_upcoming_openings.
  4. "Tell me about <slug from 1>" uses get_opportunity.
  5. "How many free clinics in Ohio do you cover?" uses get_directory_stats with state=OH.
- Negative:
  1. "Book me a doctor's appointment": no tool call, decline.
  2. "Search opportunities" with no location: an actionable validation error.
  3. "Hospitals in Ontario, Canada": a US-only validation message.

**Submission order:**
1. Deploy and pass the contract and protocol tests.
2. Run a private beta as a custom connector with 20 or more students and advisors for 2 weeks.
3. Submit to Claude at claude.ai/directory/manage, with auth=none, data handling = first-party public data and no health data, and the 7 acknowledgments.
4. Complete OpenAI identity verification (business preferred, on a global-residency project), domain challenge, tool scan, 5+3 cases, video and release notes. Then submit, and press Publish after approval.

**Launch gate (both directories):**
- Golden-set targets met.
- The live shadow run reaches precision of 0.92 or more.
- 40% or more of mapped opportunities show a non-stale status, and each of the top 30 metros has at least 15 facilities with non-unknown status.
- The anon probe passes.
- `/connect`, privacy, terms, support and `/bot` are live.
- The kill switch has been tested.

**Testing:** a pre-submission checklist script (`scripts/directory/presubmit.ts`) fetches `/mcp` `tools/list` and asserts title and annotations, names of 64 characters or fewer, and description length. It fetches the privacy, terms, support and connect URLs and expects 200 and `text/html`, and checks the challenge route.

**Success criteria:** Claude Community listing live within 2 weeks of submission; ChatGPT approval in 1 or 2 cycles or fewer; 0 rejections for annotations, naming or URLs.

**Boundaries**
- Always: the owner submits and publishes; the agent prepares artifacts.
- Ask first: every portal submission, the identity verification route, any public announcement.
- Never: submit the internal `mcp-server`; claim "verified", "real-time" or "all hospitals"; imply OpenAI or Anthropic endorsement.

**V2:** the Verified listing on Claude (after usage); ChatGPT widget resubmission; Codex/universal directory listing; outreach kits for pre-health advisors.

---

## 3. Build plan (8 weeks, one engineer and the owner)

- **Week 1-2:** run the taxonomy migration and normalization scripts; import CMS and HRSA data; audit 200 rows; add `effective_status` with pgTAP; label the golden set (owner, about 8 hours).
- **Week 2-4:** crawler fetch, robots and extract; discovery cold pass via `workflow_dispatch` (about 45k requests, about 3 hours); classifier to the golden gate; partner sync.
- **Week 3-4:** MV, RPCs, anon probe.
- **Week 4-5:** MCP server, `vercel.json` rewrites, contract and protocol tests, observability tables.
- **Week 5-7:** live shadow run on the top 300 systems; owner reviews the queue (about 4 hours a week); private beta.
- **Week 7-8:** `/connect`, privacy and terms; Claude submission, then OpenAI submission.

## 4. Cost model (incremental, per month)

| Item | Launch (≈10k MCP calls/mo) | Growth (≈500k calls/mo) | Notes |
|---|---|---|---|
| GitHub Actions crawler | $0 | $0–2 | About 15 min a day warm, roughly 8 h a month; private Free includes 2,000 min; the one-off bootstrap is about 3–6 h |
| Vercel function (`/mcp`) | $0–2 | $15–40 | Fluid compute, about 50–150 ms CPU per call, mostly cache hits; assumes the existing paid plan |
| Vercel WAF rate limiting | $0 | $0–10 | A basic rule set; verify plan entitlements |
| Supabase | $0 | $0–25 | Under 100 MB new storage; RPC load is trivial; possibly one compute step-up at growth |
| Federal data (CMS, HRSA, Census) | $0 | $0 | Public domain |
| Paid APIs (Serper, Mapbox) | $0 | $0 | Removed from the pipeline |
| LLM fallback (optional, off by default) | $0 | ≤ $10 | Hard-capped, offline |
| Eval runs (Claude and OpenAI APIs) | $5–15 | $5–15 | 40 prompts × 2 providers × about 4 runs |
| Owner time: review queue and verification | about 4 h/week | about 2 h/week | The real cost; drops as rules mature |
| **Total cash** | **≈ $5–20** | **≈ $25–100** | |


---

## Decisions (2026-12-01)

Owner input: hero = old-2; support/publisher email **shivamkanodia77@gmail.com**; remaining choices delegated to the build lead.

| # | Question | Decision |
|---|---|---|
| 1 | Production Supabase project | `txtzthvqbmcfciujrbpk` (CI fixed in commit 74118f4). Repo is public on GitHub (shivamkanodia19/ClinicalHours). |
| 2 | Launch gate | Private beta first: owner + 20-50 students add it as a custom connector. Public directory submission when ≥40% of mapped facilities have a status checked in the last 30 days and the top 30 metros are covered. |
| 3 | LLM fallback | V1 is rules-only. A capped offline fallback (≤ $10/mo, flag OFF by default) may be enabled later for changed pages the rules can't classify. |
| 4 | Golden set labeling | Agents pre-label 250 pages with evidence quotes; owner spot-checks 50 (≈1-2 h). Precision is reported on the owner-checked subset. |
| 5 | Publisher | Individual verification for now, support email shivamkanodia77@gmail.com; switch to business verification when a legal entity exists. |
| 6 | Telemetry free text | Store the `query` string capped at 80 chars for 90 days, no user identifiers, for zero-result analysis. |
| 7 | Old service-role MCP | Retired: `supabase/functions/mcp-server` returned 410 (commit 74118f4); the code and its `config.toml` entry are now deleted. Undeploy the live function with `supabase functions delete mcp-server`. |
| 8 | Anon SELECT on `public.opportunities` | Kept: the directory is public content (already in prerendered HTML). New status/evidence columns live in the unexposed `directory` schema and are served only through capped RPCs and the MCP. |
| 9 | New data sources | V1: CMS Hospital General Information, CMS Hospice (Medicare hospices must use volunteers, 42 CFR 418.78), HRSA health center sites, VA facilities. NPPES only to fill gaps. NAFC free-clinic directory only with permission (no scraping). OpenStreetMap excluded (ODbL share-alike). |
| 10 | Hospital "claim and verify" flow | V2. Schema supports it now (`status_source = 'hospital_partner'`). |
| 11 | Student-reported status ("I applied / they replied") | V1.5: the cheapest freshness signal and an activation hook; stored as `low` confidence until corroborated. |
| 12 | Listing name/category | "ClinicalHours", Education category; 512×512 icon generated from the logo. |
