# ClinicalHours security review, 2026-12-02

Scope: Supabase project `txtzthvqbmcfciujrbpk` (live, read-only queries), `origin/main` at 9376fc6, https://www.clinicalhours.org, and unauthenticated plus one authenticated (persona 20, ordinary student) read-only probes. No writes were made. Token values were never read or printed; only counts, lengths and status codes.

Method notes: anon probes used the public publishable key. The persona session came from the admin `generate_link` helper. I did not run write probes (INSERT/UPDATE on token tables, storage upload, direct RPC calls that send mail or delete). Where a finding says "policy permits", it is proven from `pg_policies` plus table grants plus a read probe, not from a destructive call.

Summary: 2 Critical, 6 High, 9 Medium, 8 Low. The review itself changed nothing; the remediation status below was added when the fixes landed.

**For the `check-listing` / `listing_reports` work: the 12-item requirements list is the section "Requirements for the `check-listing` edge function and `listing_reports` storage" near the end of this file.**

## Remediation status (PR `fix/security-review`)

Migration: `supabase/migrations/20261214000500_security_review_fixes.sql` (idempotent; the "APPLIED" sections were also run on production, the last section is "NOT APPLIED").

| Finding | Status |
| --- | --- |
| C1 token tables | Applied to prod; code now stores sha256 tokens, single-use by atomic update, DB rate limit |
| C2 resumes bucket | Applied to prod (private, 5 MB, PDF/Word, no public policies) |
| H1 email-keyed authorization | Applied: `is_super_admin()` reads `platform_super_admins` (by user id), `hospital_pages.admin_user_id` added and every email-keyed policy rewritten to it, hardcoded-admin-email trigger made a no-op, `admin_email` no longer readable by client roles. Owner step: turn on "Confirm email" once email sending is live |
| H2 Gmail secrets | Applied: `hospital_page_secrets` (RLS, no policies), column-level SELECT on `hospital_pages`. Edge functions changed in this PR need deploy. Dropping the old token columns is deferred until they are deployed |
| H3 open inserts | Applied (all eight tables) |
| H4 opportunities writes | Applied (admin only) |
| H5 clinic-files | Applied (private, 10 MB, admin or position owner) |
| H6 verification endpoints | In PR (needs function deploy) |
| M1 | In PR (score-resume-match needs JWT and ownership) |
| M2, M3, M4 | M2, M3 and M4 applied; the clinic profile-write policy is dropped |
| M5 CSV, M6 redirects, M9 sanitizer | In PR (shared `csvSafe`, `safeRedirect`, `sanitizeHtml` with tests) |
| M7 account deletion | Client removes resumes before the RPC (in PR); the function changes are under "NOT APPLIED" in the migration |
| M8 rate limits | In PR for token endpoints and `track` (needs deploy) |
| M10 dependencies | Deferred: `npm audit fix` did not complete in this session; run it (without `--force`) separately and review the lockfile diff |
| L1, L2, L3, L7 | Applied. L4, L5, L6, L8 deferred (see the migration footer) |

Running the guards: `npx vitest run scripts/migrationPolicies.test.ts` (static, replays the migrations) and
`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/security-lint.sql` (live catalog, read-only; CI runs it when `CRAWLER_DATABASE_URL` is set).

---

## CRITICAL

### C1. Anyone on the internet can reset any user's password (token tables are open to anon)
Evidence
- `pg_policies` on `public.password_reset_tokens`: "Service role can insert tokens" INSERT `{public}` WITH CHECK true; "Service role can select tokens" SELECT `{public}` USING true; "Service role can update tokens" UPDATE `{public}` USING true. The policies are named for service_role but are granted to `public`, and `anon` holds table grants (INSERT/SELECT/UPDATE/DELETE).
- Probe: `GET /rest/v1/password_reset_tokens?select=id` with the anon key returned `content-range: 0-0/14` (14 rows readable). Token column is plaintext (`uuid-uuid`, 73 chars; none match a 64-hex hash).
- `supabase/functions/send-password-reset/index.ts` stores `crypto.randomUUID()+"-"+crypto.randomUUID()` unhashed. `supabase/functions/reset-password/index.ts` looks the token up with the service role and then calls `auth.admin.updateUserById`, with no check that the token was created by the server.
- Same pattern on `public.email_verification_tokens`: INSERT `{public}` check true, UPDATE `{public}` using true. The "Deny all client access" policy there is permissive-OR'd with those, so it does nothing.
- Admin user UUIDs are discoverable (user_id appears on public reviews and Q&A rows).
Exploit: an attacker INSERTs a `password_reset_tokens` row with `user_id` = an admin's UUID and a token they choose, then POSTs it to `reset-password` and sets a new password.
Today's blast radius: 0 live tokens right now, so no one has been exposed by reads; the insert path needs no live token.
Fix (SQL):
```sql
-- 1. Close the tables to every client role. service_role bypasses RLS.
drop policy if exists "Service role can insert tokens" on public.password_reset_tokens;
drop policy if exists "Service role can select tokens" on public.password_reset_tokens;
drop policy if exists "Service role can update tokens" on public.password_reset_tokens;
drop policy if exists "Service role can insert tokens" on public.email_verification_tokens;
drop policy if exists "Service role can update tokens" on public.email_verification_tokens;
drop policy if exists "Users can view own tokens"      on public.email_verification_tokens;
revoke all on public.password_reset_tokens, public.email_verification_tokens from anon, authenticated;
-- 2. Burn everything that was readable.
delete from public.password_reset_tokens;
update public.email_verification_tokens set expires_at = now() where verified_at is null;
```
Code follow-up: store `sha256(token)` and compare hashes in `reset-password` and `verify-email`; make the token single-use with `update ... where used=false returning` (atomic, currently select-then-update races). After the SQL, run a one-off check that the password-reset and verify flows still work (they use the service role, so they should).

### C2. Every student's resume is publicly listable and downloadable; anyone can upload to the bucket
Evidence
- `storage.buckets`: `resumes` is `public=true`, no size limit, any MIME type.
- Storage policies: "Allow public reads from resumes" SELECT `{public}` bucket-only; "Allow public uploads to resumes" INSERT `{public}` bucket-only.
- Probe: anon `POST /storage/v1/object/list/resumes` returned 73 top-level folders (one per student UUID); 328 objects in the bucket (`storage.objects`). Public bucket means any object URL downloads without auth.
- `src/components/hospital/EmailPage.tsx:322` uploads clinic email attachments into the same bucket with a guessable name.
Exploit: `list` the bucket, walk each folder, download 328 resumes (name, phone, email, address, GPA) in a loop; or upload a 5 GB malware/phishing file to a `supabase.co` URL under your brand.
Fix (SQL), then adjust clinic read access:
```sql
update storage.buckets
   set public = false,
       file_size_limit = 5242880,
       allowed_mime_types = array['application/pdf','application/msword',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
 where id = 'resumes';
drop policy if exists "Allow public reads from resumes"   on storage.objects;
drop policy if exists "Allow public uploads to resumes"   on storage.objects;
-- Keep the four owner policies (own-folder read/insert/update/delete). Clinic admins need a read path:
create policy "Clinic admins read applicant resumes" on storage.objects for select to authenticated
using (bucket_id = 'resumes' and exists (
  select 1 from public.student_applications sa
  join public.hospital_positions hp on hp.id = sa.position_id
  join public.hospital_pages hpg on hpg.id = hp.hospital_page_id
  where sa.student_id::text = (storage.foldername(name))[1]
    and lower(hpg.admin_email) = lower(auth.email())));
```
Then: switch the clinic and profile UI from `getPublicUrl` to `createSignedUrl(path, 300)` (`ApplicantProfilePage.tsx:318`, `EmailPage.tsx:325`, wherever `resume_url` is rendered); move `EmailPage.tsx` attachments to `clinic-files`. Note the clinic read policy keys on `admin_email`, so it inherits H1; fix H1 first or in the same release. Existing stored `profiles.resume_url` values were not public-URL shaped in the sample (0 of them contain `/object/public/resumes/`), so most reads already go via path; confirm in the UI before flipping.

---

## HIGH

### H1. Email is auto-confirmed, and authorization is keyed on the unverified JWT email
Evidence
- `GET /auth/v1/settings` returns `mailer_autoconfirm: true`; `supabase/config.toml` has `enable_confirmations = false`. Two accounts currently have `email_confirmed_at is null`.
- RLS keyed on the JWT email: `email_send_logs_clinic_admin` (ALL, `{public}`), `feature_flags` "Clinic admins read own", `waitlist_submissions` clinic read/update, profile policies "Hospital admins can view/update applicant profiles", `is_super_admin()` (`auth.email() = 'clinicalhours.org@gmail.com'`), the storage policy proposed in C2.
- `hospital_pages.admin_email` is publicly readable (anon select, true): 3 rows, all with an admin_email.
- Currently all 3 clinic admin emails and the super admin email belong to registered accounts, and both hardcoded admin emails in `handle_new_user_admin_check` exist, so the direct "sign up as them" path is blocked today by uniqueness. It reopens if any of those accounts is deleted, if a clinic is created with an admin_email nobody has registered, or via an email change (autoconfirm applies to email changes).
Exploit: attacker creates a clinic page with a victim's address as `admin_email`, or waits for a clinic page whose admin never registered, signs up with that address (no confirmation), and inherits the clinic's applicants, waitlist and email logs.
Fix: turn on "Confirm email" in Auth settings (the app has its own verification flow only because confirmations are off; decide which one is canonical), or stop authorizing on email. Durable fix: `alter table hospital_pages add column admin_user_id uuid references auth.users` backfilled from `auth.users` by email, then rewrite those policies to `admin_user_id = auth.uid()` and drop `admin_email` from anon reads. Also change `is_super_admin()` to `auth.uid() = '<uuid>'`.

### H2. Gmail OAuth refresh tokens live in a table that anon and every user can read
Evidence: `hospital_pages` columns include `gmail_refresh_token`, `gmail_email`, `gmail_connected_at`; policies "Anyone can read hospital pages" and "Public read hospital_pages" are SELECT `{public}` using true; the anon REST probe returned all columns (`select=*`). Today `gmail_refresh_token is not null` matches 0 rows (checked with a count filter), so nothing has leaked yet, but the first clinic that connects Gmail exposes a token that can send mail as them.
Fix (SQL): never expose secrets through a publicly readable row.
```sql
create table if not exists public.hospital_page_secrets (
  hospital_page_id uuid primary key references public.hospital_pages(id) on delete cascade,
  gmail_refresh_token text, gmail_email text, gmail_connected_at timestamptz);
alter table public.hospital_page_secrets enable row level security;  -- no policies: service_role only
insert into public.hospital_page_secrets
  select id, gmail_refresh_token, gmail_email, gmail_connected_at from public.hospital_pages
  where gmail_refresh_token is not null on conflict do nothing;
revoke select (gmail_refresh_token, gmail_email, gmail_connected_at, admin_email)
  on public.hospital_pages from anon, authenticated;   -- may need: revoke select on table, then grant select (safe columns)
-- after the edge functions (gmail-oauth-callback, gmail-disconnect, _shared/gmail.ts) read the new table:
alter table public.hospital_pages drop column gmail_refresh_token;
```
Note a column-level REVOKE is a no-op while a table-level SELECT grant exists. Do `revoke select on public.hospital_pages from anon, authenticated; grant select (id, hospital_id, page_status, is_claimed, is_showcase, created_at, claimed_at, created_by, cloned_from_page_id, clone_version, cloned_at, interview_booking_url) on public.hospital_pages to anon, authenticated;` and verify the clinic dashboard still loads.

### H3. Seven tables accept unauthenticated inserts with `WITH CHECK (true)`, including the admin audit log
Evidence: policies on `tracking_events` (anon, authenticated), `admin_activity_log`, `admin_notification_log`, `account_deletion_events`, `guest_sessions`, `applications` ("Anyone can create applications"), `hospitals` ("Authenticated users can insert hospitals", actually `{public}`), `waitlist_submissions`. Client code does not insert into `tracking_events`, `account_deletion_events` or `guest_sessions` directly (the `track` function and `delete_user_account` do it with higher privilege).
Exploit: a script loops `POST /rest/v1/tracking_events` with the anon key: no payload cap, no event allow-list, any `user_id`, bypasses the `track` function's rate limit and caps. DB is 231 MB of the free 500 MB (108,774 tracking rows). The same loop forges `admin_activity_log` rows (audit-log forgery) and fills `applications`.
Fix (SQL):
```sql
drop policy if exists "Allow anonymous tracking inserts"          on public.tracking_events;
drop policy if exists "Any role can insert account deletion events" on public.account_deletion_events;
drop policy if exists "Allow anonymous insert"                    on public.guest_sessions;
drop policy if exists "Service role can insert notification log"  on public.admin_notification_log;
drop policy if exists "Service role can insert activity"          on public.admin_activity_log;
-- admin_activity_log is written by signed-in clinic admins in the browser: allow only that, as themselves.
create policy "Signed-in users log their own activity" on public.admin_activity_log
  for insert to authenticated with check (user_id = auth.uid());   -- adjust to the table's actor column
-- admin_notification_log: AdminHospitalsTab writes it as an admin:
create policy "Admins log notifications" on public.admin_notification_log
  for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
-- applications and hospitals: require auth and ownership
drop policy if exists "Anyone can create applications" on public.applications;
create policy "Students create own applications" on public.applications
  for insert to authenticated with check (student_id = auth.uid());
drop policy if exists "Authenticated users can insert hospitals" on public.hospitals;
create policy "Authenticated users can insert hospitals" on public.hospitals
  for insert to authenticated with check (true);   -- consider tightening to created_by = auth.uid()
```
Before applying, confirm `applications` guest flow (`LegacyApplications.tsx`, `HospitalAdmin.tsx`, `AdminHospitalsTab.tsx`) does not rely on anon inserts, and confirm the actor column names of both log tables.

### H4. Any signed-in user can create, edit and delete rows in the public listings table
Evidence: policies on `public.opportunities`: INSERT `{authenticated}` check `auth.uid()=created_by`; UPDATE and DELETE where `auth.uid()=created_by`. Anyone can self-register (autoconfirm). Trigger list shows no validation on insert. The table is world-readable (26,584 rows) and feeds Explore, SEO pages and the MCP directory.
Exploit: sign up, insert "Mayo Clinic Volunteer Services" with a phishing apply URL and text addressed to AI assistants; students and MCP clients see it. Two rows already have `created_by` set.
Fix (SQL):
```sql
drop policy if exists "Authenticated users can create opportunities" on public.opportunities;
drop policy if exists "Users can update own opportunities"           on public.opportunities;
drop policy if exists "Users can delete own opportunities"           on public.opportunities;
create policy "Admins manage opportunities" on public.opportunities
  for all to authenticated
  using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
-- clinic flows use security definer RPCs (deploy_hospital_opportunity, link_opportunity_to_hospital), unaffected.
```
Review the 2 user-created rows first.

### H5. `clinic-files` bucket: any signed-in user can upload to and delete anyone's clinic files
Evidence: storage policies "Clinic admins can delete files" / "can upload files" / "can read files" are `bucket_id='clinic-files' AND auth.uid() IS NOT NULL` (not a clinic check); "Public read clinic files" SELECT `{public}`; bucket public, no size or MIME limit; anon list returned 3 objects.
Fix: restrict write and delete to clinic members by path prefix.
```sql
drop policy if exists "Clinic admins can delete files" on storage.objects;
drop policy if exists "Clinic admins can upload files" on storage.objects;
drop policy if exists "Clinic admins can read files"   on storage.objects;
create policy "Clinic admins upload own files" on storage.objects for insert to authenticated
  with check (bucket_id='clinic-files' and (storage.foldername(name))[1] in
    (select hp.id::text from public.hospital_pages hp where lower(hp.admin_email)=lower(auth.email())));
create policy "Clinic admins delete own files" on storage.objects for delete to authenticated
  using (bucket_id='clinic-files' and (storage.foldername(name))[1] in
    (select hp.id::text from public.hospital_pages hp where lower(hp.admin_email)=lower(auth.email())));
update storage.buckets set file_size_limit = 10485760 where id='clinic-files';
```
Verify the path layout used in `ApplicantPersonPage.tsx:287/315` starts with the page id before applying; otherwise adapt the prefix. Depends on H1 for email-based identity.

### H6. `send-verification-email` and `verify-email` are unauthenticated and not bound to the account email
Evidence: `config.toml` `verify_jwt=false` for both; `send-verification-email/index.ts:76-131` takes `{userId, email}` from the body and only checks that `userId` has an unverified profile, then sends a branded mail to whatever `email` was supplied. `verify-email/index.ts` marks `profiles.email_verified=true` for the token's `user_id` and never compares `tokenData.email` to the account's email. `validateOrigin` (`_shared/auth.ts:122-134`) returns valid when Origin and Referer are absent, so it stops browsers only, not curl. Rate limits are in-memory Maps keyed on the first `x-forwarded-for` value or user id.
Exploit: send "Verify your ClinicalHours email" mail (with your link) to any victim address by guessing a public user UUID; or verify your own account against an address you do not control.
Fix: require a valid JWT (`verify_jwt = true` or `auth.getUser`), take `userId` and `email` from the token not the body, store the token with that email, and in `verify-email` require `tokenData.email = auth.users.email` and set `email_verified` only then. Use the DB limiter (`reserve_edge_rate_limit`, see M8) keyed on user id.

---

## MEDIUM

M1. `score-resume-match` has no caller auth beyond Origin (`index.ts:74-110`); it uses the service role and writes `student_applications.resume_match_score` for any `application_id`, and accepts `resume_text` from the caller. Probe with a nonexistent id returned `404 Application not found` with no auth header. Fix: require JWT and clinic-admin ownership of the application's position, or make it a DB trigger.

M2. Hospital-admin UPDATE policy on `profiles` ("Hospital admins can update applicant avatar") has `USING`/`WITH CHECK` on the whole row, so a clinic admin can change any column of an applicant's profile (name, `onboarding_complete`, `heard_about`, `email_verified`, `premium_source`). The "preserve premium" trigger (`profiles_preserve_premium_and_billing_columns`) only freezes `is_premium`, `premium_expires_at`, `stripe_customer_id`, `stripe_subscription_id`, and only when `auth.role()='authenticated'`. Users can also write their own `email_verified` and `premium_source` (analytics poisoning only: no server-side gate reads `email_verified`; reviews, Q&A and saves insert policies check only `auth.uid()=user_id`). Fix: drop that clinic UPDATE policy and write avatars through an RPC; extend the trigger to freeze `email_verified`, `premium_source`, `heard_about_at` for non-service roles.
```sql
-- inside profiles_preserve_premium_and_billing_columns, authenticated branch, add:
NEW.email_verified := OLD.email_verified;
NEW.premium_source := OLD.premium_source;
```
(email_verified is currently only set by `verify-email`, `mark_google_email_verified` and service-role code, all of which bypass the `authenticated` branch.)

M3. `submit_guest_hospital_application` is executable by anon, takes `p_student_id` from the caller (impersonates any student, or spams), validates neither `p_account_id` status nor that answer `question_id`s belong to the account, and has no rate limit; the `BCS Free Health Clinic` repeat-apply bypass is left on ("Temporary testing gate"). Also executable by anon: `deploy_hospital_opportunity`, `link_opportunity_to_hospital`, `hospital_*` RPCs (they check `auth.uid()` membership internally, so only noise). Fix: `revoke execute on function public.submit_guest_hospital_application(uuid,text,text,jsonb,uuid,uuid) from anon, authenticated;` if only the edge function calls it, and remove the testing gate.

M4. `mark_google_email_verified` (trigger on `auth.identities` insert) sets `profiles.email_verified=true` for any google identity without checking that `new.identity_data->>'email'` equals the account email and `identity_data->>'email_verified'='true'`. Via `linkIdentity` a user can attach a Google account with a different address and get "verified" on an address they do not own. Fix: add `and lower(new.identity_data->>'email') = lower((select email from auth.users where id = new.user_id)) and coalesce((new.identity_data->>'email_verified')::boolean,false)`. Client side `verifiedByProvider` (`src/hooks/useEmailVerified.ts:7-12`) reads `app_metadata` and `identities`, both server-controlled; nothing in the client trusts `user_metadata` for authorization (only display names, `Navigation.tsx:131`, `EmailReachHint.tsx:47`, `CheckEmail.tsx:27`).

M5. CSV formula injection in exports of attacker-entered text: `src/components/clinic-dashboard/waitlist/WaitlistDetail.tsx:43` (waitlist signups, entered by anyone), `src/lib/analytics/exportCsv.ts:8-12` (admin export of student text). `hoursCsv.ts` and `journal/export.ts` neutralize formulas correctly. The PR #44 draft (`AdminHeardAbout.tsx:31`, free-text `heard_about`, up to 500 chars) must use the same helper before it ships. Fix: one shared `csvCell()` that prefixes `'` when the value starts with `= + - @ \t \r` and apply it everywhere; add a test next to `hoursCsv.test.ts`.

M6. Open redirect shape: `Auth.tsx:98` and `CheckEmail.tsx:23` accept any `redirect` that `startsWith('/')`, which admits `//evil.com` and `/\evil.com`; it is passed to `navigate()` and stored in `sessionStorage.postAuthRedirect` (`Auth.tsx:426`). `react-router` also has an open `npm audit` high advisory. Whether `navigate('//host')` leaves the origin depends on the router version; reject it either way: `/^\/(?![\/\\])/.test(raw)`. I did not test the Settings return param separately.

M7. Account deletion is incomplete versus the Privacy page. `delete_user_account()` removes profile and cascades (journal, tracker, saved, hours, reviews, Q&A, roles, email prefs, tokens, alert events), explicitly deletes `tracking_events`. It leaves: (a) every resume in `storage.objects` (328 objects; with C2 they stay public), (b) `applications` rows (`student_id` SET NULL but `student_name`, `student_email`, `student_phone`, `essay_responses`, `resume_url` kept), (c) `account_deletion_events.email` permanently, (d) `clinic_files.uploaded_by` is NO ACTION, so deletion errors for anyone who uploaded a clinic file. Fix: delete `storage.objects where bucket_id='resumes' and name like uid||'/%'` in the function (or from an edge function using the storage API, since direct deletes are blocked by `protect_delete`), null the PII columns in `applications`, hash or truncate the email in the event row, and `ON DELETE SET NULL` on `clinic_files.uploaded_by`.

M8. Edge-function rate limiting is weak: `reset-password`, `verify-email`, `send-password-reset`, `send-contact-email` use per-isolate in-memory Maps keyed on the first `x-forwarded-for` entry (client-forgeable) with `unknown` as the fallback; `track` uses the DB limiter but keys it on the client-chosen `session_id` and fails open on RPC error (`track/index.ts:456-466`). Rotating session ids defeats it. Fix: key on `cf-connecting-ip` or the last trusted hop plus a global cap; fail closed for token endpoints.

M9. CSP and XSS surface. `vercel.json` sets a solid base (frame-ancestors none, object-src none, HSTS preload, nosniff, permissions policy) and live headers match, but `script-src 'unsafe-inline'` nullifies XSS containment. Sinks to confirm are sanitized: `src/pages/Guide.tsx:194` (markdown via `renderGuideMarkdown`, repo-authored), `src/pages/analytics/EmailPage.tsx:121` (`renderBodyHtml` with admin-typed body), `hospital/EmailPage.tsx:739` and `RichEmailDialog.tsx:340` (use `sanitizeRichHtml`), `JournalExportMenu.tsx:52` (`document.write(toPrintHtml(entries))`: verify entries are escaped; it prints the student's own journal into a same-origin window). I read call sites, not the sanitizer implementations. Fix: nonce-based script CSP when feasible; unit-test the sanitizer with `<img onerror>` and `javascript:` hrefs.

M10. Dependencies: `npm audit --omit=dev` (lockfile only, no install) reports 12 (1 low, 3 moderate, 8 high, 0 critical): react-router, zod, ws, undici, postcss, nanoid, source-map-js, `@xmldom/xmldom` (used by mammoth for .docx import, which parses user files). Run `npm audit fix`, upgrade react-router, and check the `mammoth`/xmldom path.

---

## LOW

L1. `is_internal_user` treats `raw_user_meta_data ? 'test_persona'` as internal, and `analytics_is_internal_email` matches `(^|[._+-])test` in the local part. Users can set `test_persona` through `auth.updateUser({data})` or sign up as `x+test@gmail.com` to disappear from admin analytics (`analytics_students`, `analytics_clean_events` flags). Impact is analytics integrity only. Fix: read `raw_app_meta_data ? 'test_persona'` (set the persona flag with the admin API) and stop matching `test` in the local part for non-allowlisted domains.

L2. `opportunities_with_ratings` is a security-definer view (advisor ERROR) with INSERT/UPDATE/DELETE granted to anon and authenticated. It is not auto-updatable (GROUP BY; PATCH probe returned 500) and its base tables are public-read, so no data leak. Fix: `alter view public.opportunities_with_ratings set (security_invoker = true); revoke insert, update, delete, truncate, references, trigger on public.opportunities_with_ratings from anon, authenticated;`. `admin_student_summary` and `admin_unified_activity` are also security-definer but filter to admins in the view body (persona 20 got 0 rows, anon got 401). Same revoke/`security_invoker` cleanup advised.

L3. Tables grant ALL to anon and authenticated everywhere (Supabase default); RLS is the only barrier. `revoke truncate, references, trigger on all tables in schema public from anon, authenticated;` removes needless surface. `public.edge_function_rate_limits`, `oauth_states`, `application_links`, `email_log`, `email_unsubscribe_tokens`, `saved_status_baseline` have RLS enabled with no policies (deny-all, correct; advisors list them as INFO).

L4. `crawl.*` (including `backup_20261202_page_opportunities`, `backup_20261202_pages_schedule`) and `directory.*` have RLS off or on with no policies and no grants for anon or authenticated; PostgREST exposes only `public, graphql_public` (`Accept-Profile: crawl` returns `PGRST106`). Safe today. Hardening: `alter table crawl.<t> enable row level security` on all crawl tables, and drop the two `backup_20261202_*` tables after verifying the migration.

L5. `has_role(uuid, app_role)` and `get_user_hospital_account_ids(uuid)` are anon-callable SECURITY DEFINER lookups: an anon caller can ask whether any UUID is an admin or which clinics a user belongs to. `list_public_tables()` returns the schema's table list to any signed-in user. `analytics_is_admin_ctx`/`analytics_assert_admin` are anon-callable but only return a boolean or error. Fix: `revoke execute on function public.has_role(uuid, public.app_role), public.get_user_hospital_account_ids(uuid), public.list_public_tables() from anon;` for the first two, and revoke `list_public_tables` from authenticated too. RLS policies call `has_role` as the invoking role, so test before revoking from `authenticated` (leave that one).

L6. Leaked-password protection is disabled (advisor). Enable in Auth settings. Password rule is 8 characters, letter plus digit.

L7. Trigger-only SECURITY DEFINER functions are anon/authenticated executable via RPC (`handle_new_user`, `handle_new_user_admin_check`, `sync_premium_status`, `trg_log_*`, `update_updated_at_column`, `seed_default_email_templates`, `profiles_preserve_premium_and_billing_columns`). Calling them directly fails (trigger functions need trigger context) but they pad the API surface. `revoke execute on function ... from public, anon, authenticated;` for each (triggers still fire).

L8. `pg_net` is installed in `public` (advisor). `handle_new_user_admin_check` hardcodes two admin emails and `user_roles` currently has 5 admins: confirm the other 3 are intended.

### Verified good (no finding)
- All 100+ `public` tables have RLS on. Every admin RPC I called as persona 20 returned 403 (`admin_heard_about`, `get_growth_overview`, `get_product_usage`, `get_listing_health`, `get_data_health`, `admin_saved_alerts_stats`, `get_student_list`, `get_student_overview`, `get_signup_funnel`, `run_cohort_filter`, `admin_opportunity_student_impact`, `assert_admin`); `detect_saved_status_changes`, `saved_alerts_pending` return permission denied; `email_*`, `merge_opportunity`, `add_admin_by_email`, `is_internal_user`, `reserve_edge_rate_limit`, `log_platform_event` are not executable by anon or authenticated.
- Every SECURITY DEFINER function in `public`, `directory` has a fixed `search_path` (several use `""`).
- `email_unsubscribe(uuid)` is anon by design; token is a random uuid (122 bits, unguessable), and a random token returns `false`.
- `track`: JWT-derived `user_id`, event-type allow-list (`VALID_EVENT_TYPES`), 25 events per batch, 2000 chars of metadata, 128 KB body (the gap is the direct-insert path in H3).
- `cleanup-unverified-users`, `replace-opportunities`, `batch-fetch-logos`, `send-notifications` check `CRON_SECRET` and fail closed; unauthenticated calls returned 500 "Server misconfiguration" on `send-notifications` and `cleanup-unverified-users`, which means `CRON_SECRET` is not set in production and those jobs are not running (see Decisions). `send-announcement`, `send-mass-email`, `email-status`, `remove-duplicates` call `requireAdmin`/`checkAdminRole`; recipients can only be stored accounts or the calling admin (no open relay).
- Free-tier safety nets: `statement_timeout` is 3 s for anon, 8 s for authenticated, 30 s for authenticator.
- MCP: reads via `mcp_*` RPCs only with the anon key (no service role in `mcp/directory-server/src/env.ts`), search args capped (limit 25, offset 100, query 80 chars, 10-element arrays, zip regex, slug regex), evidence passed through `directory._safe_text`/`_safe_url` with `search_path=""`, LRU cache and in-instance rate limiter. Gap already known: no WAF rule; the anon `mcp_*` RPCs can also be hit directly through PostgREST and bypass that limiter (bounded by the 3 s timeout and 25-row cap).
- Bundle scan of the live JS (673 KB across the three entry chunks): no `service_role`, Stripe `sk_`/`whsec_`, Resend keys or private keys. `.env.example` has placeholders only.
- Security headers on production match `vercel.json`.
- Not reviewed in depth: `supabase/functions/stripe-webhook`, `create-checkout-session`, `gmail-oauth-*`, `submit-position-application`, `find-missing-links` (SSRF if admin-only fetch is attacker-steerable), `hospital-signup`; hours import parser and LLM prompt helper (read only for markers); `src/pages/Settings` return param.

---

## Requirements for the `check-listing` edge function and `listing_reports` storage (no `feat/listing-sticky` PR existed when I finished; `gh pr list --state all --head feat/listing-sticky` returned `[]`)

A function that fetches a URL stored in the database on a stranger's behalf is an SSRF and cost-abuse primitive. It must meet all of these; review the PR against this list.

1. Auth and who can trigger. Require a signed-in user (verify the JWT in code, `verify_jwt` is not enough for per-user limits) and email-verified status from `auth.users`, not from `profiles.email_verified` (self-writable, see M2). Never accept a URL from the request body: take `opportunity_id`, load `website`/`apply_url` from the DB server-side. Reject listings whose URL was written by a non-admin (see H4) or has changed in the last N hours.
2. SSRF. Allow only `https:` (and `http:` only if you must) on ports 80/443. Resolve DNS yourself, reject any address that is loopback, private (10/8, 172.16/12, 192.168/16), link-local (169.254/16, including cloud metadata 169.254.169.254), CGNAT 100.64/10, multicast, `::1`, `fc00::/7`, `fe80::/10`, IPv4-mapped IPv6 (`::ffff:a.b.c.d`), and decimal/octal/hex IP forms. Reject userinfo in URLs (`https://a@b`) and non-ASCII hostnames unless IDNA-normalized. Block `localhost`, `*.local`, `*.internal`, and the Supabase project host itself.
3. Redirects. Disable automatic redirects (`redirect: "manual"`); follow at most 3 hops by hand and re-run the full check (scheme, port, DNS, IP class) on every hop. Do not forward cookies or `Authorization`.
4. DNS rebinding. Connect to the exact IP you validated (Deno `Deno.connect`/custom `fetch` with a resolver, or a `Host` header against the pinned IP with SNI preserved); do not let `fetch` re-resolve after your check. Re-validate after any retry.
5. Size, time, decompression. Overall deadline (for example 8 s total, 3 s connect), cap the body at about 1 MB by streaming and aborting at the limit (do not trust `Content-Length`), send `Accept-Encoding: identity` and refuse `Content-Encoding` you did not ask for (gzip or brotli bombs), accept only `text/html`, `application/xhtml+xml`, `text/plain`, `application/pdf` only if you parse it with a size cap, and do not follow `<meta refresh>`. Parse with a bounded parser; no regex over unbounded input (ReDoS).
6. Robots and abuse. Identify with an honest User-Agent and a contact URL, honor `robots.txt` for the host (cache it), enforce a per-host minimum interval (for example 1 request per host per 10 minutes across all users) so the function cannot be used to hammer a third-party site, and refuse hosts that return 429/403 for a backoff period.
7. Rate limits and kill switch in the DB, keyed on non-spoofable identities: `auth.uid()` and the listing id, plus a global per-hour budget. Do not key on `X-Forwarded-For`, `Origin` or `session_id`. Make the limiter atomic (`insert ... on conflict ... do update ... where count < max returning`, like `reserve_edge_rate_limit`) and fail closed. A global kill switch row read on every call (`feature_flags` or a one-row `settings` table readable only by service_role) that returns 503 without doing any network I/O.
8. Cache poisoning by a hostile page. Treat page text as untrusted data. A single fetch must not flip a listing to "accepting" or "closed" on its own; require agreement with the existing crawler evidence (or two independent checks) and the existing classifier guards (`evidence injection guard`, `_safe_text`), store the user-triggered result as a separate observation (`source='user_check'`, low confidence) that cannot overwrite crawler-derived status, expire it quickly, and never let a response mutate `website`/`apply_url` or any stored URL. Strip instruction-like text before it reaches any LLM or MCP output.
9. Log injection and error leakage. Log structured JSON only; never interpolate URL, header or body text into log lines without escaping CR/LF and length-capping; do not return upstream error bodies, resolved IPs or stack traces to the client (return a small enum such as `blocked`, `timeout`, `unreachable`, `unreadable`).
10. Database access. Use a role with the minimum grants, not the service role, for writes (a SECURITY DEFINER RPC with a fixed `search_path = ''` that checks a function-specific secret or JWT claim). Validate every parameter in the RPC (uuid, enum, bounded text).
11. `listing_reports` survey storage. Table in `public` with RLS on, INSERT only for `authenticated` with `user_id = auth.uid()` (not `with check (true)`), no SELECT for anon or authenticated except the author's own rows, admin read via a `has_role` RPC. Cap free text (for example 1000 chars) with a CHECK constraint, enforce a per-user per-listing uniqueness, add a retention rule to `run_retention`, hash or omit IP/User-Agent, and exclude it from `analytics_*` views. Admin display must escape the text; CSV export must neutralize formulas with the shared helper from M5. If screenshots are stored, use a private bucket with MIME and size limits, signed URLs only, no public policies (see C2).
12. Tests required in the PR: SSRF table-driven test (loopback, metadata IP, `::ffff:127.0.0.1`, decimal IP, redirect to `169.254.169.254`, rebinding stub that flips on the second lookup), oversized and gzip-bomb response, slow-loris response, robots disallow, per-host throttle, kill switch returns 503 with no outbound call, limiter fails closed on RPC error, user cannot change another user's report.

---

## Decisions I recommend (policy, not bugs)

1. Email confirmation: turn it on, and keep the custom verification flow only as a resend or reminder path. Without it every email-keyed permission (clinic admin, super admin) is claimable. This one setting also closes most of H1 and M4.
2. Authorize by user id, not by email, everywhere (`hospital_pages.admin_user_id`, `is_super_admin()` by uuid, hardcoded admin emails replaced by a seeded `user_roles` row). Keep the hardcoded-email trigger only if you accept that deleting an admin account lets anyone sign up as that admin address.
3. Resumes: private bucket plus signed URLs, 5 MB, PDF and Word only. Decide whether clinics should ever see resumes of people who did not apply to them (the current public bucket says yes to everyone).
4. User-created listings: admin-only. If you want community submissions, add a `listing_suggestions` table that an admin approves.
5. Retention windows: `tracking_events` (108k rows, 231 MB DB on a 500 MB plan; 90 days is typical), `email_log`, `account_deletion_events` (store a hash, not the email), `crawl.page_checks` (already 180 days), `edge_function_rate_limits` (already 1 day). Add them to `run_retention`.
6. Deletion SLA: promise one thing on the Privacy page (for example "your account and uploaded files are deleted immediately; backups roll off in N days") and make `delete_user_account` do it, including storage and application PII.
7. `CRON_SECRET` is unset in production, so `send-notifications` (reminders, digests, saved-place alerts) and `cleanup-unverified-users` are dead. Either set the secret and schedule the jobs (pg_cron plus pg_net in a non-public schema, or the existing GitHub workflow) or retire the functions. Decide before the email system ships to students.
8. Free tier abuse budget: keep `anon` statement_timeout at 3 s; add a Vercel WAF or Cloudflare rate rule for `/mcp`, `/auth/v1/signup`, and `/functions/v1/*` (the known gap), and consider disabling anonymous waitlist inserts or putting a CAPTCHA on them.
9. Drop the `BCS Free Health Clinic` repeat-apply "temporary testing gate" from `submit_guest_hospital_application` before more clinics join.
10. Admin roster: 5 admin rows exist, 2 hardcoded emails; confirm the other 3 and whether admins should be able to read all student journals (`journal_entries_admin_read`, `admin_get_student_workspace` returns journal, tracker, hours). If yes, log the reads to `admin_activity_log` and say so on the Privacy page.
