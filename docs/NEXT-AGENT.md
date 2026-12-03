# Next agent: start here

**Status 2026-12-03 (evening): both reliability audits are built, merged and live. Nothing from the December session is in flight.** Read this, then `docs/HANDOFF.md`.

## State of main and production

- Everything through #111 is merged. Production serves the latest `main` (Vercel's daily limit reset on 2026-12-03).
- First audit (`docs/research/2026-12-reliability-audit.md`): fixed in #93 to #100.
- Second audit (`docs/research/2026-12-reliability-audit-second-pass.md`): batch A #105 (accounts), E #106 (public copy), B #107 (hours, shifts, journal), D #108 (alerts, jobs), C #109 (Explore, listing, map), M20 and M23 UI #110 (Taking applications filter, status chips, "can't check" line), L5 #111 (zero-hour guard).
- Migrations applied by hand on 2026-12-03: `20261220000100` (account deletion, reset lookup, orphan rows), `20261220000300` (state and suppression columns), `20261220000400` (first-check alerts, `cron_health()`), `20261220000500` (application status on the Explore view), `20261220000600` (hours above 0, NOT VALID). Edge functions `send-password-reset` and `check-listing` redeployed.
- The 07:17 UTC crawl schedule fired on its own for the first time on 2026-12-03 (started 09:02, succeeded). `cron_health()` shows all three pg_cron jobs healthy.

## Verified live on 2026-12-03 (test account `ch-persona-36`, one-time link)

Day-one dashboard; Password section in Settings; "Houston, Texas" search (288, was 13); Texas state filter (2,504, matches the database); "Show more" and the application link with no gate when signed in; map loads 26,021 places; weekly-shift setup suggests saved places; two-tab conflict dialog appears and Reload shows the newer version.

## Not verified live

- Return to the listing after sign-up: it needs typing a password into production, which agents don't do. Check it on a Vercel preview with a fresh test account, or ask the owner.
- An actual account deletion (tested only in a rolled-back transaction; don't delete real or test accounts without the owner).
- The Explore "Taking applications" filter and status chips (#110) were merged after the last live check.

## Open work, in order

1. Look at #110 on production: `/opportunities?open=1`, chips on cards, open places first. Watch Explore query time on the free tier (warm 45 to 97 ms, cold up to about 900 ms).
2. Weekly AEO prompt run (`docs/seo/aeo-prompts.md`); none has been done.
3. Deferred audit items: status chips in map popups; rest of the map speed-up (M16: React Query, static points file, which touches the SEO-owned prerender); remapping 11 saves that point at suppressed listings; near-search total count ignores suppression; saint/mount synonyms in near search; dashboard and tracker duplicate requests (L20); queueing never-crawled saved places for discovery (M23 crawler side, 75 no-system places retry 2027-03-01, 167 blocked systems need a manual look); L7, L13, L14 copy and design items.
4. Owner decisions waiting: repair of the 2 zero-hour rows and the 3 rows with no organisation (L5); the M2 trigger that would clear a password when Google later proves the address; PR #44 (HOLD).

## Rules

- One git worktree and one PR per area; squash merge only after CI passes. Never run git in `/Users/shivam/ClinicalHours` itself.
- Never change `robots.txt`, sitemap generation, canonicals or noindex rules. `scripts/prerender-seo.ts` is SEO-owned.
- Supabase `txtzthvqbmcfciujrbpk` is on the free tier. Migrations are idempotent with a unique version prefix, tested in a rolled-back transaction as the right role (`anon` / `authenticated`), then applied with `supabase db query --linked --project-ref txtzthvqbmcfciujrbpk -f <file>`.
- CI runs lint and `vite build` only. Run `npx tsc --noEmit -p tsconfig.app.json` and `npx vitest run` yourself, in a worktree with a real `npm ci` (a symlinked `node_modules` breaks component tests). One heavy check at a time on the 8 GB Mac.
- Never print secrets. Never trust `user_metadata` for authorization.
- Signed-in checks: test accounts `ch-persona-N@clinicalhours-test.example` (1 to 36 exist), created with the admin API and signed in by a one-time link. Never email them. They are excluded from analytics by address.
- Vercel Hobby allows 100 deployments a day and two projects build every push.
- `cleanup_unverified_accounts()` now works and skips anyone who has ever signed in. It is not scheduled; keep it that way unless the owner decides otherwise.

## Owner to-do (nothing here blocks an agent)

Resend API key and DNS for `updates.clinicalhours.org`, a postal address for email footers, `CRON_SECRET`; a Vercel firewall rate limit on `/mcp`; restrict the Mapbox token; confirm the super-admin list; Bing Webmaster Tools and Brave submission (`docs/seo/aeo-diagnosis-2026-12-02.md`); decide PR #44, the test accounts, whether admins may read journal text, and the L5 and M2 items above.
