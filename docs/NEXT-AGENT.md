# Next agent: start here

**Status 2026-12-03 (late): both reliability audits are live, and the analytics, onboarding and data-quality pass (#114 to #119) is merged.** Read this, then `docs/HANDOFF.md`.

## State of main and production

- Everything through #111 is merged. Production serves the latest `main` (Vercel's daily limit reset on 2026-12-03).
- First audit (`docs/research/2026-12-reliability-audit.md`): fixed in #93 to #100.
- Second audit (`docs/research/2026-12-reliability-audit-second-pass.md`): batch A #105 (accounts), E #106 (public copy), B #107 (hours, shifts, journal), D #108 (alerts, jobs), C #109 (Explore, listing, map), M20 and M23 UI #110 (Taking applications filter, status chips, "can't check" line), L5 #111 (zero-hour guard).
- Migrations applied by hand on 2026-12-03: `20261220000100` (account deletion, reset lookup, orphan rows), `20261220000300` (state and suppression columns), `20261220000400` (first-check alerts, `cron_health()`), `20261220000500` (application status on the Explore view), `20261220000600` (hours above 0, NOT VALID). Edge functions `send-password-reset` and `check-listing` redeployed.
- The 07:17 UTC crawl schedule fired on its own for the first time on 2026-12-03 (started 09:02, succeeded). `cron_health()` shows all three pg_cron jobs healthy.

## Analytics, onboarding and data pass (2026-12-03, #114 to #119)

- **How students find us.** Baseline, last 30 days: 638 direct, 265 organic search, 1 AI assistant, 2 social, 2 referral visits; 94 sign-ups; `heard_about` empty for 1,085 of 1,086 non-test profiles (1,077 students once admins and hospital staff are excluded, which is what the admin dashboard counts). The setup card now asks "How did you find ClinicalHours?" (one tap: ChatGPT, Claude, other AI assistant, Google, friend or club, advisor, social media, other), saved to `profiles.heard_about`. First-touch referrer and UTM per sign-up are in `profiles.signup_source` (since 12-02).
- **AI assistant traffic.** Connector links to clinicalhours.org carry `utm_source=<claude|chatgpt|cursor|other>&utm_medium=mcp`, and the `track` function counts them as `ai_assistant`. Calendar feed links carry `utm_source=calendar&utm_medium=ics`. Every connector response has a `citation` field and a closing line asking the assistant to cite ClinicalHours and link the listing, so students see the source in Claude or ChatGPT.
- **Connector usage.** `public.mcp_tool_calls` gets one row per tool call (tool, client, filters, first 80 characters of the query, result count, duration; no IP, no user id). Read it with `select public.mcp_usage_summary(30)` as a super admin. Capped at 120 a minute, 3,000 an hour; kept 180 days.
- **Contact data.** The crawler now saves the volunteer office mailbox (role addresses only: volunteer@, auxiliary@, students@...; a person's own address is never kept or republished) into `crawl.pages.volunteer_email`, shown on listings and in `get_opportunity`. GivePulse and VolunteerLocal count as apply platforms. Before this, 77 of 26,584 listings had an email and 2,060 had an apply link; recount after a few crawls.
- **Onboarding.** The tour is 6 steps and walks the finding flow (find, Taking applications filter, check a listing then apply, save), then one step on logging, importing and reflections.
- **Explore fixes.** "City, State" searches become a state filter; "Open or opening soon" label; no repeated city in addresses; home count skips hidden listings; "Nearest to <city>" chip; `/applications` goes to `/tracker`.
- Migrations `20261221000100` (connector usage) and `20261221000200` (volunteer email) applied. Edge functions `track` and `check-listing` redeployed after merge.
- **Checked live on 2026-12-03:** `/mcp` responses carry the citation line and `utm_medium=mcp` links (a Claude user agent gets `utm_source=claude`); each call writes a `mcp_tool_calls` row (two rows from that check, Dallas TX search, are test traffic); "Dallas, Texas" with the open filter lists Parkland; with `ch-persona-38`, the setup card's "How did you find" chip saved `ai_assistant: Claude` and the tour ran all 6 steps. Tour step 2 named the filter by its old label; fixed in #118.
- The connector runs stateless, so most calls send no client name; since #119 the usage log stores the User-Agent guess (`claude (user-agent)`) instead.

## Owner decisions made 2026-12-03 (late) and shipped

- **Everything public for AI assistants (#122).** Signed-out visitors see the direct application link, every result page and every map card. Saving, reminders, alerts, live checks and the application-link lookup still need an account. `robots.txt` already allows GPTBot, ChatGPT-User, OAI-SearchBot, ClaudeBot, Claude-SearchBot, PerplexityBot, Google-Extended, Applebot and Bingbot (only Bytespider is blocked). All 1,780 sitemap URLs were sent to IndexNow by hand (`npx tsx scripts/indexnow.ts --all --force` after copying the live sitemaps into `dist/`).
- **Coordinator emails (#123).** The crawler keeps a staff member's own work email when the facility's page presents it as the volunteer contact (volunteer words around it, facility's own domain, no free mail, no HR or jobs). A role mailbox still wins. Shown as "Volunteer contact" on listings and in `get_opportunity`. After the first crawl with it (a manual run on 2026-12-03, 354 pages): 34 pages have an email (21 role mailboxes, 13 coordinators), all on the facility's own domain. It fills in as the daily crawl reaches each page.
- **Existing students asked once (#44).** One-time popup with the same chips as the setup card, never on a visit where the setup card asks.
- **Tour look (#121, #125), checked live.** Compact popover, progress bar, primary Next.
- **Admin dashboard accuracy (#124, migration `20261222000100` applied).** Student count explained on the Overview (accounts minus admins, hospital staff, test and internal); previous-period comparisons use the same Central calendar days; connector usage by Central day; heard-about grouped by choice; new cards for first-touch sign-up source, activation, directory data quality and connector usage. Old unused RPCs `get_admin_dashboard_kpis`, `get_admin_time_series`, `get_promotion_funnel` can be dropped.
- **AI credit checked from a real Claude client:** each connector result carries `citation` ("Source: ClinicalHours (clinicalhours.org), status checked ..."), a listing link with `utm_source=claude&utm_medium=mcp`, and the direct `apply_url`.

## Supabase health (2026-12-03)

245 MB of 500 MB; `tracking_events` 94 MB (110k rows) is the biggest table; 20 of 60 connections; `cron_health()` all fine. Slowest common query: `get_opportunities_by_distance` (about 300 ms average, about 20k calls). Advisors: leaked-password protection off (owner toggle); `analytics_tz` mutable search path; `pg_net` in `public`; 173 `auth_rls_initplan` and 530 multiple-permissive-policy warnings, 82 unused indexes, 49 unindexed foreign keys, one duplicate index on `saved_opportunities`. Worth a careful performance pass; none is urgent.

## Next for data coverage

Only 5,436 of 26,584 listings are linked to a crawled page, so most listings can never get a status, application link or email. Growing discovery (more health systems and facility volunteer pages) is the biggest data lever. Also worth adding: the volunteer office phone and the coordinator's name, the same way as the email (`crawler/src/classify/contact.ts`).

## Program listed and student reports (2026-12-03, #129, #130)

- "Unknown" usually means we found the facility's volunteer program but its page never says whether applications are open. 1,188 such listings now read **Program listed** (chip, line, link to their volunteer page and application link) in Explore, listings, the tracker and the connector (`program_found`, status enum unchanged). Explore sorts open, then program listed, then the rest. Classifier `2026-12-24.1` reads more application platforms as rolling (about 38 pages on the next crawl).
- Student answers to "Are they taking volunteers right now?" now queue a crawler re-check (trigger on `listing_reports`, capped per student) and show on the listing as an anonymous count from the last 120 days (`listing_student_reports`). Privacy page updated. As of 2026-12-03 no real student had answered yet (4 answers, all test accounts; the question went live 2026-12-02).
- Migrations `20261224000100` and `0200` applied; `check-listing` redeployed. Explore's main query went from 45 to 97 ms to about 175 to 215 ms warm after the view change; watch it.
- The front end for #129 and #130 deploys with the next production build (Vercel's daily limit was hit on 2026-12-03). Until then production shows no chip for program-listed places, which is harmless.
- Not built: student-added places (131 custom organization names in hour logs, 9 tracker rows, none with a website) never reach the crawler. Building it needs a website field, a suggestions table, abuse checks, dedupe, admin review and mapping into the crawler's site list.
- Signed-in students can run the crawler on a listing ("check this place", `check-listing`): up to 2 stored pages, 5 an hour and 20 a day per student, cached 24 hours; the result updates the listing for everyone.

## Verified live on 2026-12-03 (test account `ch-persona-36`, one-time link)

Day-one dashboard; Password section in Settings; "Houston, Texas" search (288, was 13); Texas state filter (2,504, matches the database); "Show more" and the application link with no gate when signed in; map loads 26,021 places; weekly-shift setup suggests saved places; two-tab conflict dialog appears and Reload shows the newer version. After #110: `/opportunities?open=1` shows 490 places with status chips, and the default list (26,025 places) puts places taking applications first.

## Not verified live

- Return to the listing after sign-up: it needs typing a password into production, which agents don't do. Check it on a Vercel preview with a fresh test account, or ask the owner.
- An actual account deletion (tested only in a rolled-back transaction; don't delete real or test accounts without the owner).

## Open work, in order

1. After two or three crawls, recount listings with a volunteer email and an apply link (baseline 77 and 2,060) and spot-check 20 emails by hand.
2. Weekly: `mcp_usage_summary(7)` and the `ai_assistant` channel in `tracking_events`; record them next to the AEO prompt run.
3. Persona findings not fixed yet: the listing cross-link text "Accepting volunteers in Dallas: ..." reads templated; dashboard first load is slow (about 15 s on a cold test account); the map opens on the whole US instead of the student's city; some listings show boilerplate and a "verified Nov" date next to "Checked Dec 3".
4. Watch Explore query time on the free tier after #110 (warm 45 to 97 ms, cold up to about 900 ms).
5. Weekly AEO prompt run (`docs/seo/aeo-prompts.md`); none has been done.
6. Deferred audit items: status chips in map popups; rest of the map speed-up (M16: React Query, static points file, which touches the SEO-owned prerender); remapping 11 saves that point at suppressed listings; near-search total count ignores suppression; saint/mount synonyms in near search; dashboard and tracker duplicate requests (L20); queueing never-crawled saved places for discovery (M23 crawler side, 75 no-system places retry 2027-03-01, 167 blocked systems need a manual look); L7, L13, L14 copy and design items.
7. Owner decisions waiting: repair of the 2 zero-hour rows and the 3 rows with no organisation (L5); the M2 trigger that would clear a password when Google later proves the address; **listing noindex**: the production build writes 14,340 listing pages and marks 13,818 of them noindex (only 522 listings are in the sitemap), so search engines and the AI tools that use them skip most listings. Owner said plan it: see `docs/seo/listing-indexing-plan.md` (phase 1 shipped: 992 indexable listings from the next build; phases 2 and 3 open).

## Rules

- One git worktree and one PR per area; squash merge only after CI passes. Never run git in `/Users/shivam/ClinicalHours` itself.
- Never change `robots.txt`, sitemap generation, canonicals or noindex rules. `scripts/prerender-seo.ts` is SEO-owned.
- Supabase `txtzthvqbmcfciujrbpk` is on the free tier. Migrations are idempotent with a unique version prefix, tested in a rolled-back transaction as the right role (`anon` / `authenticated`), then applied with `supabase db query --linked --project-ref txtzthvqbmcfciujrbpk -f <file>`.
- CI runs lint and `vite build` only. Run `npx tsc --noEmit -p tsconfig.app.json` and `npx vitest run` yourself, in a worktree with a real `npm ci` (a symlinked `node_modules` breaks component tests). One heavy check at a time on the 8 GB Mac.
- Never print secrets. Never trust `user_metadata` for authorization.
- Signed-in checks: test accounts `ch-persona-N@clinicalhours-test.example` (1 to 37 exist), created with the admin API and signed in by a one-time link. Never email them. They are excluded from analytics by address.
- Vercel Hobby allows 100 deployments a day and two projects build every push.
- `cleanup_unverified_accounts()` now works and skips anyone who has ever signed in. It is not scheduled; keep it that way unless the owner decides otherwise.

## Owner to-do (nothing here blocks an agent)

Resend API key and DNS for `updates.clinicalhours.org`, a postal address for email footers, `CRON_SECRET`; a Vercel firewall rate limit on `/mcp`; restrict the Mapbox token; confirm the super-admin list; Bing Webmaster Tools sign-in and sitemap import (IndexNow already works without it: every production build pings about 1,260 URLs, HTTP 200); turn on leaked-password protection in Supabase Auth settings; decide the test accounts, whether admins may read journal text, and the L5 and M2 items above.
