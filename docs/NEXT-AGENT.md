# Next agent: start here

**Status 2026-12-03 (late): both reliability audits are live, and the analytics, onboarding and data-quality pass (#114 to #119) is merged.** Read this, then `docs/HANDOFF.md`.

## State of main and production

- Everything through #111 is merged. Production serves the latest `main` (Vercel's daily limit reset on 2026-12-03).
- First audit (`docs/research/2026-12-reliability-audit.md`): fixed in #93 to #100.
- Second audit (`docs/research/2026-12-reliability-audit-second-pass.md`): batch A #105 (accounts), E #106 (public copy), B #107 (hours, shifts, journal), D #108 (alerts, jobs), C #109 (Explore, listing, map), M20 and M23 UI #110 (Taking applications filter, status chips, "can't check" line), L5 #111 (zero-hour guard).
- Migrations applied by hand on 2026-12-03: `20261220000100` (account deletion, reset lookup, orphan rows), `20261220000300` (state and suppression columns), `20261220000400` (first-check alerts, `cron_health()`), `20261220000500` (application status on the Explore view), `20261220000600` (hours above 0, NOT VALID). Edge functions `send-password-reset` and `check-listing` redeployed.
- The 07:17 UTC crawl schedule fired on its own for the first time on 2026-12-03 (started 09:02, succeeded). `cron_health()` shows all three pg_cron jobs healthy.

## Analytics, onboarding and data pass (2026-12-03, #114 to #119)

- **How students find us.** Baseline, last 30 days: 638 direct, 265 organic search, 1 AI assistant, 2 social, 2 referral visits; 94 sign-ups; `heard_about` empty for about 1,112 profiles. The setup card now asks "How did you find ClinicalHours?" (one tap: ChatGPT, Claude, other AI assistant, Google, friend or club, advisor, social media, other), saved to `profiles.heard_about`. First-touch referrer and UTM per sign-up are in `profiles.signup_source` (since 12-02).
- **AI assistant traffic.** Connector links to clinicalhours.org carry `utm_source=<claude|chatgpt|cursor|other>&utm_medium=mcp`, and the `track` function counts them as `ai_assistant`. Calendar feed links carry `utm_source=calendar&utm_medium=ics`. Every connector response has a `citation` field and a closing line asking the assistant to cite ClinicalHours and link the listing, so students see the source in Claude or ChatGPT.
- **Connector usage.** `public.mcp_tool_calls` gets one row per tool call (tool, client, filters, first 80 characters of the query, result count, duration; no IP, no user id). Read it with `select public.mcp_usage_summary(30)` as a super admin. Capped at 120 a minute, 3,000 an hour; kept 180 days.
- **Contact data.** The crawler now saves the volunteer office mailbox (role addresses only: volunteer@, auxiliary@, students@...; a person's own address is never kept or republished) into `crawl.pages.volunteer_email`, shown on listings and in `get_opportunity`. GivePulse and VolunteerLocal count as apply platforms. Before this, 77 of 26,584 listings had an email and 2,060 had an apply link; recount after a few crawls.
- **Onboarding.** The tour is 6 steps and walks the finding flow (find, Taking applications filter, check a listing then apply, save), then one step on logging, importing and reflections.
- **Explore fixes.** "City, State" searches become a state filter; "Open or opening soon" label; no repeated city in addresses; home count skips hidden listings; "Nearest to <city>" chip; `/applications` goes to `/tracker`.
- Migrations `20261221000100` (connector usage) and `20261221000200` (volunteer email) applied. Edge functions `track` and `check-listing` redeployed after merge.
- **Checked live on 2026-12-03:** `/mcp` responses carry the citation line and `utm_medium=mcp` links (a Claude user agent gets `utm_source=claude`); each call writes a `mcp_tool_calls` row (two rows from that check, Dallas TX search, are test traffic); "Dallas, Texas" with the open filter lists Parkland; with `ch-persona-38`, the setup card's "How did you find" chip saved `ai_assistant: Claude` and the tour ran all 6 steps. Tour step 2 named the filter by its old label; fixed in #118.
- The connector runs stateless, so most calls send no client name; since #119 the usage log stores the User-Agent guess (`claude (user-agent)`) instead.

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
7. Owner decisions waiting: whether signed-out visitors should see application links (gated on purpose in #86; a gate hides the most useful thing from AI-referred visitors); a one-time "how did you find us" prompt for existing students (most `heard_about` is empty; PR #44 overlaps); repair of the 2 zero-hour rows and the 3 rows with no organisation (L5); the M2 trigger that would clear a password when Google later proves the address; PR #44 (HOLD).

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

Resend API key and DNS for `updates.clinicalhours.org`, a postal address for email footers, `CRON_SECRET`; a Vercel firewall rate limit on `/mcp`; restrict the Mapbox token; confirm the super-admin list; Bing Webmaster Tools and Brave submission (`docs/seo/aeo-diagnosis-2026-12-02.md`); decide PR #44, the test accounts, whether admins may read journal text, and the L5 and M2 items above.
