# Brief: tech debt and cleanup

Summary:
1. The repo carries a lot of dormant hospital and partner-clinic code, about 60 edge functions (few are live student paths), and dozens of stale branches and local agent worktrees.
2. Nothing here is urgent, but it slows every new agent down and raises the attack surface.
3. This brief lists what to remove or fix, with a recommendation each.
4. Nothing in the list has been deleted. Every deletion needs the owner's yes.
5. Do the cleanup in small PRs, one area each.

## Goal

A smaller, clearer repo and deployment, with no change to what students see.

## Why now

Fresh agent sessions read the repo. Dead code costs tokens and invites mistakes (a legacy email function could send from the wrong domain). The partner-clinic model was dropped (`docs/product/2026-12-stickiness-decisions.md`, Decision 4).

## What we know

### Edge functions (62 directories in `supabase/functions/`)

Classification is by name, a grep for `functions.invoke(...)` and `functions/v1/...` in `src`, `api`, `scripts`, and the repo docs. Verify each before deleting (also check cron jobs and `vercel.json`). Deleting a function in the repo does not undeploy it: run `supabase functions delete <name>`.

- **Live student or platform paths (keep):** `track`, `check-listing`, `csrf-token`, `auth-cookie`, `logout`, `restore-session`, `verify-email`, `send-verification-email`, `send-password-reset`, `reset-password`, `send-contact-email`, `generate-amcas-description`, `generate-application-summary`, `find-application-link`, `student-analytics`, `admin-get-users`, `admin-get-user-profile`, `cleanup-unverified-users` (guarded by PR #49), `metric-snapshot-recompute`, `_shared`.
- **Email system (keep, not yet live):** `send-announcement`, `send-notifications`, `email-unsubscribe`, `email-status`.
- **Premium (untested since March, quiet):** `create-checkout-session`, `cancel-subscription`, `stripe-webhook`.
- **Admin utilities (keep until replaced):** `admin-chat`, `approve-agent-action`, `fix-coordinates`, `fix-missing-states`, `find-missing-links`, `batch-fetch-logos`, `fetch-logo`, `remove-duplicates`, `hospital-duplicates`, `import-csv-hospitals`, `import-hospitals`, `import-texas-hospitals`, `replace-opportunities`.
- **Dormant hospital and partner-clinic side (candidates to remove):** `hospital-signup`, `hospital-review`, `create-hospital-page`, `ensure-hospital-page`, `clone-hospital-template`, `create-position`, `update-position`, `submit-position-application`, `send-position-interview-invites`, `send-hospital-applicant-email`, `send-clinic-bulk-email`, `notify-application-status`, `update-application-status`, `gmail-oauth-initiate`, `gmail-oauth-callback`, `gmail-disconnect`, `bcs-email-autoresponder`, `calendly-webhook`, `score-resume-match`.
- **Legacy email (remove after the new path is proven):** `send-mass-email` (superseded by `send-announcement`), `send-reminders` (returns 410 now), `send-approved-campaign` (sends from `noreply@clinicalhours.com`, a `.com` address, likely wrong).
- `send-mass-email` is still called from the admin Tools tab; `send-reminders` has no UI that writes reminders.
- Already deleted: `mcp-server`, `mcp-server-selftest` (deployed outside the repo, removed 2026-12-02).

### Dependencies

- `npm audit` (lockfile only) reported 12 issues (8 high): react-router, zod, ws, undici, postcss, nanoid, source-map-js, `@xmldom/xmldom` (used by `mammoth` for .docx import) (`docs/security/2026-12-security-review.md`, M10).
- `npm audit fix` hung in that session. Run it without `--force`, review the lockfile diff, run tests and build.
- zod is on 3.x; a zod 4 major is breaking. Do not take it blindly.

### Lint

About 44 pre-existing ESLint errors (mostly `no-explicit-any`). CI runs lint with `continue-on-error`. Fix in passes, then make lint blocking.

### Git

- `git branch -r --no-merged origin/main` lists 58 remote branches on 2026-12-02. Most are squash-merged PRs that git cannot see as merged. Keep: `feat/ask-existing-heard-about` (PR #44, on hold), `feat/seo-strategy` (in flight), `fix/r7` if pushed. Recommend deleting the rest after confirming each PR is merged or closed with `gh pr list --state all`. Examples: `feat/account-wall`, `feat/admin-student-360`, `feat/aeo-crawler-mcp`, `fix/r2-explore` (closed unmerged), `claude/sleepy-swartz`, `claude/fix-guest-tracking-ic8vd`, `integ/r2`, and the `fix/r*` and `feat/*` branches of PRs 42 to 86.
- Delete with `git push origin --delete <branch>` only when the owner says so. Enable "Automatically delete head branches" in GitHub settings.
- `.claude/worktrees/*`: about 44 local agent worktree directories, each with its own `node_modules`. Recommend `git worktree prune`, then removing the directories of finished agents (never the current one). Check `git worktree list` first and make sure none has unpushed work.

### Infra and config

- Two Vercel projects for one site: `clinical-hours` serves www; `clinicalhours` is a second project in the team (session notes). Decide which to keep and remove or disconnect the other, so one push does not build twice.
- `VITE_MAPBOX_PUBLIC_TOKEN` is stored as Sensitive in Vercel (session notes; Sensitive vars cannot be read back, so replacing the token means re-entering it). The Mapbox token has no URL restriction: restrict it to clinicalhours.org (owner action).
- Test accounts `ch-persona-*` (about 19) should be deleted when testing ends. Owner decision.
- Premium flow untested since March (no checkout started). Either test it once or hide it.
- README mentions the old hospital ecosystem. Rewritten in this PR.
- Duplicate migration prefix: two files start with `20261212000100`. Already applied; leave, but never repeat.

## Hypotheses

Removing the dormant hospital side shrinks the type surface and review burden with no student impact. The main risk is a hidden caller (a cron job, an email link, the admin UI).

## First steps

1. For each candidate function, grep the repo and `cron.job` for callers. Write the result in the PR.
2. Remove the hospital-side admin UI surfaces first, then the functions, in separate PRs.
3. Run `npm audit fix` in its own PR with the lockfile diff reviewed.
4. Propose the branch and worktree deletion lists to the owner; do not delete.

## Files

`supabase/functions/`, `supabase/config.toml`, `src/pages/HospitalAdmin.tsx`, `src/components/hospital/`, `src/components/clinic-dashboard/`, `package.json`, `.github/workflows/ci.yml`, `README.md`.

## Definition of done

Each removal PR: tests and build green, callers listed, functions undeployed after merge (with the owner's yes), `docs/HANDOFF.md` updated.

## Constraints

No DB table drops without a backup and the owner's yes. Migrations idempotent. Keep `student_applications` and any table with student data.

## What NOT to do

Do not delete branches, worktrees, accounts or Vercel projects yourself. Do not run `npm audit fix --force`. Do not remove Premium code while a Stripe webhook is deployed.
