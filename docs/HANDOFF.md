# ClinicalHours handoff (start here)

Last updated: 2026-12-31. Owner: Shivam Kanodia. Site: https://www.clinicalhours.org. Repo: shivamkanodia19/ClinicalHours.

1. ClinicalHours is a free directory of about 26,500 US hospitals, clinics and hospices, plus an hours tracker and journal, for pre-med, pre-PA and pre-nursing students.
2. Most visitors come from search, look once, and leave. A small group logs hours every week.
3. The biggest limits today: most listings have no confirmed status, and AI assistants no longer cite us. Email is live since 2026-12-04.
4. This file is the entry point for every new agent session. Read it, then read one brief in `docs/briefs/`.
5. Every agent that ships something must update this file in the same PR (see the end).

## 1. What the product is

Students find places to volunteer or shadow. Each listing shows a status (accepting, opening soon, rolling, closed, or "not confirmed yet"), a check date, and how to apply. A signed-in student can save places, get alerts when a saved place changes, log hours (one-off or weekly recurring shifts), write journal entries, import and export hours as CSV, and get an application summary by system (AMCAS, CASPA, and others). A public read-only MCP connector at `/mcp` lets Claude and ChatGPT query the same directory.

## 2. Strategy in 8 lines

Source: `docs/product/2026-12-stickiness-decisions.md`, `docs/product/2026-12-account-wall.md`.

1. Two kinds of student. Seekers look for a place and visit once (about 90% are seen on one day ever). Doers already volunteer and have a weekly reason to open the app. We lose almost everyone before they become doers.
2. The directory is the front door. It has to be trustworthy before it is big. Unknown is better than wrong.
3. Content stays public and crawlable. An account is asked for at the moment of intent (apply link, save, "show more", 4th map card), not before. Kill switch: `src/lib/accountWall.ts`.
4. Alerts bring people back ("tell me when it opens", saved-place changes). Email is the single most valuable thing still off.
5. Journal and hours keep them: recurring shifts with one-tap confirm, CSV import, application-ready export.
6. Stop spending effort on partner clinics, reviews/Q&A (zero content) and Premium (no checkout since March). Code stays, dormant.
7. One north-star number: students who come back in their second week (Admin > Growth).
8. Student-reported status (private survey) is the cheapest fresh data we can get.

## 3. Architecture map

- **Frontend**: Vite + React + TypeScript SPA (`src/`). `npm run build` also runs `scripts/prerender-seo.ts` (writes static HTML, sitemaps, `llms.txt`, JSON-LD from the database at build time) and `scripts/indexnow.ts`.
- **Database and auth**: Supabase project `txtzthvqbmcfciujrbpk` (free tier; watch load). Schemas: `public` (app), `crawl` (crawler), `directory` (taxonomy and statuses). Since round 7 (#90), `directory.entries_mv` is a plain view: the 6-hourly materialized view `directory.entries_base_mv` plus live rows for listings a live check just rewrote (`directory.entries_dirty`). Rebuild the materialized view under the name `entries_base_mv`, never `entries_mv`. About 242 migrations in `supabase/migrations/`; they are applied by hand and `supabase_migrations.schema_migrations` stops at `20261212000600`, so that table does not tell you what is applied.
- **Edge functions** (`supabase/functions/`, Deno): see section 4 and `docs/briefs/tech-debt-and-cleanup.md`. Most of the 60-odd functions are dormant hospital-side code.
- **Crawler** (`crawler/`): deterministic, no LLM. Reads each hospital system's volunteer page, stores status plus evidence. Runs in GitHub Actions: `crawl.yml` (daily 07:17 UTC, 700 pages), `crawl-heartbeat.yml`, `crawl-spotcheck.yml`, `rebuild-after-crawl.yml` (Mondays), `analytics-heartbeat.yml`. Detail: `docs/crawler/status-2026-12.md`.
- **MCP connector** (`mcp/directory-server/`, served by `api/mcp.ts` at `/mcp`): six read-only tools, anon key only. Registry name `org.clinicalhours/directory` (`server.json`, not yet published). Spec review: `docs/mcp/spec-2026-07-28-review.md`.
- **Vercel** (from session notes, unverified): project `clinical-hours` serves www.clinicalhours.org. A second project, `clinicalhours`, exists in the same team. Previews are behind Vercel login. The Mapbox token was replaced in `clinical-hours`.
- **Email**: Resend, live since 2026-12-04 from `hello@updates.clinicalhours.org`. Shared code in `supabase/functions/_shared/email/`. Live state: `docs/product/2026-12-email-status.md`. Plan: `docs/product/2026-12-email-plan.md`.
- **Analytics**: first-party `tracking_events` table filled by the `track` edge function; Admin pages read RPCs like `get_product_usage`, `get_growth_overview`. Bot rows are dropped at write time (since 2026-12-01).

## 4. Where things live

| Feature | Key files | Tables / RPCs / functions | Tests |
| --- | --- | --- | --- |
| Directory search, listing page | `src/pages/Opportunities.tsx`, `OpportunityDetail.tsx`, `src/lib/searchMatch.ts` | `opportunities`, `get_opportunities_by_distance`, `tracker_directory_status`, `directory.entries_mv` | `searchMatch.test.ts` |
| Map | `src/pages/MapView.tsx`, `src/components/ImmersiveMap.tsx`, `src/lib/mapbox.ts` | Mapbox token env `VITE_MAPBOX_PUBLIC_TOKEN` | `mapbox.test.ts` |
| Ask us to check | `supabase/functions/check-listing`, `src/lib/savedAlerts.ts`, `src/components/stickiness/` | `request_status_check`, `my_listing_check_state`, `listing_check_settings` (kill switch), `status_check_requests`, `check_listing_log` | `crawler/test/check-listing-*.test.ts` |
| Private survey, reports | `src/components/stickiness/` | `listing_reports`, `admin_listing_reports` | `src/components/stickiness/hoursFollowUp.test.tsx` |
| Saved places and alerts | `src/lib/savedAlerts.ts`, `src/components/dashboard/SavedChangesCard.tsx` | `saved_opportunities`, `saved_status_events`, `detect_saved_status_changes` | `savedAlerts.test.ts` |
| Hours, shifts, import/export | `src/pages/HourTracker.tsx`, `src/lib/hoursCsv.ts`, `shiftSchedules.ts`, `pendingShifts.ts` | `experience_entries`, `shift_schedules`, `shift_skips` | `hoursCsv*.test.ts`, `shiftSchedules.test.ts`, `round6Hours.test.ts` |
| Journal | `src/pages/Journal.tsx`, `src/lib/journal/` | `journal_entries` | `src/lib/journal/prompts.test.ts` |
| Application summary | `src/lib/applicationSummary.ts`, `applicationFees.ts` | none (client side) | `applicationSummary.test.ts` |
| Dashboard, setup, tour | `src/pages/Dashboard.tsx`, `src/components/dashboard/`, `onboarding/`, `tour/` | `profiles` | `promptOrder.test.ts`, `setupChecklist.test.ts` |
| Account gate | `src/lib/accountWall.ts`, `src/components/wall/` | event `trackFeature("wall", ...)` | `accountWall.test.ts` |
| Feedback, heard-about | `src/lib/feedback.ts`, `heardAbout.ts` | `student_feedback`, `submit_feedback`, `submit_search_miss` | `feedback.test.ts`, `heardAbout.test.ts` |
| Email | `supabase/functions/_shared/email/`, `send-announcement`, `send-notifications`, `email-unsubscribe`, `email-status`, `resend-webhook`, `send-password-reset`, `send-verification-email`, `src/components/admin/AdminEmailTab.tsx` | `email_preferences`, `email_log`, `email_unsubscribe_tokens`, `email_suppressions`, `email_record_event`, `email_sent_today` | `src/lib/email/email.test.ts`, `delivery.test.ts` |
| Admin | `src/pages/AdminDashboard.tsx`, `src/pages/analytics/`, `src/components/admin/` | `admin_student_profile`, `admin_student_timeline`, `get_growth_overview`, `platform_super_admins`, `is_super_admin()` | none; check on the live admin |
| Crawler | `crawler/src/`, `.github/workflows/crawl*.yml` | `crawl.systems`, `crawl.pages`, `crawl.page_opportunities`, `crawl.runs`, `crawl_priority_requests` | `npm run crawl:test` |
| MCP | `mcp/directory-server/`, `api/mcp.ts` | `mcp_search_opportunities`, `mcp_get_opportunity`, `mcp_list_upcoming_openings`, `mcp_directory_stats` | `npm run mcp:test` |
| SEO, AEO | `scripts/prerender-seo.ts`, `public/robots.txt`, `public/llms.txt`, `src/lib/seo/` | `seo_directory_statuses`; `seo_requirement_slugs` exists as migration `20261207000100` but is NOT applied in production (the build logs a 404 and indexes by status only). Applying it changes noindex decisions, so ask the owner and SEO person first. Indexable rule: `src/lib/seo/indexable.ts` | `scripts/indexnow.test.ts` |
| Security guards | `scripts/migrationPolicies.test.ts`, `scripts/security-lint.sql` | RLS on all tables | CI job `security` |

## 5. How to run, test, build, deploy

```
npm install
npm run dev                      # local app (local sign-in does not work, see section 6)
npx vitest run                   # unit tests
npm run lint                     # ~44 old errors; CI reports but does not block
npm run build                    # needs VITE_SUPABASE_* env; also prerenders SEO pages
npm run crawl:test && npm run mcp:test && npm run mcp:typecheck
```

- **Deploy the site**: merge to `main`; Vercel builds production. Previews are behind Vercel login, so you cannot browse them without the owner.
- **Migrations are applied by hand**, not on merge: `supabase db query --linked -f supabase/migrations/<file>.sql` (project ref `txtzthvqbmcfciujrbpk`). Every migration must be idempotent and have a unique version prefix (two files share `20261212000100`; do not repeat that).
- **Edge functions**: `supabase functions deploy <name> --project-ref txtzthvqbmcfciujrbpk`. A merged function change is not live until deployed.
- **Read-only SQL**: `supabase db query --linked --project-ref txtzthvqbmcfciujrbpk "<sql>"`. Keep it cheap (free-tier DB).
- **Secrets**: `supabase secrets set NAME=value`. Never print or commit a secret. Names only in docs.

## 6. Conventions that bit us

- Test DB changes as an authenticated role, not only as owner (RLS and grants differ). `scripts/run-sql-test-rolled-back.py` runs a test inside a rolled-back transaction.
- Never trust `user_metadata` for authorization. Use `app_metadata`, `platform_super_admins`, or table rows.
- Squash merges, one PR per area. Squash merging makes old branches look unmerged (see tech-debt brief).
- Agents use their own scratch dir (`mktemp -d`) and their own git worktree. Do not write into another agent's checkout.
- Local sign-in does not work. Verify signed-in flows on the live site with test accounts.
- Test-account pattern: create `ch-persona-N@clinicalhours-test.example` with the Supabase admin API, then sign in by magic link (admin `generate_link`). These accounts are flagged internal and excluded from analytics (`is_internal_user`). Do not email them.
- Do not touch `public/robots.txt`, sitemaps, canonicals or noindex rules without asking. An outside SEO person owns them.
- Free-tier limits: DB load, Resend 100 mail/day, crawler 700 pages/day. Bot traffic once helped overload the DB (2026-12-01).
- A positive status must be defensible. If unsure, show "not confirmed yet".

## 7. Current state (as of 2026-12-02; see section 8 for 2026-12-03)

Confidence: **V** verified live, **U** unit-tested only, **N** never seen in a browser.

| Area | State | Conf. |
| --- | --- | --- |
| Site, landing page, prerender | Live. Home and listing HTML include answer text, FAQ and JSON-LD (checked 2026-12-02). | V |
| Directory data | About 26.5k listings; 165 confirmed positive statuses after the 2026-12-02 accuracy pass (was 1,329). About 19% ever checked. | V (docs) |
| Crawler | One real Actions run (50 pages) green; 07:17 UTC schedule had not fired as of 12-02 evening. Verify it ran on 12-03. | V |
| MCP `/mcp` | Healthy, six tools. Not in the registry yet. | V |
| Database load | Fixed 2026-12-30, see changelog. Check `cron.job_run_details` for new "job startup timeout" rows before trusting it. | V (SQL) |
| Map | Works again after the Mapbox token swap. Round 7 found it opens on a whole-world view. | V |
| Account gate | Merged in #86. Signed-out gates (apply link, show more, 4th map card) verified on production 2026-12-02. Shown/click counts undercounted in Admin. | V (signed out) |
| Ask us to check | Result and caps work. Round 7 (#90) makes a live result show on every screen right away and after reload (overlay view, tested in SQL as an authenticated student 2026-12-02). Not deployed or seen in a browser yet. | V (SQL), U (UI) |
| Saved-place alerts (in-app) | Detect job every 6 h. The "Changes at your saved places" card has never been seen with real data. | N |
| Recurring shifts, import/export, summary | Verified by personas in rounds 5 to 7. AMCAS category names unverified. | V (AI personas) |
| Email | Live. 200 of about 1,008 "back up" notes sent (3 bounces, no spam reports); 809 left. Password reset checked live 2026-12-06. Delivery tracking, do-not-mail list and daily budget are merged but need migration `20261225000100`, function deploys and the Resend webhook. `send-notifications` is not scheduled. | V (sends), U (tracking) |
| Admin Growth, student profile, Feedback | Live. Only one real student has answered "How did you hear about us" (social media). | V |
| Security fixes (#78) | 2 critical and 6 high fixed; some function deploys and mediums pending. | V (docs) |
| Usability evidence | All from AI personas (rounds 1 to 7). No real student interviews. | - |

## 8. In flight

Checked 2026-12-03 (late, US Central). Nothing is in flight.

- **Production is current.** Everything through #111 is deployed. Second audit built and merged: A #105, E #106, B #107, D #108, C #109, M20/M23 UI #110, L5 #111. Migrations `20261220000100` to `20261220000600` (except `0200`) applied.
- **Live check done 2026-12-03** with `ch-persona-36`: day-one dashboard, Settings password form, Houston, Texas search, Texas filter, no gates when signed in, map, weekly-shift suggestions, two-tab conflict dialog. #110 checked live (Taking applications filter, chips, open first). Not done: return to the listing after sign-up (needs a password on production).
- **Crawler schedule** fired on its own on 2026-12-03 and succeeded. `cron_health()` feeds the daily heartbeat.
- **Analytics, onboarding and data pass** merged: connector citations, tracked links and usage log #114; crawler volunteer email and apply platforms #115; 6-step tour and "how did you find us" #116; Explore persona fixes #117; tour copy #118; usage log client #119. Checked live. Migrations `20261221000100` and `0200` applied; `track` and `check-listing` redeployed. Details in `docs/NEXT-AGENT.md`.
- **#44** (approved by owner, ready to merge): one-time "How did you find ClinicalHours?" popup for existing students, same chips as the setup card, never on a visit where the setup card asks it. Merge turns it on.
- **"Program listed" (PR `feat/program-listed-status`, not merged)**: a listing with status unknown that is linked to a crawled volunteer program page (1,076 of 25,503 unknown listings today) shows the chip "Program listed" and "They have a volunteer program but don't post whether applications are open. Apply or contact them directly." with their volunteer page and the application link we found. The `status` enum is unchanged everywhere; the connector adds `application.program_found` and `links.volunteer_page`. Explore orders open, then program listed, then the rest. Needs migration `20261224000100` applied by hand, then the `check-listing` function redeployed (classifier `2026-12-24.1`). Pages whose final URL does not read like a volunteer page (path probes that redirected to a home or error page, about 1 in 8) do not count. A system page that does not name the facility (3,395 listings) does not count either.
- **Student reports count (PR `feat/student-reports-count`, branched from the program-listed PR, not merged)**: a yes or no to "Are they taking volunteers right now?" now queues a crawler re-check through the existing `status_check_requests` queue (DB trigger; at most one open request per student and place in 7 days, 20 per student per day, only for places with a website or stored page; the answer is always saved). The listing shows an anonymous count under the crawler line ("3 students said they were taking volunteers (latest Dec 2026).", plus "That differs from what their page says." when a clear conflict) from RPC `listing_student_reports` (last 120 days, counts and year-month only, suppressed listings and test accounts excluded). `SURVEY_PRIVACY`, the Privacy page and the stickiness decisions doc say so. Needs migration `20261224000200` applied by hand (after `20261224000100`). Test: `supabase/tests/student_reports_count.test.sql`. Student-added custom places (tracker, hours) never reach the crawler; not built (needs a website field, a suggestions table, abuse checks and an admin review UI).
- **Email delivery tracking (2026-12-06, not live yet)**: see `docs/product/2026-12-email-status.md` for the owner steps (migration `20261225000100`, six function deploys, Resend webhook and `RESEND_WEBHOOK_SECRET`).
- **Acquisition and broad search**: `docs/seo/2026-12-acquisition-and-search-plan.md` (2026-12-06). Sign-ups are mostly shared links (two untagged bursts, Oct and late Nov) and Bing. New guides `/guides/how-many-shadowing-hours-for-medical-school` and `/guides/premed-hours` target broad searches. Outreach templates and UTM rules: `docs/marketing/2026-12-campus-outreach-kit.md`. Sign-up attribution already works since 2026-12-03.
- **AEO**: first pass in `docs/seo/aeo-diagnosis-2026-12-02.md`; the first weekly prompt run has not been done.
- Deferred audit items and owner decisions are listed in `docs/NEXT-AGENT.md`.

## 9. Owner to-do

All from session notes unless marked.

1. Email is sending. Left to do: turn on delivery tracking (steps in `docs/product/2026-12-email-status.md`), finish the announcement at 85 a run, then schedule `send-notifications`.
2. Set `CRON_SECRET`.
3. Add a Vercel WAF rate limit on `/mcp` (rule in `docs/crawler/status-2026-12.md`).
4. Restrict the Mapbox token to clinicalhours.org URLs.
5. Confirm the super-admin list (`platform_super_admins`).
6. Tell the outside SEO person about the sign-up gate and the SEO PR.
7. Set a role address for `CRAWLER_CONTACT` (the GitHub Actions secret may still be a personal email).
8. Merge PR #44 when ready (owner approved). Decide whether to delete the `ch-persona-*` test accounts. Decide about two junk user-created listings.
9. MCP registry publish (DNS TXT for `org.clinicalhours`), set `OPENAI_APPS_CHALLENGE_TOKEN`. Add the site to Bing Webmaster Tools and submit it to Brave. Brave holds only the old apex home page and `/auth` (see `docs/seo/aeo-diagnosis-2026-12-02.md`).
10. Decide `tracking_events` retention. Decide whether admins may see journal text (today: no).
11. Redeploy production once the Vercel daily limit resets. Consider disconnecting the second Vercel project (`clinicalhours`) from GitHub, so pushes stop costing two deployments.
12. Decide the four owner items in `docs/research/2026-12-reliability-audit.md`: email verification copy and gates, prerender exit code (with the SEO person), rebuild cadence, `seo_requirement_slugs`.
13. Optional: free mail forwarding so `support@clinicalhours.org` receives mail (no MX today; the app shows the Gmail address).

## 10. Next tasks (briefs)

| Task | Brief |
| --- | --- |
| Answer engine optimization: why AI assistants stopped citing us | `docs/briefs/aeo-investigation.md` |
| Email go-live | `docs/briefs/email-go-live.md` |
| Directory coverage (the main product limiter) | `docs/briefs/directory-coverage.md` |
| Retention loop ideas | `docs/briefs/retention-loop.md` |
| Admin and analytics gaps | `docs/briefs/admin-and-analytics.md` |
| Tech debt and cleanup | `docs/briefs/tech-debt-and-cleanup.md` |
| Security follow-ups | `docs/briefs/security-follow-ups.md` |

All docs are indexed in `docs/README.md`.

## 11. Start a new agent session

Paste this, then name one brief:

```
You are working on ClinicalHours (repo shivamkanodia19/ClinicalHours).
Read CLAUDE.md, docs/HANDOFF.md, then docs/briefs/<BRIEF>.md. Do only that brief.
Rules: work in your own git worktree and a mktemp scratch dir; open a PR to main; do not merge
without green checks (npx vitest run, npm run build). Do not touch robots.txt, sitemaps or
canonicals. Respect free-tier DB limits (cheap read-only SQL only). Never print secrets.
Migrations are idempotent and applied by hand. Verify signed-in flows on the live site with test
accounts. Update docs/HANDOFF.md (state, in-flight, changelog) in the same PR.
Finish with: files changed, what you verified and how, what you could not verify.
```

## 12. Changelog

Every agent that ships something must update this file in the same PR: current state, in flight, owner to-do, and one changelog line.

- Updated 2027-01-01 (landing cleanup, branch `claude/landing-cleanup`, not merged): home is hero and search, real dated openings from `/seo-data/openings.json` (accepting or opening soon only, no teen-only programs), three steps, states, four FAQs. The search demo, walkthrough, definition block and sign-up band are gone. Home copy is shared with the prerender (`src/lib/seo/homeCopy.ts`, `openings.ts`). FAQ structured data went from 10 questions to 4 (tell the SEO person). Fixed two guides that called AI drafting free. Certification tracks section goes after the steps in `Home.tsx`.
- Updated 2027-01-01 (listing fixes, merged into `claude/landing-cleanup`, not on main or deployed): listing pages show the requirements and apply link already on file; `/volunteer-openings` lists rolling programs by state and high school programs apart (`openings.json` now holds every status but closed); hub links open the open-only search; Explore, Tools and Premium count listed places only. Open data problems: duplicate listings need suppression rows; `houston-methodist-hospital` reads its status and requirements from the Clear Lake page (by URL); `/data`, the state and city hubs, the prerendered `/opportunities` page and `llms-full.txt` still count hidden listings (changing the hub counts changes which city pages are built, so ask the SEO person). The merge also made the prerendered home total use listed places, and kept rolling programs out of the `llms-full.txt` open list.
- Updated 2027-01-01 (crawl heartbeat): it failed every day since at least Dec 19 with "the directory refresh has never succeeded", because row security hid `directory.meta` from `crawler_writer`. Migration `20270101000100` (read only, that one role) fixes it. Applied 2027-01-02.
- Updated 2027-01-01 (crawl): five of the last ten nightly crawls (Dec 23, 26, 27, 30, 31) stopped after 12 seconds because the database was too busy to accept a connection. The crawl, its heartbeat and the spot-check now wait up to about seven minutes for it. `track` was deployed the same day (version 17).
- Updated 2026-12-31 (database outage): the database slowed from 03:30 UTC, stopped answering at 06:43, restarted at 19:34 and was steady again from about 22:17. Queries that do no work took over 100 ms, so the free server was short of processor time; why is not known. The disk was not full (351 MB of data, 624 MB of write-ahead log, 2 GB disk). The 06:10, 06:25, 12:10 and 18:10 to 18:25 cron runs were missed; the 00:10 and 00:25 runs on 2027-01-01 worked. After the restart the rate-limit writes of `track` were the most expensive query, so the code now counts in memory (`_shared/batchedLimit.ts`) and writes to `edge_function_rate_limits` only for busy sessions and addresses. `track` was deployed on 2027-01-01.
- Updated 2026-12-30 (phone filters): on phones the "Open or opening soon" button covered the state filter in Explore. It now comes first in the row, and the row scrolls sideways.
- Updated 2026-12-30 (database load): search engine traffic had been timing out the database since 2026-12-18 (1,330 cancelled queries on 2026-12-30, cron jobs and crawls failing). Listing pages now name their columns, so the view no longer builds the whole status map for one row (207 ms to 3 ms), and nearby search uses a latitude index (75 ms to 4 ms, same rows). Migration `20261231000100` applied. Do not `select("*")` from `opportunities_with_ratings`.
- Updated 2026-12-06 (acquisition): added `docs/seo/2026-12-acquisition-and-search-plan.md` (sign-up channels, broad-search plan), two guides (shadowing hours, pre-med hours) linked from the clinical-hours and finding-shadowing guides, the campus outreach kit, keyword map rows and AEO prompts 21 to 23.
- Updated 2026-12-06 (email): recorded that email is live (200 sent); added delivery tracking through a Resend webhook, a do-not-mail list, a daily budget that keeps 15 mails for account email, and a rebuilt password reset mail.
- Updated 2026-12-06 (email rollout): migration `20261225000100` applied. Deployed `resend-webhook`, `send-password-reset`, `send-verification-email`, `send-announcement`, `email-status`, `send-notifications`. Resend webhook created. Still open: set `RESEND_WEBHOOK_SECRET` in Edge Functions secrets (until then delivery status does not update), and one live reset test on the site. New card layout with a solid button for all student mail. Older hospital-side senders are fixed in code but not deployed.
- Updated 2026-12-06 (email engagement): Delivery table shows Opened, Clicked and Used the site (signed-in visit within 7 days). Each recipient shows what they did after the email, with a "See activity" list of link clicks and site events. Links in campaign and alert mail go through new function `email-click` (signed, no open redirect, scanner clicks not counted, utm tags added). Resend open tracking turned on for updates.clinicalhours.org and the webhook now takes `email.opened`. Migration `20261227000100` applied; deployed `email-click`, `resend-webhook`, `email-delivery`, `send-announcement`, `send-notifications`. Inbox vs spam folder cannot be measured.
- Updated 2026-12-06 (email detail): Admin > Email > Delivery rows open a recipient list (status, bounce type, error, times, link to Resend) with filters, and a "Check with Resend" button that fills in status for mail with no report. Migration `20261226000100` applied; new function `email-delivery` deployed. Webhook secret set and working.
- Updated 2026-12-06 (navigation): Back and Forward now return to where you were on the page (`ScrollToTop` saves positions per history entry and waits for lists to load). Expand and collapse panels (`CollapsibleContent`) and native show/hide sections (`<details>`, e.g. FAQs, "What the status words mean") slide open in 150ms instead of snapping. The `<details>` slide needs `interpolate-size` (Chrome today); other browsers keep the instant toggle.
- Updated 2026-12-06 (scroll): in-page links and "jump to section" buttons now glide to the section instead of jumping (`scroll-behavior: smooth` on `html`). Turned off for reduced motion. Page changes still start at the top at once.
- Updated 2026-12-06 (brand): `src/assets/logo.png` cropped to the mark (it had half its area as empty padding), so the logo reads at full size everywhere; nav and footer name 19px with a 28px/24px mark. Sign-in page: bigger logo, "Welcome back" heading, Google button above the email form.
- Updated 2026-12-03 (program listed): unknown listings with a crawled volunteer page now read "Program listed" (site, Explore, tracker, connector); classifier follow-up for volunteer-only platform links on /careers pages, login-only links and VSys/Jotform/Formstack hosts. Migration `20261224000100` NOT applied yet.
- Updated 2026-12-03 (student reports count): taking-volunteers answers queue a re-check and show as an anonymous count on the listing; Privacy page updated. Migration `20261224000200` NOT applied yet.
- Updated 2026-12-03 (night): owner decisions shipped: links and results public (#122), coordinator emails (#123), existing-student popup (#44), tour look (#121, #125), admin dashboard accuracy (#124, migration applied); IndexNow sent all sitemap URLs.
- Updated 2026-12-03 (admin dashboard audit): student count reconciled (1,131 accounts, 54 excluded: 5 admins, 5 staff, 44 test or internal, leaves 1,077 students); Overview shows the reconciliation; comparison windows, connector usage days and heard-about grouping fixed; sign-up sources, directory quality, activation and connector usage cards added. Migration 20261222000100 NOT applied yet (review, then apply by hand).
- Updated 2026-12-03: PR #44 updated after owner approval: the existing-student popup now uses the setup card chips (`HEARD_CHIPS`) and skips any visit where the setup card asks the same question.
- Updated 2026-12-03 (late): analytics, onboarding and data pass merged (#114 to #119) and checked live; connector usage log and volunteer email migrations applied.
- Updated 2026-12-03: second audit batches A to E, M20/M23 UI and L5 merged (#105 to #111); five migrations applied; production redeployed; signed-in checks done live; crawl schedule confirmed.
- Updated 2026-12-02: round 7 (#90) and reliability audit (#92) plus eight fix batches (#93 to #100) merged; three migrations applied; signed-out gates verified live; AEO first pass and prompt set added; production waits on the Vercel daily limit.
- Updated 2026-12-02: rebased on #88; recorded the round 7 overlay view, the unapplied `seo_requirement_slugs` migration and the in-flight list.
- Updated 2026-12-02: first handoff written. Added `CLAUDE.md`, `docs/README.md`, seven briefs. AEO light diagnosis recorded in `docs/briefs/aeo-investigation.md`.
- Updated 2026-12-06 (home motion): the "One listing" example sheet now always shows its hours and journal rows (faint until their step), so it no longer looks half-built. Landing demos fade in place instead of sliding; no bounce on "Saved"; the hero demo resets only when fully off screen. Files: `src/components/landing/`.
