# Brief: security follow-ups

Summary:
1. A security review on 2026-12-02 found 2 critical, 6 high, 9 medium and 8 low issues.
2. The critical and high ones are fixed (PR #78, migration `20261214000500_security_review_fixes.sql`).
3. Remaining: some function deploys, dependency audit, deferred mediums and lows, and owner-only steps.
4. A hard data wall would break prerender and MCP, so it is not recommended.
5. Source: `docs/security/2026-12-security-review.md` (read its "Remediation status" table first).

## Goal

Close the remaining items and keep the guards that stop a repeat.

## Why now

Student resumes and email addresses live in this database. Two of the findings (open password-reset tokens, a public resumes bucket) were severe. The fixes are applied, but several parts only take effect after function deploys or owner actions.

## What was fixed (see the review for detail)

- C1 password-reset and verification token tables closed; tokens stored as sha256, single-use.
- C2 `resumes` bucket made private, size and type limited.
- H1 authorization no longer keyed on email: `is_super_admin()` reads `platform_super_admins`; `hospital_pages.admin_user_id` added.
- H2 Gmail secrets moved to `hospital_page_secrets`; H3 open inserts closed (eight tables); H4 `opportunities` writes admin only; H5 `clinic-files` private; H6 verification endpoints (in PR).
- Guards: `scripts/migrationPolicies.test.ts` (static) and `scripts/security-lint.sql` (live catalog, read-only; CI runs it when `CRAWLER_DATABASE_URL` is set).

## What remains

1. **Function deploys.** Changes for H2, H6, M1, M8 are merged but not live until `supabase functions deploy <name>`. Verify which are deployed (`supabase functions list`) and deploy the rest.
2. **Drop old Gmail token columns** on `hospital_pages` only after the new functions are deployed and checked.
3. **Dependencies (M10).** `npm audit fix` without `--force` in its own PR; check react-router, zod, ws, undici, `@xmldom/xmldom`.
4. **Not applied (needs a signed-in test or a decision):** M7 delete-account anonymisation (see the "NOT APPLIED" section of the migration), L5 revoking anon execute on `has_role` and `get_user_hospital_account_ids` (can turn anon reads into errors; test each policy).
5. **Deferred lows:** L4, L5, L6, L8.
6. **`CRON_SECRET` is unset.** Needed for scheduled functions. Owner sets it with `supabase secrets set`.
7. **Confirm `platform_super_admins`** lists exactly the right people. Owner.
8. **Turn on Supabase "Confirm email"** once email is live (owner; see `email-go-live.md`).
9. **WAF rate limit on `/mcp`.** The Vercel connector was denied access to the firewall. Owner: Vercel project `clinical-hours` > Firewall > rule path equals `/mcp`, rate limit 60 s window, 120 per IP, then Publish (written in `docs/crawler/status-2026-12.md`).
10. **Mapbox token** has no URL restriction. Owner restricts it to clinicalhours.org.
11. **DNS rebinding in `check-listing`** (from session notes, unverified in code). The function fetches student-triggered URLs. SSRF protections exist, but a DNS rebinding window between resolve and fetch remains. Mitigation: resolve once and connect to the resolved IP, or fetch through a fixed egress. Residual risk is low while live checks are capped and have a kill switch (`listing_check_settings`).
12. **`CRAWLER_CONTACT`** shows in public GitHub Actions logs; use a role address.

## A hard data wall

The owner once asked for a wall. UI gating does not stop API calls, and the public directory is readable with the anon key. Restricting it means RLS and grant changes that break the prerender (`scripts/prerender-seo.ts` reads with the anon key), the MCP connector, the embed widget's static JSON, `llms-full.txt` and sitemaps. It also conflicts with organic search. Recommended instead: rate limits on `get_opportunities_by_distance` and the listing status RPC for anonymous callers. Full analysis: `docs/product/2026-12-account-wall.md`, last section.

## Hypotheses to test

- Any RPC callable by `anon` with side effects or heavy cost is a target. Re-run `scripts/security-lint.sql` after each migration.
- Edge functions that run with the service role and accept user input are the next riskiest class.

## First steps

1. Run `npx vitest run scripts/migrationPolicies.test.ts` and, if you have a read-only URL, the security-lint SQL.
2. List deployed functions and diff against the repo; deploy what is missing with the owner's yes.
3. Open the dependency PR.
4. Test M7 and L5 as an authenticated student on a test account, in a rolled-back transaction (`scripts/run-sql-test-rolled-back.py`).

## Files

`docs/security/2026-12-security-review.md`, `supabase/migrations/20261214000500_security_review_fixes.sql`, `scripts/security-lint.sql`, `scripts/migrationPolicies.test.ts`, `supabase/functions/check-listing/`, `supabase/functions/_shared/`.

## Definition of done

Each item above is fixed, or marked accepted risk with a reason in the review's remediation table. `docs/HANDOFF.md` updated.

## Constraints

Test every DB change as an authenticated role, not only as owner. Never trust `user_metadata` for authorization. No secrets in docs or logs. Do not run write probes against production data.

## What NOT to do

Do not apply the "NOT APPLIED" SQL blindly. Do not weaken RLS to make a test pass. Do not publish exploit details outside the repo.
