# Next agent: finish the December 2026 session

**Status 2026-12-02 (late): items 1 to 3 are done (#90 to #100), and the AEO first pass is in `docs/seo/`. What is left is in `docs/HANDOFF.md` section 8: redeploy production, run the signed-in checks, and do the weekly AEO prompt runs.**

Written 2026-12-03 at the end of a long build session. Read this first, then `docs/HANDOFF.md` once it exists on main.

## State of main

Everything through PR 87 is merged and deployed (landing page, setup, hours import, recurring shifts, listing page, live status check, alerts in-app, feedback, admin pages, sign-up gate, crawler accuracy, security fixes, SEO on-page pass). Database migrations up to `20261217000100` are applied by hand. The map works. Email is built but not configured.

## Three things were still running when the session ended

They ran as background agents in local worktrees under `/Users/shivam/ClinicalHours/.claude/worktrees/`. If the session was closed, they stopped. Check each and finish it.

1. **Round 7 fixes**: worktree `agent-a89cc839eb399ba52`, branch `fix/r7` (8 commits ahead of main, 4 files uncommitted, not pushed, no PR yet). Scope and acceptance are in `docs/research/2026-12-persona-usability-round7.md`. The most important item: a live "Ask us to check" result showed "taking applications" and reverted after reload, because readers use `directory.entries_mv` (refreshed every 6 hours). The fix overlays the newest on-demand result in the status readers. Finish: commit, merge `origin/main`, run `npx vitest run`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run build`, push, open a PR. Its migration (prefix `20261218000100`) must be tested as an authenticated role inside a rolled-back transaction, then applied before merge.
2. **Handoff docs**: worktree `agent-abc81940e5f43b2cb`, branch `docs/handoff` (work uncommitted). Goal: `docs/HANDOFF.md`, root `CLAUDE.md`, `docs/briefs/*.md` (AEO investigation first), `docs/README.md`. If the work is missing or thin, write it fresh from the brief list below.
3. **Reliability audit** (read-only): it writes `docs/research/2026-12-reliability-audit.md` into `/Users/shivam/ClinicalHours-student`. If the file exists, commit it and build its fix batches in parallel worktrees. If it does not, re-run the audit with six lenses: data integrity, accounts and sessions, loading and error states, cross-screen consistency, phone and accessibility and speed, background jobs and directory data.

## Then

- Verify on the live site, signed in with a test account, the things that are only unit-tested: return to the listing after sign-up, the application-link gate, "show more" gate in search, map gate, two-tab conflict dialog, day-one dashboard, weekly-shift place suggestions.
- Start the AEO investigation (owner's next priority): AI assistants used to cite the site and no longer do. Check robots rules for AI crawlers, `llms.txt`, Bing and Brave index presence, whether bot tracking was switched off around 2026-11-30, and build a 20-prompt tracking set.
- Draft PR 44 (one-time popup asking existing students how they heard about us) stays on HOLD until the owner says to merge.

## Rules

- Work in a git worktree, one PR per area, squash merge only after CI passes. Use your own `mktemp -d` scratch directory.
- Never change `robots.txt`, sitemap generation, canonicals or noindex rules. An outside SEO person owns them.
- Supabase project `txtzthvqbmcfciujrbpk` is on the free tier. Apply migrations with `supabase db query --linked --project-ref txtzthvqbmcfciujrbpk -f <file>`; they must be idempotent with a unique version prefix. Test policies and RPCs as an authenticated role, not only as owner.
- Never print secrets. Never trust `user_metadata` for authorization.
- Local sign-in does not work. Verify signed-in flows on the live site with test accounts (`ch-persona-N@clinicalhours-test.example`, created through the Supabase admin API and signed in by a one-time link). They are excluded from analytics.
- Sign-up gate off switch: `src/lib/accountWall.ts`. Live-check kill switch: table `listing_check_settings`.

## Owner to-do (nothing here blocks an agent)

Resend API key and DNS for `updates.clinicalhours.org`, a postal address for email footers, `CRON_SECRET`; a Vercel firewall rate limit on `/mcp`; restrict the Mapbox token to the site's URLs; confirm the super-admin list; tell the SEO person about the sign-up gate and the SEO changes; decide on PR 44, the test accounts, and whether admins may read journal text.

## Update 2026-12-03 (later)

- Round 7 merged as #90, follow-up #101 merged (bdc1970). The first reliability audit is fixed in #93 to #100.
- A second audit pass is in `docs/research/2026-12-reliability-audit-second-pass.md`. **None of its batches (A to E) is built.** The two agents started on A and E hit the usage limit; E left nothing, and A left only a draft migration.
- Batch A's draft migration is on branch `wip/rel-a-accounts-migration` (`supabase/migrations/20261219000100_reliability_batch_a.sql`). It is **not applied and not reviewed**, and the `delete-account` edge function changes and app wiring it expects were never written. It deletes orphaned rows, adds foreign keys, replaces account deletion with `purge_user_account_data()`, and clears unverified passwords when Google proves an address. Read every statement and test it in a rolled-back transaction as the right role before applying. Warning: it makes `cleanup_unverified_accounts()` actually work, and that function purges every unconfirmed account older than 24 hours. It is not scheduled in `cron.job` today; keep it that way, or make it skip anyone who has ever signed in (see `docs/product/2026-12-user-flows.md`).
- Next, in this order: Batch A (accounts: C1 deletion, H1 reset lookup, H2 change password, M4/M5/M7/M8), Batch E (public copy: llms.txt counts, Privacy and Terms, Premium claims, naming), then B, C, D. One worktree and one PR per batch.
- Vercel's free plan allows 100 deployments a day and two projects build every push. When the limit is hit, merges do not deploy until it resets. Redeploy main after the reset and then redeploy the `check-listing` edge function.
- Two sessions edited the same worktree by accident on 2026-12-03. Use one branch and one worktree per agent, and never run git in `/Users/shivam/ClinicalHours` itself.
