# ClinicalHours freshness crawler

Deterministic, polite crawler that keeps an evidence-backed application status per monitored volunteer or
student-program page (spec 2.2). No LLM calls, no paid APIs, no service-role key.

```
npm run crawl -- --limit 20 --offset 50 --dry-run   # reads public data, writes nothing (DB or files)
npm run crawl -- --limit 700 --discover-limit 100   # real run: needs CRAWLER_DATABASE_URL + CRAWLER_CONTACT
npm run crawl -- --limit 10 --via-cli --dry-run     # same, listing systems through the owner's logged-in supabase CLI
npm run crawl -- --limit 200 --via-cli              # real run without CRAWLER_DATABASE_URL (see "Running via the CLI")
npm run crawl:test                                  # vitest (unit + politeness); pg integration test is opt-in
```

`--limit N` caps due pages fetched. `--discover-limit M` caps systems discovered (defaults to N). A run also closes
any `crawl.runs` row left unfinished for over 6 hours (`finished_at` set, `errors` +1).

## Environment

| var | meaning |
|---|---|
| `CRAWLER_CONTACT` | contact address appended to the User-Agent. Required for a real run; set it in the shell or the GitHub Actions variable. It is deliberately not hardcoded. |
| `CRAWLER_DATABASE_URL` | Postgres URL for the `crawler_writer` role (DML on `crawl.*` only). Not service_role. |
| `CRAWLER_SUPABASE_PROJECT_REF` | project ref for `--via-cli` (falls back to `VITE_SUPABASE_PROJECT_ID`). |
| `CRAWLER_TEST_PG_URL` | local Postgres with the crawl migration applied; enables `test/pg.integration.test.ts` (it truncates `crawl.*`, so localhost only). |

`../.env.local` is loaded at startup (`src/env.ts`, imported first) without overriding variables already in the environment,
so `CRAWLER_CONTACT` works locally. The run log prints the User-Agent with the contact replaced by `<contact>`.

User-Agent: `ClinicalHoursBot/1.0 (+https://www.clinicalhours.org/bot; <contact>)`.

## Pipeline

1. `prepare`: sync `crawl.systems` (one row per `system_key`, ordered by member count) and seed pages from `application_links`.
2. Discovery (`discover.ts`), once per system, again only on 404 or a registrable-host change: homepage anchors, then sitemap URLs, then HEAD probes of 12 ordered paths (stop at first 200). Result fans out to member facilities with `scope='system'` unless a facility-specific page of the same kind exists (`fanout.ts`).
3. Due pages (`tier is not null and next_check_at <= now`, by tier then due time, grouped by host).
4. `fetch.ts`: robots.txt (24 h cache, Crawl-delay honored, cap 120 s else monthly), one request in flight per host with >= 1 s gap (backoff x2 per failure), global concurrency 8, 15 s timeout, 2 MB body cap, `If-None-Match` / `If-Modified-Since`, redirects followed manually with robots re-checked per hop, 3 consecutive 403/429/5xx/network failures block the host for 30 days. 403 on robots.txt means "do not crawl".
5. `extract.ts`: cheerio, drop nav/header/footer/aside/forms/menus/banners, normalize whitespace, `sha256` of the main text. Unchanged hash (and same `CLASSIFIER_VERSION`) stops here.
6. `classify/`: pure `classify(text, url, links, fetchedOn, title?)`.
   - `rules.ts`: scoped phrase rules (CLOSED / OPEN / FUTURE / ROLLING) with negation, hypothetical and stale-year handling.
   - `dates.ts`: chrono strict, relative to the fetch date; month-only dates rejected; > 400 days out rejected.
   - `platforms.ts`: platform detection by href/src; job boards and form builders count only with a volunteer cue.
   - `age.ts`: `min_age` only when exactly one age (13-21) appears; several are noted in `evidence`.
   - Decision order: FUTURE date => `opening_soon` (conflicts with a plain OPEN phrase); OPEN => `accepting` (`rolling` if a rolling phrase and no deadline); CLOSED => `closed`; CLOSED with OPEN or ROLLING => `unknown` + review `conflict`; ROLLING phrase => `rolling` high; platform only => `rolling` medium; else `unknown`/`low`. A bare "Apply Now" is never an OPEN signal. Evidence <= 200 chars, dropped if it matches the injection deny-list (a status without a safe quote becomes `unknown`).
7. Write: one transaction per page (`pages` update, `page_checks` only on hash change / status change / error, `review_queue`). `manual_lock` pages never get status columns overwritten.
8. Schedule (`scheduler.ts`), all day-aligned: Priority pages (saved by students or currently positive) are fetched first and at least weekly except on blocked hosts; then Tier 1 daily (opening within 21 days, accepting closing within 14 days, partner), Tier 2 twice weekly (student/teen/shadowing), Tier 3 weekly by `id % 7` shard, Tier 4 monthly (unchanged 12+ weeks, blocked, not found).

## Tables (migration `20261202000010_crawl_schema.sql`)

`crawl.hosts`, `systems`, `pages`, `page_opportunities`, `page_checks`, `runs`, `review_queue`, plus read-only views
`opportunity_sites`, `seed_links`, and `opportunity_pages` (best page per facility and program kind, facility scope first;
apply `directory.effective_status()` on top). The schema is unexposed (anon/authenticated revoked). The `crawler_writer`
role is created NOLOGIN: the owner must give it a password / LOGIN out of band.

## Running via the CLI (`--via-cli`, `src/store-cli.ts`)

Used only when `CRAWLER_DATABASE_URL` is absent. `CliStore` is `PgStore` over `supabase db query --linked -f <file>`
(the owner's logged-in CLI; it creates no roles, passwords or keys). Reads run immediately. Writes are buffered and sent
as one `BEGIN; ... COMMIT;` file per batch (40 page writes); if a batch fails it is retried item by item. Only `crawl.*`
is written. Parameters are inlined as dollar-quoted literals with a random tag that cannot occur in the value (NUL bytes
stripped, numbers must be finite), so page text cannot break out of a literal. `--via-cli --dry-run` reads the system list
through the CLI and writes nothing.

## Status views and the directory API

`20261203000010_status_views.sql` replaces `directory.program_status_v` (one row per facility and program kind: best
checked page, facility scope first, then confidence, then recency; never-checked pages are left out) and
`directory.status_history_v` (checks whose status differs from the previous known one, dates only) with views over
`crawl.*`, same columns and types as before. `directory.entries_mv` reads them when `directory.refresh_entries()` runs
(pg_cron every 6 h), and the RPCs apply `directory.effective_status()` on top at call time. `crawler_writer` cannot call
`refresh_entries()`; the schedule (or `service_role`) does.

## Running in GitHub Actions (`.github/workflows/crawl.yml`)

Daily at 07:17 UTC and on manual dispatch. Scheduled runs use `--limit 700 --discover-limit 100`. The tiers need about
570 fetches a day (tier 1 daily, tier 2 twice weekly, tier 3 weekly, tier 4 monthly). Concurrency group `crawl` (runs
never overlap), 90 min timeout, `summary.md` uploaded as an artifact (counters only, no contact address).

Set these in the repository settings:

- secret `CRAWLER_DATABASE_URL`: URL of the `crawler_writer` role (give the role LOGIN and a password first);
- variable `CRAWLER_CONTACT`: contact address for the User-Agent.

`CRAWLER_DATABASE_URL` must be the Supavisor pooler URL, not the direct host. GitHub runners are IPv4-only and
`db.<ref>.supabase.co` is IPv6-only on the free tier. Use host `aws-0-<region>.pooler.supabase.com` and user
`crawler_writer.<ref>`. An early workflow step fails with a clear message if the host looks like the direct one.

Without the secret the workflow falls back to `--dry-run`, so it is safe to enable now.

Test run:

```
gh workflow run crawl.yml -f limit=200 -f dry_run=false
gh run list --workflow crawl.yml
```

Results reach the site on the next `directory_refresh_entries` pg_cron run (every 6 h).
