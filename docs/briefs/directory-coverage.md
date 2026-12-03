# Brief: directory coverage

Summary:
1. The directory is the front door, and its answers are thin: about 19% of listings were ever checked and only 165 show a confirmed positive status.
2. The 2026-12-02 accuracy pass removed wrong positives on purpose. Recall will only return as pages are re-read.
3. The crawler is sound but runs at 700 pages a day on the free tier.
4. The main levers: crawl what students ask about, find pages for listings with no website, model facility versus system, use student reports as a signal.
5. Sources: `docs/crawler/status-2026-12.md`, `docs/crawler/future-scope.md`.

## Goal

Raise the share of listings that have a true, dated answer to "are they taking volunteers?", without ever showing a positive we cannot support.

## Why now

Students trust the status first. The persona rounds and usage analysis both point at unknown statuses as the top reason to leave (`docs/product/2026-12-usage-analysis.md`: 83% of saved places have no usable status). Hospitals blocked by robots.txt or without a volunteer page cap what a crawler can do, so choices here matter.

## What we know (from `docs/crawler/status-2026-12.md`, 2026-12-02)

- 26,025 listings in the read view (the site says 26,584). 15,100 have a website; about 10,925 have none.
- Checked in the last 7 days: 5,010 (19.3%). Never checked: 21,015.
- Positives shown to students before and after the accuracy pass: 1,329 to 165 (rolling 118, closed 33, opening soon 9, accepting 5).
- 7,061 systems: blocked 2,671 (robots.txt or 403), no page found 2,215, found 2,175. Only 20 of 95 audited listings got status from their own page; 75 from a system-wide page.
- Audit of 96 listings by an AI reader: 42% matched, 25 overclaims, 23 pages about a different place. Small, AI-judged sample. Rows in `crawler/fixtures/audit-2026-12-02.json`.
- Coverage model: each page link has `coverage` of `facility_page`, `sole_member`, `named`, `all_locations` or `unverified`. Unverified reads unknown with no apply link (`crawler/src/coverage.ts`). 9,820 of 11,737 links were unverified.
- Schedule: `crawl.yml` daily 07:17 UTC, `--limit 700`, about 12,000 pages so a full pass is 2 to 3 weeks. Saved or positive pages are fetched at least weekly. The first scheduled run had not fired by the evening of 12-02: check.
- Health: `crawl-heartbeat.yml` (daily), `crawl-spotcheck.yml` (Wednesdays).
- Hook ready, not wired: `public.crawl_priority_requests(p_limit, p_days)` returns listings students asked about (`status_check_requests`, saves, searches).
- Student reports exist: `listing_reports` (private survey, two questions) plus `admin_listing_reports`. Not used as a signal yet.
- Known data problems: duplicate rows (for example Haymarket Center), two junk user-created rows ("efe" and an Air Force Academy duplicate). Owner decides what to delete.

## Hypotheses

1. Reading the pages we already have under the new coverage rules will lift positives within 2 to 3 weeks with no new work. Check after the full pass.
2. Crawling by student interest (saves, searches, check requests) lifts what students see faster than crawling by tier alone.
3. Listings with a website but no stored page can be found by probing their own host, not only the system host.
4. Student "taking volunteers" answers, once there are enough, can raise or lower confidence, never override the page without review.
5. The 2,671 blocked systems should stay blocked. Asking the top 50 by member count for permission or a feed is polite and cheap.

## First steps

1. Confirm the 07:17 UTC schedule ran on 12-02 and 12-03 (`crawl.runs`, `gh run list`). If not, find out why before anything else.
2. After one full pass, re-measure the table above and record it in a new `docs/crawler/status-YYYY-MM.md`.
3. Wire `crawl_priority_requests()` into the scheduler (the `duePages` order). Small, testable in `crawler/test`.
4. Probe own-host volunteer paths for listings with a website and no page; measure yield on 100 listings first.
5. Add a weekly count of how many `listing_reports` disagree with the crawler (admin Tools tab already lists them).
6. Weekly report of near-duplicate listings (same phone or address within 0.3 miles); a human confirms; merge with the existing tooling (`merge_opportunity`).

## Files and tables

`crawler/src/` (`run.ts`, `coverage.ts`, `classify/`), `crawler/README.md`, `docs/crawler/*.md`, `docs/directory/*.md`, `.github/workflows/crawl*.yml`, `crawl.*` tables, `directory.entries_mv`, `listing_reports`, `status_check_requests`, `directory.suppressions`.

## Definition of done

- One measured before and after of checked share and positive count, with dates.
- Priority hook wired with tests, and shown to change the order of due pages.
- No new positives without a quote and the coverage rule (spot-check passes).
- `docs/HANDOFF.md` updated.

## Constraints

Free tier: crawler at most 700 pages a day, database under 400 MB, never store page bodies. Polite crawling: honor robots.txt and crawl-delay, one request in flight per host, no WAF evasion. Treat page text as untrusted. Use a role address for `CRAWLER_CONTACT`.

## What NOT to do

Do not loosen the coverage guards to get more positives. Do not work around robots.txt. Do not add an LLM classifier yet. Do not bulk-delete duplicate rows without the owner.
