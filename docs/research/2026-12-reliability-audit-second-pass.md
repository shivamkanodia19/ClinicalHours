# Reliability, consistency and usability audit, December 2026

> **Status note (2026-12-03).** This is a second, independent audit pass (six finder lenses, then a skeptical verifier). It overlaps with `2026-12-reliability-audit.md`, which is being fixed in PRs #93 to #100, but it also found items that file does not have, including one critical.
>
> **Being fixed now, from this file:** Batch A (accounts: account deletion that works, password-reset lookup beyond 1,000 users, change password, request timeout) on branch `fix/rel-a-accounts`, and Batch E (public copy: live counts in llms.txt, Privacy and Terms, naming) on branch `fix/rel-e-public-copy`.
>
> **Not started, for the next agent:** Batches B, C and D below. Before building, drop anything already fixed by #93 to #101. Likely still open after those merge: M9 (editing a weekly shift rewrites past weeks), M11 (hours rounding differs between screen and export), M12 (application kit vs journal), M13 (guest hours migration fails silently), M17 (state filter drops about 3,000 listings), M18 ("Houston, Texas" vs "Houston TX"), M19 (559 suppressed listings still shown), M20 (no status filter or sort in Explore), M21 (a first check sends a false "opened" alert), saved places never crawled so alerts cannot fire, nothing watching pg_cron, and the email go-live checklist corrections.


Scope: code on origin/main of ClinicalHours-student, live Supabase project (read-only SQL), and a few signed-out page loads of clinicalhours.org. Six lenses: data-integrity, auth-session, states-and-errors, consistency, mobile-a11y-perf, directory-and-alerts. Every confirmed finding was re-checked by a reviewer. Anything not re-checked is marked "unverified". Round 7 persona items, the admin student-profile page, the intent-based sign-up gate and the SEO content pass are excluded.

IDs: C = critical, H = high, M = medium, L = confirmed low. Batches are A to E (section 2).

---

## 1. Read this first

- **One urgent item today: account deletion cannot succeed (C1).** The live function `delete_user_account` calls `auth.delete_user`, which does not exist, so the RPC always fails and rolls back. Settings.tsx removes the student's resume files before calling it, so a student who tries to delete loses their resumes and keeps their account. The Privacy page promises deletion. Until the real fix ships, move the resume cleanup in Settings.tsx to run only after a successful delete (small change, stops the data loss).
- **Password recovery is weak for 31% of accounts.** 344 of 1,123 accounts are email-only. Settings has no change-password, the reset flow shows a "paused" message, and the reset lookup only scans the first 1,000 users (H1, H2). Not urgent while nobody is forgetting passwords at scale, but any student who does is locked out with their hours. Whether the reset form is reachable while the paused copy shows is unverified.
- **Public numbers and contact details disagree with reality (H3, H4, H5).** llms.txt says 58 accepting and 87 opening soon, the live data says 6 and 11. Privacy and Terms point to a support address the code says has no inbox. The dashboard promises "school list tools" that do not exist. These are cheap copy fixes that protect trust.
- **Most other findings are quiet failure states, not bugs in the happy path.** A failed request is shown as "No reviews yet", "Nothing tracked yet", "Not confirmed", or an empty saved set, and nothing in the client has a request timeout. The pattern repeats across Tracker, Journal, Dashboard, shifts, reviews, status and alerts. Fixing it once with a shared error state and a fetch timeout (A7, B5, C4) removes a whole class of "the app lost my data" scares.
- **Do not turn on "Confirm email" or send any email yet.** The Confirm-email switch breaks sign-up (M7). Email go-live would skip 108 students whose `email_verified` is false, mail first-check results as "opened" alerts, and the go-live plan has stale secret instructions (M18, M19, M20). Also answering the owner's question: the one "social media" answer in "How did you hear about us" came from one student, Aaliyah Edwards (profile id c485e5ab-9f78-44c4-ab89-3529291b87a1), who signed up 2026-12-02 23:28 UTC and answered at 23:29. The optional "Which one?" detail was left blank, so the platform is unknown. It is not a feedback row.

---

## 2. Confirmed findings

### Fix batches (parallel, disjoint files)

| Batch | Area | Files and areas it owns | Findings |
|---|---|---|---|
| A | Auth, account, session shell | src/pages/Auth.tsx, Settings.tsx, CheckEmail.tsx, src/hooks/useAuth.tsx, useEmailVerified.ts, useEmailPreferences.ts, EmailPreferences.tsx, src/integrations/supabase/client.ts, authCookie.ts, clientLogic.ts, StudentOnlyRoute.tsx, useHospitalMember.ts, App.tsx (QueryClient defaults only), supabase/functions/send-password-reset, new migrations for delete_user_account and orphan cleanup | C1, H1, H2, M1 to M8, L1, L2, L3 |
| B | Student data: hours, shifts, journal, tracker, dashboard | src/components/shifts/*, src/lib/shiftSchedules.ts, pendingShifts.ts, src/components/journal/useJournal.ts, src/pages/Journal.tsx, src/components/tracker/*, src/lib/tracker/rows.ts, src/components/dashboard/* (including goals.ts), src/pages/Dashboard.tsx, HourTracker.tsx, LogHoursDialog.tsx, src/lib/guestMigration.ts, applicationSummary.ts, hoursCsv.ts, src/pages/ApplicationKit.tsx, hours CHECK migration | H5 (Dashboard.tsx line), M9 to M13, L4 to L14 |
| C | Explore, listing, map, directory data | src/components/opportunities/*, src/pages/Opportunities.tsx, OpportunityDetail.tsx, ReviewsList.tsx, QASection.tsx, src/components/ImmersiveMap.tsx, src/components/stickiness/data.ts, savedAlerts.ts, useSavedOpportunities.ts, migrations touching opportunities_with_ratings and get_opportunities_by_distance | M14 to M20 area items, L15 to L18 |
| D | Alerts, jobs, email readiness, crawler and ops | supabase migrations for saved_status_transition, heartbeat RPC and run_retention, supabase/functions/_shared/email/*, send-notifications, .github/workflows/*, crawler/*, docs/product/2026-12-email-plan.md, scripts/directory/* | M21 to M24, L19, L20 |
| E | Public copy, legal pages, shared UI and mobile polish | src/pages/Privacy.tsx, Terms.tsx, Home.tsx, Contact.tsx, Premium.tsx, PremiumPurchase.tsx, ClinicalHoursTrackerLanding.tsx, public/llms.txt, scripts/prerender-seo.ts, src/components/marketing/topStates.ts, SearchDemo.tsx, src/components/ui/command.tsx, dialog.tsx, sheet.tsx, sonner.tsx, toast.tsx, CityAutocomplete.tsx, Navigation.tsx (tour attribute only), tourSteps.ts, tour.test.ts, Footer.tsx, CommandPalette.tsx, ApplicantReviewPanel and other hospital views (clinical_hours label) | H3 to H5 (copy), M25 to M28, L21 to L26 |

Overlap rules: Dashboard.tsx belongs to B, including the "school list tools" line (H5). OpportunityDetail.tsx belongs to C, including the meta description that promises reviews (L24). Auth.tsx and guestMigration.ts are split: A owns Auth.tsx, B owns guestMigration.ts (A only keeps the existing `void migrateGuestDataToUser` calls). Use distinct migration timestamps per batch. Dashboard error-state items (L9) fold into the round 7 fix PR.

---

### Critical

**C1. Account deletion can never succeed.** Batch A. Lens: data-integrity. Effort: M.
- Scenario: a student clicks Delete account, sees "Failed to delete account. Please contact support", and their resume files were already removed.
- Evidence: live `pg_get_functiondef('public.delete_user_account')` ends with `perform auth.delete_user(v_user_id)`. `to_regprocedure('auth.delete_user(uuid)')` is null and `pg_proc` has 0 functions named delete_user, so the RPC raises at run time and the transaction rolls back. `account_deletion_events` has 0 rows across 1,123 profiles. Settings.tsx:88-96 deletes resume objects, then calls the RPC at line 98. Migration 20261214000500_security_review_fixes.sql only mentions the resume cleanup in a comment. The same dead call is in 20260316120000:39 and 20260318090000_account_deletion_events.sql:77 (cleanup_unverified_accounts).
- Fix: migration replacing the last line with `delete from auth.users where id = v_user_id;` (SECURITY DEFINER, auth FKs cascade), same for cleanup_unverified_accounts. Or move deletion to an edge function using auth.admin.deleteUser, like cleanup-unverified-users. In Settings.tsx remove resume objects only after the delete succeeds. Add a test that creates a throwaway user and runs the RPC. Interim: reorder Settings.tsx today.

### High

**H1. Password-reset lookup scans only the first 1,000 users.** Batch A. Lens: auth-session. Effort: S.
- Scenario: a student outside the first 1,000 enters their address, sees "If an account exists, we've sent a link", and nothing arrives.
- Evidence: send-password-reset/index.ts:154-166 calls `listUsers({perPage:1})` (pointless) then `listUsers({perPage:1000})` (page 1 only) and `.find()` by email. A miss returns the same success response. `auth.users` = 1,123, so at least 123 accounts are outside the window and the number grows daily. Auth.tsx:722 invokes this function. Which end of the list is cut depends on GoTrue ordering (unverified). `password_reset_tokens` has 0 rows ever. Whether the email provider is configured in production was not checked.
- Fix: look the user up directly with a service-role RPC `select id from auth.users where lower(email)=lower($1)`, or paginate until found. Remove the first listUsers call. Keep the constant success response. Test with more than 1,000 users.

**H2. Email-only students cannot recover or change a password.** Batch A. Lens: auth-session. Effort: M.
- Scenario: a student forgets the password, taps Forgot password, is told reset is paused, and has no way back to their hours.
- Evidence: Auth.tsx:797-805 and clientLogic.ts:42 `RESET_PAUSED_COPY` ("use Google or write to us"). `git grep updateUser|linkIdentity origin/main -- src` returns nothing, so Settings has no change-password and no "add Google". 344 of 1,123 accounts (31%) are email-provider. No documented owner-run reset exists. Severity drops if email goes live soon.
- Fix: make the paused copy a mailto with the typed address prefilled, plus a written owner-run reset procedure. Add Settings "Change password" via `updateUser`. Treat `linkIdentity` as optional and test it only after M8 is understood.

**H3. llms.txt counts are stale: 58 / 87 / 1,055 versus live 6 / 11 / 170.** Batch E. Lens: consistency. Effort: S.
- Scenario: an AI assistant reading llms.txt believes about 1,200 hospitals are open, then the student finds 17 open or opening plus 170 rolling on /volunteer-openings.
- Evidence: live /llms.txt line 19 "58 accepting, 87 opening soon and 1,055 with rolling applications as of 2026-12-01" (static public/llms.txt). `select public.mcp_directory_stats()` returns accepting 6, opening_soon 11, rolling 170, closed 33, unknown 25,805. The file also hard-codes 7,558 hospitals / 12,566 clinics / 15,600 websites versus 7,608 / 12,516 / 15,791 in the table (hospital and clinic figures in the file not re-checked, unverified).
- Fix: delete the numbers and link to /volunteer-openings, or generate llms.txt in prerender-seo.ts from the same summary the page uses.

**H4. Privacy and Terms point to an address with no inbox, the wrong domain, and an old date.** Batch E. Lens: consistency. Effort: S.
- Scenario: a student asks to access or delete their data using the only address in the policy and gets no answer.
- Evidence: src/lib/site.ts:8-11 says the support@ address has no inbox yet and sets `SUPPORT_EMAIL` to the Gmail address. Privacy.tsx:158 and :190-191 and Terms.tsx:203 use support@clinicalhours.org. Privacy.tsx:25 and Terms.tsx:20 say clinicalhours.com. Both say "Last updated December 26, 2025" although Privacy.tsx:78 describes the December 2026 connector. Neither covers the hours log, journal, "how did you hear" answers, live-check requests, calendar feed links or guest data kept in the browser. Whether the inbox truly does not exist rests on the code comment (unverified). site.ts:11 keeps `SCHEMA_EMAIL` as support@ on purpose.
- Fix: use `SUPPORT_EMAIL` in both pages, change the domain to .org, list the missing data categories, update the date. Leave `SCHEMA_EMAIL` alone.

**H5. Dashboard says Premium includes "school list tools"; nothing like that exists.** Batch B (Dashboard.tsx:157) plus Batch E (Premium pages). Lens: consistency. Effort: S.
- Scenario: a pre-med reads the line and pays $9.99 a month expecting a school list.
- Evidence: Dashboard.tsx:157 (both path variants). `git grep -i 'school list' src` returns only that line. Premium.tsx:34-42 and PremiumGate.tsx:157 list four tools; Premium.tsx:110 and :163 and PremiumPurchase.tsx:238 and :413 say "three writing tools".
- Fix: replace the line with the real list and share one constant for the tool list and count across Dashboard, Premium, PremiumPurchase and the Home FAQ.

### Medium

**M1. Deleted users' saved places and status baselines remain.** Batch A (migration). Lens: data-integrity. Effort: M.
- Scenario: a removed account's saved places and contact details stay in the database, which the Privacy page says go with the account.
- Evidence: 8 `saved_opportunities` and 8 `saved_status_baseline` rows have no `auth.users` row. `pg_constraint` shows no user FK on saved_opportunities, saved_status_baseline, reminders, student_applications.student_id, application_documents.student_id, person_notes.student_id, platform_events or the two token tables. Orphans come from cleanup-unverified-users:98 and dashboard deletes. Rows are not readable through RLS, so this is a privacy-promise and tidiness issue.
- Fix: delete the 8 orphans (baseline rows can be deleted directly; they also cascade via saved_id). Add `saved_opportunities.user_id` FK to auth.users ON DELETE CASCADE (NOT VALID, then VALIDATE). Do reminders if it has a user column. Cascading applications and notes is a product decision; person_notes uses `student_id`. Fixing C1 helps.

**M2. Pre-hijack risk: email sign-ups are auto-confirmed with no proof of ownership.** Batch A. Lens: auth-session. Effort: M. Confidence: likely.
- Scenario: someone registers a classmate's address with their own password; the classmate later uses Google with that address.
- Evidence: config.toml:139 `enable_confirmations = false`. 342 of 344 email users have `email_confirmed_at`. Auth.tsx:455 signUp has no ownership proof. Whether Google links to the existing confirmed user is unverified; 304 of 344 email users have no `auth.identities` row. An existing address returns the fake empty-identities user, so existing accounts are not taken over.
- Fix: run a two-throwaway-account test first (email sign-up with X, then Google as X) and check the dashboard linking setting. If it links, gate linking on `profiles.email_verified` or turn Confirm email on after M3 is fixed. Do not bundle with other items.

**M3. Turning on "Confirm email" breaks sign-up and sign-in.** Batch A. Lens: auth-session. Effort: M.
- Scenario: after the owner flips the setting, a new student is told "You can use everything now", clicks Continue, and lands back on sign-in with a half-saved account.
- Evidence: Auth.tsx:455-590 never checks `data.session`; with confirmations on, the profiles.update (483), email_preferences upsert (494), hospital inserts (503-552), migrateGuestDataToUser (569) and tutorial update (576) all run unauthenticated and only log errors. CheckEmail.tsx:86-88 says "You can use everything now". Auth.tsx:694 says "The link is in the email we sent" with no resend. Owner step documented at the end of migration 20261214000500. Latent until the switch is flipped.
- Fix: pick one verification system. Either keep Confirm email off and fix M2 via `profiles.email_verified`, or adopt it: branch on `data.session`, move opt-in and phone into `signUp` options.data (handled in handle_new_user), defer guest migration to first sign-in, add a resend on "Email not confirmed".

**M4. "Keep me signed in" is off by default and sign-up never sets it.** Batch A. Lens: auth-session. Effort: S.
- Scenario: a student who logs hours every few days has to sign in again on every visit, even in a new tab.
- Evidence: client.ts:30-75 uses sessionStorage unless localStorage `auth_remember_me === 'true'`. Auth.tsx:127 defaults it to false. handleSignUp (433-590) never calls `setRememberMePreference`. The Google button and sign-in do follow the checkbox (Auth.tsx:408, :650). The 12 h idle timer (useAuth.tsx:213-224) is separate.
- Fix: default the checkbox to checked with a short "untick on a shared computer" line and call `setRememberMePreference(true)` in handleSignUp. Leave the idle timer.

**M5. Two "verified" flags: students look verified in the app but are excluded from every email.** Batch A. Lens: auth-session. Effort: S.
- Scenario: a student turns on saved-place alerts, sees no warning, and never gets one once email is live.
- Evidence: useEmailVerified.ts:29 treats `user.email_confirmed_at` as verified. Delivery SQL requires `p.email_verified IS TRUE` (20261211000100_email_system.sql:92, 20261213000100_saved_place_alerts.sql:210). 108 of 344 email users have `email_verified` not true while all have `email_confirmed_at`. The "Confirm your email" hint (EmailReachHint.tsx:35), EmailPreferences (line 78) and review and Q&A gates never show for them.
- Fix: drop the `email_confirmed_at` shortcut, rely on provider verification plus `profiles.email_verified`. Let the 108 see the existing confirm prompt before email goes live.

**M6. auth.identities is almost empty.** Batch A (test only, no code). Lens: auth-session. Effort: M.
- Evidence: 55 identity rows (earliest 2026-11-29) for 1,123 users; 1,068 users have none; 779 are provider google but only 15 google identities exist; users go back to 2026-01-11. Probably a restore or import (cause unverified). Password sign-in does not need identity rows. Linking and "already exists" detection (Auth.tsx ~467) for those users are unverified.
- Fix: test one old Google user and one old email user (sign-in, same-email sign-up, Google with an email user's address) before any backfill. Do not backfill blindly; owner should confirm what removed them.

**M7. Offline or flaky Sign out leaves the session alive.** Batch A. Lens: states-and-errors. Effort: S.
- Scenario: on a library computer the connection drops while signing out; the app goes home but the next person is still signed in.
- Evidence: useAuth.tsx:433 ignores the `{error}` from `signOut()`. auth-js 2.104.0 GoTrueClient.js:3155-3180 returns the error before `_removeSession()` for a network failure, so the session stays. Navigation.tsx:127 and Settings.tsx:77-80 navigate regardless. `logoutCookie()` (useAuth.tsx:430) has no timeout.
- Fix: check the returned error; on error remove the auth storage key (`sb-<project>-auth-token`) from localStorage and sessionStorage via the app's storage adapter and hard-navigate with `window.location.assign('/')`. Say "Signed out on this device". Note that `signOut({scope:'local'})` does not help because the network call runs for every scope. The server refresh token stays valid until it expires; say so.

**M8. No request timeout anywhere on the Supabase client.** Batch A. Lens: states-and-errors. Effort: S.
- Scenario: on weak wifi or a slow free-tier API, Explore says "Searching..." or the dashboard stays a skeleton for minutes with no error or retry.
- Evidence: client.ts:81-121 `customFetch` ends with `return fetch(url, enhancedOptions)`, no signal. authCookie.ts fetches have none. The only `AbortSignal.timeout` in src is placeLookup.ts:14. A request that never settles never reaches TanStack retry or the error states. Offline test: "Searching..." for over 4 s, then "We couldn't load places right now", so the error path works when fetch rejects. A true hang was not simulated. TanStack's default network mode pauses queries offline, so the realistic trigger is a stalled connection.
- Fix: manual `AbortController` plus `setTimeout`, forwarding `options.signal`'s abort. Do not use `AbortSignal.any` (throws on undefined, missing on Safari before 17.4 and Chrome before 116). Apply about 15 s to GET and HEAD, about 30 s to writes, 45 to 60 s to `/functions/v1`. Aborting a committed insert can cause double-logging, so keep write timeouts long.

**M9. Editing a recurring shift rewrites history.** Batch B. Lens: data-integrity. Effort: S.
- Scenario: a student moves a shift from Tuesday to Wednesday, or renames the place, and the card offers up to 8 weeks of past Wednesdays; "Confirm all" logs hours never worked.
- Evidence: ScheduleDialog.tsx:79 seeds `startsOn` from the old schedule. `updateSchedule` (shiftSchedules.ts) writes the new weekday, place or hours with the old `starts_on`. `pendingShifts` generates dates on the current weekday from max(starts_on, today minus 56) to today, de-duplicating only by same place name and `shift_skips`. Window is `PENDING_WINDOW_DAYS = 56`. The Starts field is visible and the student must tap Confirm.
- Fix: on edit, when weekday or place changes, set `starts_on` to max(old, today) unless the student changed Starts. Or end the old schedule and create a new one. Not for hours-only changes. Unit test `pendingShifts` after a weekday change.

**M10. Journal edits are last-write-wins with no two-device guard.** Batch B. Lens: data-integrity. Effort: M.
- Scenario: a student edits a long reflection on laptop and phone; the second save replaces the first, and an edit to an entry deleted elsewhere shows success but saved nothing.
- Evidence: useJournal.ts:256-258 `.update(clean(input)).eq('id').eq('user_id')` with no `updated_at` guard or row count; remove (~278) is the same. The hours page has a guard (hoursEditConflict). `journal_entries` has `updated_at` and a touch trigger (20261206000100_student_revamp.sql:90).
- Fix: add `.eq('updated_at', original.updated_at).select('id')`; treat empty as a conflict, refetch and show "changed on another device". Same for delete. Reuse `hoursEditConflict`.

**M11. Quarter-hour sessions show rounded hours on screen but exact hours in the summary and CSV.** Batch B. Lens: consistency. Effort: S.
- Scenario: three 0.25-hour sessions show 0.3 each and 0.8 total on screen, but the CASPA summary and CSV say 0.25 and 0.75.
- Evidence: LogHoursDialog.tsx:318 step 0.25, :180 stores 2 decimals. `formatHours` (goals.ts:252-255) rounds to 1 decimal and drives the Hours page and dashboard. applicationSummary.ts:267 and hoursCsv.ts:57 keep 2 decimals. Other cited strings (toast "Added {entry.hours} hours" at useTrackerData.ts:296, TypedHoursNote.tsx:23, "Deleted N hrs" at HourTracker.tsx:667) were not re-verified (unverified).
- Fix: `formatHours` to max 2 decimals with trailing zeros trimmed; route toast and note strings through `hoursPhrase`. Check existing goal and progress tests that may assert 1-decimal output.

**M12. Application kit contradicts the journal and cuts entries off.** Batch B. Lens: consistency. Effort: S.
- Scenario: a pre-nursing student's printed kit shows "Most Meaningful entries" with a character count that differs from the journal, and only the first 600 characters of each entry.
- Evidence: ApplicationKit.tsx:23 hard-codes `AMCAS_MM_LIMIT = 1325`; :255-275 shows the section for every path (no `usesAmcas` gate; the journal gates with `mdPath`, EntryForm.tsx:79); :261 counts raw `j.body.length` while the editor counts `body.trim().length` (EntryForm.tsx:81) and the export collapses whitespace (export.ts:56); :268 prints the raw ISO date; :271 slices the body at 600 characters with an ellipsis, which also applies in print.
- Fix: gate on `usesAmcas(path)`, print the full body (keep line-clamp for screen only), use the editor/export count helper with `toLocaleString`, format the date with the shared short-date helper.

**M13. Guest-to-account hours migration fails silently.** Batch B. Lens: states-and-errors. Effort: M. Confidence: likely.
- Scenario: a student logs 40 hours as a guest, signs up, and the dashboard and /hours say 0 with no message.
- Evidence: guestMigration.ts:70-74 returns on upsert error with `console.error` only. useDashboardData.ts:216-218 and HourTracker loadLogs read only `experience_entries` when signed in. Auth.tsx:347 and :362 call migration with `void`. Local rows are kept, so it retries at next sign-in. Not reproduced; the schema has few constraints so failure is mostly network or RLS.
- Fix: on error show a persistent toast "N sessions from this browser are not in your account yet" with Retry calling `migrateGuestDataToUser`.

**M14. Reviews and Q&A load failures render as "No reviews yet" / no questions.** Batch C. Lens: states-and-errors. Effort: S.
- Scenario: a place with 8 reviews says nobody has reviewed it and invites you to be first.
- Evidence: ReviewsList.tsx:79-90 catches the error, toasts, and falls to :182 `reviews.length === 0` ("No reviews yet..."). QASection.tsx:166-171 logs the error and leaves `[]`; its count query (153-157) ignores error. Neither guards against a stale response when `opportunityId` changes.
- Fix: add an `error` state and render "Couldn't load reviews. Try again" with retry; same for Q&A. Add a cancelled flag keyed by opportunityId.

**M15. Transient status-lookup failures are cached as "unknown" for 10 minutes; alert-bell failures show every bell ON.** Batch C. Lens: states-and-errors. Effort: S.
- Scenario: a place that is accepting shows "Not confirmed" for 10 minutes after one blip; the bell shows ON for a place you turned off.
- Evidence: stickiness/data.ts:46-51 `fetchListingStatus` returns null on error, so `retry: 1` never fires, and the null is cached for `staleTime` 10 min (line 57). ListingFirstScreen.tsx:55-60 maps null to "not confirmed" (the finding cited DirectoryStatus.tsx:140, which is the tracker chip). savedAlerts.ts:171-178 returns `{}` on error (cached 60 s, `retry:false`) and `isOn()` (182) treats a missing id as ON.
- Fix: throw on transport errors (not `isMissingBackend`) and return null only for no data; keep retry 1 with a short stale time on error. For alert flags throw on error and have `isOn()` return undefined while unloaded, with a neutral bell. Keep the default-ON rule for saved places with no value.

**M16. /map loads about 27 to 29 uncached requests, all-or-nothing, on every visit.** Batch C. Lens: states-and-errors and mobile-a11y-perf (found by both). Effort: M.
- Scenario: Map takes about 8 to 11 seconds on a good connection; if one of 27 page requests fails the whole map is lost; each reopen repeats everything.
- Evidence: ImmersiveMap.tsx:70-125 `fetchAllPoints` pages 1,000 rows in waves of 4 with one retry per page, then `if (b.error) throw` discards everything. State is `useState`, not React Query. Live at 1366x900: "Loading sites..." at 3 s, "26,580 places on the map" at 11 s, 29 supabase resource entries. Payload per page (about 245 KB raw, 84 KB gzip) and the 5 GB free-tier egress figure were not re-measured (unverified). The comment at :71 notes that firing all 27 at once caused API 500s.
- Fix: move into `useQuery` with long `staleTime`/`gcTime` (or a module-level promise cache), keep rows from pages that loaded and show a "partial map, retry" notice. Later: a nightly static points file on the CDN.

**M17. Map, State filter: about 3,000 listings drop out of the state filter.** Batch C. Lens: directory-and-alerts. Effort: S.
- Scenario: pick Texas and a Texas hospital whose location text is just "Cypress" is missing.
- Evidence: useOpportunitySearch.ts:161 `ilike('location', '%, STATE')`. 3,018 rows have `state_code` but location not ending ", XX". TX 2,305 of 2,549 reachable, NY 816 of 942, GA 718 of 818, WI 430 of 460. The view does not expose `state_code`.
- Fix: append `o.state_code` to `opportunities_with_ratings` (CREATE OR REPLACE VIEW, column at end), regenerate types, use `.eq('state_code', filters.state)`.

**M18. "Houston, Texas" returns 13 places; "Houston TX" returns 295.** Batch C. Lens: directory-and-alerts. Effort: M.
- Evidence (SQL emulation of the client filter, not re-run): "houston" 316, "houston tx" 295, "houston, texas" 13, "st jude" 7 vs "saint jude" 2, "cleveland clinc" 0. applyQuery (useOpportunitySearch.ts:40-48) requires every token to match name or location; location is "City, ST". No state-name mapping or saint/st synonym exists. Live ZIP behaviour not tested.
- Fix: replace a token that is a US state name (multi-word names first) with its code, matched as ", TX" against location. Add saint/st and mount/mt expansion. Defer pg_trgm typo tolerance. Offer `submit_search_miss` on zero results.

**M19. The site still lists the 559 suppressed listings.** Batch C. Lens: directory-and-alerts. Effort: M.
- Scenario: Explore shows "Florida Corrections Medical Center" and several copies of one hospital while the connector and SEO pages hide them.
- Evidence: `directory.suppressions` has 559 rows (416 dedupe:hospital, 116 dedupe:samename, 16 dedupe:samesite, 11 scope:correctional), all present in `opportunities`. `directory.entries_mv` has 26,025 rows; live Explore says 26,584. `opportunities_with_ratings` and `get_opportunities_by_distance` (20261204000100_fast_nearby_search.sql:55) have no suppression filter. 11 saved places point at suppressed listings and are excluded from `saved_current_status`, so those students get no alerts.
- Fix: add the NOT EXISTS suppression filter to the view and the distance candidate CTE (check grants and performance first). Remap saves to the surviving duplicate where the reason names one. Leave the site table untouched.

**M20. Explore cannot filter or sort by application status; the first page is A to Z hospices.** Batch C. Lens: directory-and-alerts and consistency. Effort: M.
- Scenario: a student wants places taking volunteers, sees "1 Care Hospice" first and no status on any card.
- Evidence: Opportunities.tsx:590 and :621 "Sorted A to Z". `LIST_COLUMNS` (useOpportunitySearch.ts:32) has no status; no status filter exists under src/components/opportunities. Only about 190 of 26,025 rows have a positive status (counts not re-run). Home.tsx:289 promises "live volunteer status" and HospitalCard shows no status; `hoursChip()` already maps a bare "Varies" to "Not confirmed yet" on main (live may be pre-deploy).
- Fix: add a "Taking applications" filter (accepting, rolling, opening_soon) and a status chip from the same effective status the connector uses; order known-open, known-closed, unknown for searched cities. Check the `filters.near` branch too. Copy fix for Home.tsx:83, :289 and SearchDemo.tsx:204 is a Batch E item and can ship first.

**M21. A first-time check sends an "opened" alert.** Batch D. Lens: directory-and-alerts. Effort: S. Confidence: likely.
- Scenario: a year-round program is checked for the first time and the student gets "A place you saved is taking applications" though nothing changed.
- Evidence: `saved_status_transition` (20261213000100:73-83) maps from unknown to f=0, so unknown to rolling or accepting returns 'opened'. The TS mirror (policy.ts ~215) does the same. 430 of 543 baseline rows (the finding said 519) are 'unknown'. `saved_alerts_candidates` only excludes to_status 'closed'. Templates (templates.ts:190,199) say "have opened". First-burst size unverified; 4 events exist, nothing sent yet.
- Fix: return `first_check` when from is unknown or null and to is rolling or accepting; keep 'opened' for closed or opening_soon to accepting or rolling and for unknown to opening_soon. Show first_check on the dashboard only, do not email it. Change policy.ts and the SQL together, add a supabase/tests case.

**M22. Nothing watches pg_cron or the directory refresh.** Batch D. Lens: directory-and-alerts. Effort: S.
- Evidence: `cron.job` has 3 jobs (directory_refresh_entries, run_retention_weekly, detect-saved-status-changes), all recent runs succeeded. `run_retention()` deletes `cron.job_run_details` older than 7 days (not re-checked). No workflow or script reads `cron.job_run_details` or `directory.meta.refreshed_at`. `run_retention_weekly` has never run.
- Fix: the heartbeat uses the anon key and cannot read `cron.*`, so add a SECURITY DEFINER RPC (like `analytics_heartbeat`) returning refreshed_at age and failed runs in 24 h, and call it from the daily heartbeat. Lengthen retention to 30 days.

**M23. Half of saved places can never alert: they were never crawled.** Batch D. Lens: directory-and-alerts. Effort: M.
- Evidence: of 481 distinct saved places, 243 have a website but no `crawl.page_opportunities` row; 287 have raw_status NULL. Of those 243, 168 are in systems with `discovery_state='blocked'` and 75 have none, so seeding discovery from saved places would not unblock the 168. `crawl.priority_pages` only boosts existing pages.
- Fix: show an honest per-place state on the saved card ("We check this place daily" vs "We can't check this site automatically, tap Ask us to check"). Queue the 75 for discovery and review why 168 are blocked before building a seeding source.

**M24. Email go-live plan is wrong about secrets.** Batch D. Lens: directory-and-alerts. Effort: S. Reviewer rates it low (documentation, not product).
- Evidence: `supabase secrets list` shows only CRAWLER_CONTACT and SUPABASE_*; no RESEND_API_KEY, EMAIL_FROM or CRON_SECRET. docs/product/2026-12-email-plan.md:50 says CRON_SECRET "is already used by send-reminders"; send-reminders is retired and `requireCron` (_shared/email/server.ts:35) would reject every call. Three other docs say CRON_SECRET is unset. No `net.http_post` cron job exists; `email_log` has 0 rows. Eligible audience for announcements is 1,000 users including two test accounts (is_internal_user not covering them is unverified). Sends are idempotent via email_log dedupe keys; the first daily run may mail up to 3 days of follow-ups and saved alerts use a 7-day window.
- Fix: correct step 6 ("set CRON_SECRET, unset today") or point to email-go-live.md. Keep dry-run first. Marking test accounts internal is a separate hygiene step.

**M25. Hospital and Q&A views show a self-reported `clinical_hours` the student cannot edit.** Batch E (label) with a product decision. Lens: data-integrity. Effort: M.
- Scenario: a clinic sees "120 clinical hrs" on a student while their log says 12.
- Evidence: 38 of 1,123 profiles have `clinical_hours > 0`, and only 1 of those has any `experience_entries`. Readers: ApplicantPersonPage.tsx:469, ApplicantReviewPanel.tsx:473, PositionApplicationsTable.tsx:286, ApplicantProfilePage.tsx:705, ReviewsList.tsx:72/216, Q&A views. usePositionApplications.ts:39-62 sorts and scores with it. No write path in src. Student360 labels it "Self-reported hours" (DataSections.tsx:115). How many clinics use it, and whether privacy controls filter the review and Q&A display, are unverified.
- Fix: label it "Self-reported at sign-up" or stop ranking by it until it is editable; better, show a figure computed from `experience_entries` and keep the self-reported field clearly labelled.

**M26. City search and command palette inputs are 14px, so iOS Safari zooms on focus.** Batch E. Lens: mobile-a11y-perf. Effort: S.
- Evidence: command.tsx:47 `CommandInput` uses `text-sm` with no `md:` split, while input.tsx:16 uses `text-base ... md:text-ui`. CityAutocomplete.tsx:90 renders it. Live /auth at 390px reports 16px on every input. Zoom not observed on a device (unverified).
- Fix: `text-base md:text-sm` at command.tsx:47; grep for other bare small inputs.

**M27. Tracker inline cells are 14px and 32px tall in the phone card layout.** Batch B (EditableCell and TrackerCards live in the tracker folder). Lens: mobile-a11y-perf. Effort: S. Confidence: likely.
- Evidence: EditableCell.tsx:119 `h-8 ... text-ui` on a bare input; TrackerCards.tsx:45,48,64,69 use it for Role, Applied, Prior hours, Contact. Card layout on phones is inferred (tracker needs sign-in; unverified live). A focus ring exists.
- Fix: pass `h-11 text-base md:h-8 md:text-ui` from TrackerCards (and ReminderDateCell if used there).

**M28. Same-key shared-state error (hospital membership) blocks every signed-in page.** Batch A. Lens: states-and-errors. Effort: S.
- Scenario: when the hospital-membership lookup is slow or failing, every page shows a skeleton for several seconds, including public Explore and listings.
- Evidence: StudentOnlyRoute.tsx:43 and :47 wait on `memberLoading`. useHospitalMember.ts:26-29 uses default retry 2 (App.tsx:155, 1 s then 2 s back-off), and `isLoading` stays true through retries. The lookup is two sequential selects. The skeleton is deliberate to avoid a staff flash.
- Fix: `retry: 1`, `retryDelay` about 500 ms on that query. Failing open to "not a member" is safe because HospitalOnlyRoute still gates staff pages. Do not cache in sessionStorage. Optionally run the two selects in parallel.

### Confirmed low

Batch A
- **L1. OAuth cancel is invisible and the callback can spin.** Lens: auth-session / states. S. No parsing of `error`/`error_description` anywhere (`git grep error_description` empty). Auth.tsx:333 sets `authRedirecting(true)` before `setSession`; if it fails and `getSession` returns nothing it is never reset, and the spinner (render ~:860) has no exit. Needs a stale or malformed hash, so rare. Fix: read error params and show them; reset `setAuthRedirecting(false)` and clear the hash when no session is found. The "redirectByAccountType throws" path is unlikely (unverified).
- **L2. Email preferences show defaults when the load fails.** Lens: states-and-errors. S. useEmailPreferences.ts:47 `prefs = query.data ?? DEFAULT_EMAIL_PREFS`; EmailPreferences.tsx:20 ignores `isError`; toggles stay enabled. A write never builds from defaults (it fetches first), so only the display is wrong. Fix: use `isError`, show "Couldn't load your email settings. Try again", disable toggles; same in EmailReachHint and NearbyOpenings.
- **L3. Hospital self-sign-up can strand an account.** Lens: auth-session. M, defer. Auth.tsx:500-559 does three client inserts; each failure toasts and returns after the account exists. Live: 0 hospitals with `submitted_by_user_id`, so it has never happened. Fix when hospitals are recruited: one SECURITY DEFINER RPC.

Batch B
- **L4. Tracker cell edits and deletes show success when zero rows changed.** Lens: data-integrity. S. useTrackerData.ts updateCell (~107-112) and deleteRow (~232-236) have no `.select()` and check only `error`; a deleted-elsewhere row shows "Removed X" with an Undo that re-inserts a stale copy. Fix: `.select('id')`, roll back and invalidate on empty, skip Undo when nothing was deleted. (Journal part is M10.)
- **L5. Hours rows can hold impossible values.** Lens: data-integrity. M. `experience_entries` has only the care_level CHECK. Live: 2 rows with hours = 0, 6 with hours > 24, 3 with no organisation. LogHoursDialog.tsx:154 applies `validateSessionHours` (max 24) on edit, so lump-sum "total" rows cannot be edited without cutting hours. hoursImport.ts:343 exempts totals; guestMigration.ts:50 `Number(log.hours) || 0` can write 0. Totals are already marked in the row note (hoursImport.ts:395-399), so do not add a new `is_total` column. Fix: CHECK (hours > 0) NOT VALID plus repair of the 2 zero rows; skip the 24-hour cap in the edit form for total rows; organisation CHECK NOT VALID after repairing 3 rows; make guest migration skip 0 or invalid hours. A blanket `hours <= 24` CHECK would reject existing totals.
- **L6. Guest migration drops the department, and the note when a reflection exists.** Lens: data-integrity. S. guestMigration.ts:54 `reflection || notes`, contrary to its comment at line 38; the department is stored only for local logs (LogHoursDialog.tsx:50) and the local rows are deleted afterward. Fix: join note and reflection; hide the department for guests or append it to the note.
- **L7. Guest hours move into whichever account signs in next on a shared browser.** Lens: data-integrity and auth-session (merged). S. guestMigration.ts runs whenever local logs exist, by design; `ch_activity_logs` and `ch_reflections` are browser-global (localStorage). pendingSave.ts keeps a bookmark for 30 minutes. Fix: toast with an Undo that moves rows back; do not add a blocking confirm to the common flow.
- **L8. Shift confirmation is check-then-insert.** Lens: data-integrity. M, optional. confirmShifts (shiftSchedules.ts ~185-225) reads then inserts with fresh ids; two devices tapping at once could double a shift. Live: 0 duplicate groups. Fix: nullable `shift_key` with a partial unique index and ON CONFLICT DO NOTHING, for shifts only.
- **L9. Dashboard and tracker treat a failed read as zero.** Lens: states-and-errors. S. (a) useTrackerData.ts:40-47 ignores `hoursRes.error`, so places show 0 h; useJournalSites ignores `saved.error` and `tracker.error`. (b) Dashboard.tsx:41,45 default counts to 0 on error; TrackerSummaryCard.tsx:35-42 never reads `isError`, so it says "Nothing tracked yet", and NextStepCard nudges accordingly. Fix: throw on `hoursRes.error`; expose `isError`, treat counts as unknown. Fold (b) into the round 7 fix PR.
- **L10. A failed background refetch replaces cached Tracker, Journal or shifts data with an error screen.** Lens: states-and-errors. S. Confidence: likely. Tracker.tsx:120, Journal.tsx:71 and useShifts.ts:54 check `isError` before data. In TanStack v5 `isError` stays true when a refetch fails with data kept. Offline refocus just pauses, so this needs the server to fail while online (rare). Fix: show the full error only when there is no data, otherwise a small "Couldn't refresh" line; `available = schedules !== null`.
- **L11. If skips or recent entries fail to load, "shifts to confirm" is silently empty.** Lens: states-and-errors. S. useShifts.ts:46-55: `pending` is [] unless both queries have data; `loading` drops to false on error; no error is exposed. Fix: expose `error` and `refetch`, show "Couldn't check your weekly shifts. Retry".
- **L12. Hours per saved place differ between dashboard and tracker.** Lens: consistency. S. Confidence: likely (not run live). useDashboardData.ts:149-155 sums only entries with `opportunity_id`; useTrackerData.ts:58 uses `hoursBySite` (hoursMatching.ts:52-70) which also matches typed names. SavedPlacesCard.tsx:71 says "No hours logged yet". Fix: call `hoursBySite` from the dashboard.
- **L13. Tracker "Hours" mixes logged and typed prior hours for own-clinic rows.** Lens: consistency. M. rows.ts:157 sets `hours = logged + prior` for custom rows, rows.ts:132 uses logged only for site rows; TypedHoursNote explains it below the cell. Labelling issue, not a wrong number. Fix: show `loggedHours` in the cell and `priorHours` as a labelled value.
- **L14. Path wording leaks.** Lens: consistency. M. Confidence: likely. goals.ts:242,306-312 shows "Needed by June 1" ("AMCAS opens") for every path; profileLogic.ts:53 "Year of next AMCAS opening". Other systems' open dates are unverified. Fix: path-aware label or neutral phrase. Overlaps the round 7 AMCAS wording item. (Premium.tsx:40 row belongs to Batch E.)

Batch C
- **L15. Saved-places load failure empties the saved set.** Lens: states-and-errors. S. useSavedOpportunities.ts:67-76 sets `(data ?? [])` on error, so every heart shows "Save"; `save()` treats 23505 as success so no data is lost. "Keep the previous set" does nothing on first load. Fix: explicit unknown state, disable the heart or show "Couldn't check", retry on focus.
- **L16. Listing page keeps the previous place when you open another from the same page.** Lens: states-and-errors. S. OpportunityDetail.tsx:216-262 never clears `opportunity` on slug change; App.tsx:205 renders without a key; the guard is `loading && !opportunity`; on error the old place stays, so the error branch never shows. Do not call `setOpportunity(null)` at the top (the uuid-to-slug redirect would blank twice). Fix: `setOpportunity(prev => prev && (prev.slug === slug || prev.id === slug) ? prev : null)`, or a keyed wrapper.
- **L17. Broken, parked and timed-out sites are shown as the link with no warning.** Lens: directory-and-alerts. M. `link_status` is selected (OpportunityDetail.tsx:271) and never read. Counts: broken 2,352, timeout 390, parked 89 (not re-run). verify-links.ts is manual. One sampled "broken" URL returned 308 to https, so HEAD-based "broken" has a high false-positive rate. Fix: warn only for parked; re-verify broken and timeout with GET and redirects before any warning; never hide links.
- **L18. Gaps in a few lists.** Lens: states-and-errors / directory. Transient items from the unverified list (load-more error, junk names) are in section 3.

Batch D
- **L19. Status check request queue is waiting, not ignored.** Lens: directory-and-alerts. S. 11 `status_check_requests` rows, all `handled_at IS NULL`. `crawl_priority_requests` and `crawl_requests_mark_handled` have no caller (migration 20261218000100_r7_live_status_and_requests.sql:31 says so), but `status_requests_mark_covered()` runs after each live check and each refresh, so requests clear once a covered page is read. Requests expire after 7 days. Fix: have the crawler's selection read `crawl_priority_requests(200,60)` first; show "checked on <date>" from `my_listing_check_state`.
- **L20. Dashboard and map egress duplicates.** Lens: mobile-a11y-perf. M, low priority. useDashboardData.ts:112-142 runs saved_opportunities, experience_entries and student_applications in a `useEffect` while Dashboard.tsx:40-42 `useTrackerRows` reads the same tables through React Query. About 15 to 17 requests on load (count not verified). Per-user tables are tiny. Fix: have useDashboardData read from the tracker query.

Batch E
- **L21. Dialog and sheet close buttons are about 16px; checkboxes 16px.** Lens: mobile-a11y-perf. S. dialog.tsx:45-46 and sheet.tsx:60-61 (sheet not re-read) wrap an `h-4 w-4` icon with no padding; checkbox.tsx:14 `h-4 w-4`. Backdrop and Escape also close dialogs. Fix: `inline-flex h-11 w-11 items-center justify-center` on the close buttons.
- **L22. Two toast systems with different placement.** Lens: mobile-a11y-perf and consistency (merged). M. App.tsx:190-191 mounts Radix and Sonner. toast.tsx:17 is top on phones; use-toast.ts:5 `TOAST_LIMIT = 1` evicts the previous toast; sonner.tsx has no offset so it sits over the 56 px tab bar (Navigation.tsx:382, z-40; overlap not observed live). Undo windows range from 8 to 30 s. Fix: Sonner `mobileOffset` to clear the tab bar, longer duration and close button for errors, then migrate the Radix callers to one helper.
- **L23. Mobile tour step highlights the wrong tab.** Lens: consistency. S. Navigation.tsx:74 `TAB_TOUR_ATTR` has only /opportunities and /tracker; tourSteps.ts:47 uses `tab-tracker` for "Log each shift when you do it". Fix: add `"/hours": "tab-hours"`, point the selector at it, update tour.test.ts:57-62. Do the naming unification (Hour tracker / Hours / Your hours, Application tracker / Applications) afterwards.
- **L24. Public copy claims the product does not back up.** Lens: consistency. S. `reviews` has 0 rows; Home.tsx:60 and :72 and the OpportunityDetail meta line (:421, Batch C) promise reviews. ClinicalHoursTrackerLanding.tsx:18,67,81 name AACOMAS but the export is generic and hedged. site.ts and llms.txt omit pre-dental and high-school paths (impact unverified). Fix: "add the first review" wording; drop AACOMAS from headline claims.
- **L25. Public numbers disagree.** Lens: consistency. S. topStates.ts is a November ranking (WI, AZ, VA in the "12 with the most listings", Home.tsx:400-412) while GA has 818 and WI 460. Home.tsx:337 says "50 states and DC" while 54 state codes exist (219 territory listings). 26,584 versus 26,025 mostly disappears with M19. The 318 versus 12,516 clinic gap is a separate taxonomy (not re-run). Fix: reorder TOP_STATES to current counts (TX, CA, FL, NY, PA, OH, IL, GA); word territories once.
- **L26. One status, several wordings.** Lens: consistency. S. "Accepting" (chips), "Taking applications." (stickiness/logic.ts:64-70), "Accepting now" (savedAlerts.ts:63), "Open now" (VolunteerOpenings.tsx:58, hubStatus.ts:86). Partly deliberate (savedAlerts.ts:62-70 separates facility-specific from system-wide). Chip colours differ per surface (not re-verified). Fix: one shared chip label map; keep scope-aware sentences. "Accepting" next to the student's own "Accepted" in the tracker is the one real confusion risk.

---

## 3. Low findings (unverified)

Compact list. These were not independently re-checked unless noted.

- Weekly pace uses fixed 24 h arithmetic across DST (goals.ts ~236 `recentWeeklyPace`), dropping a Monday for three weeks after fall-back; "last 30 days" at HourTracker.tsx:737-742 counts 31 days. Fix with ISO date-string math.
- Hour totals show 1 decimal while entries store 2, so row sums and totals disagree (overlaps M11).
- Duplicate unique indexes on `saved_opportunities` (`saved_opportunities_user_id_opportunity_id_key` and `unique_user_opportunity`) plus a redundant `(user_id)` index; `tracker_items` has no uniqueness for own-clinic rows. Confirm with `pg_stat_user_indexes` before dropping.
- Pending-shift list does not release "today" as the shift ends and keeps yesterday's date across midnight (useShifts.ts reads `new Date()` inside a memo). Add a 60 s tick or refetch on focus.
- Password reset does not end other sessions (reset-password/index.ts:203 only calls `updateUserById`). Revoke sessions after reset.
- New-user trigger `handle_new_user` can hard-fail sign-up for names over 100 characters (CHECK `full_name_length`) or empty names (COALESCE bypass); 0 users without a profile today. Use `left(coalesce(nullif(btrim(name),''),'Anonymous User'),100)`.
- Signed-out "Ask us to check" quota is one global bucket (60 per hour); sign-up has no bot friction. Hypothetical today (11 requests in 7 days).
- Explore: a failed "load more" error never clears (loadMore success branch does not reset `error`); a failed search shows "0 places" beside the error, and the message is duplicated.
- Button labels vary: Log hours / Log a shift / Log a session / Add a shift; "Removed from your tracker" after "Remove from saved". Pick one verb and noun set.
- Listing search runs a 26k-row aggregate (view with GROUP BY on reviews) for every page and count; 0.3 to 0.7 s today, anon timeout is 3 s. Query `opportunities` for the page, then fetch ratings for those 24 ids.
- Landing video is about 0.9 MB with `preload="auto"` on phones, the poster has no width or height, total transfer about 1.9 MB. Use `preload="metadata"` on small viewports.
- Phone first screen on /opportunities is mostly controls (first result at y=596); listing page "Ask us to check their site" is a 19 px target; home city links are 17 px. No horizontal overflow at 390px on six pages.
- CityAutocomplete lacks `aria-haspopup`, `aria-controls` and a live region for loading and empty states (CityAutocomplete.tsx:75-103, 137-147).
- Journal page sets no document title (Journal.tsx has no SEO or Helmet). Runtime title unverified.
- Dashboard, tracker and hours queries are unbounded and would stop at the API row cap (default 1,000, project setting not read). Largest user has 23 entries today.
- A closed teen program can make a whole listing "closed" while the general program is unknown (e.g. b5db0aaf-4a40-4e62-8457-c80e62008767); `_status_rank` ranks closed above unknown. Produced 4 `rolling->closed` events on 2026-12-02 (not emailed, shown on the dashboard).
- A manual crawl with `discover_limit` 0 fails (`crawl.yml` rejects 0); issue #72 "Crawler run failed" is still open because nothing closes it on success.
- rebuild-after-crawl.yml runs weekly (Mondays) while crawling is daily, its comment describes a different schedule, and it needs `VERCEL_DEPLOY_HOOK_URL`, which `gh secret list` does not show.
- Directory data quality: 266 abbreviated names ("Kaiser Fnd Hosp"), 135 all-caps names, 101 name+city pairs still duplicated, 6,442 hospices with no website and no outbound link. Expand abbreviations at import; offer "Ask us to find the site".

---

## 4. Rejected findings (do not re-report)

- **Undo after deleting a saved place loses its alert subscription:** refuted. There is no saved_place_alerts table; the setting is `saved_opportunities.notify_on_open`, a column on the re-inserted row, and 0 orphan events exist. A tiny unverified edge remains: the tracker's saved-row select may omit `notify_on_open`, so Undo may reset a turned-off bell to the default on. Cosmetic, needs a separate check.
- **Only the hours form handles a mid-action sign-out:** no user-visible failure confirmed, the finding was never run, and a global 401 handler would be speculative.
- **Crawl covers about 20% of listings and no scheduled run has fired yet:** an observation about timing, not a defect. The schedules exist on main (crawl.yml, crawl-heartbeat.yml, crawl-spotcheck.yml, analytics-heartbeat.yml) and were added recently; the 80.7% gap is already documented in docs/crawler/status-2026-12.md:137.

---

## 5. Feature ideas worth building

Ranked by value over effort, merged and deduplicated.

1. **Working account page: change password, delete with export first.** Why: deletion is broken and 31% of accounts have no recovery path. First step: ship C1's migration, then Settings "Change password" via `updateUser` and a one-zip export (hours CSV, journal, tracker, schedules) offered before delete.
2. **"Taking applications" filter, status chips and known-open-first sort on Explore and map popups.** Why: the core promise is visible only on listing pages; about 190 of 26k rows have a status and are buried. First step: expose effective status in the Explore view or RPC and add the filter (M20).
3. **One shared "couldn't load" state with retry, a fetch timeout, and an offline bar.** Why: the same silent-failure pattern appears on seven screens, and nothing uses `navigator.onLine` or `onlineManager`. First step: M8 timeout in client.ts, then a small `QueryError` component used by reviews, Q&A, tracker, journal, shifts and dashboard cards.
4. **Hours integrity check and "Does this add up?" export check.** Why: live data already has 0-hour rows, over-24 rows, blank places, and the screen and the export disagree on rounding. First step: a banner on /hours that lists these cases with one-tap fix, then a total comparison after generating the summary.
5. **Honest per-place check state on saved cards, and crawler priority for saved places and check requests.** Why: about half of saved places cannot alert and students are not told. First step: show "We check daily / can't check automatically" on the saved card (M23), then have the crawler read `crawl_priority_requests` first (L19).
6. **Never lose typing: draft autosave and a guest-migration retry card.** Why: session loss, failed migration and hospital wifi all cost students data. First step: localStorage drafts for the hours dialog and journal with a "restore" prompt, and a persistent "N sessions not in your account yet, Retry" card (M13).
7. **Static map points file on the CDN.** Why: one cacheable request instead of 27, a large free-tier egress saving, faster first view. First step: nightly job writes a compact JSON after the directory refresh; start with the React Query cache change in M16.
8. **Email code or magic-link sign-in once sending is live.** Why: removes passwords and the whole reset flow and proves address ownership, which also closes M2 and M5. First step: finish email go-live prerequisites (M24), then add the one-time-code path behind a flag.
9. **Admin jobs-health card.** Why: refresh, alert detector, crawl age, queue backlog and unmailed events fail silently today. First step: the M22 heartbeat RPC, then render its output on the admin analytics page.
10. **Shared copy constants and generated counts with a CI check.** Why: counts, statuses, feature names and the Premium list drifted in at least six places. First step: one module for status words, feature names and Premium tools, and a CI test that fails when a hard-coded count in llms.txt or Home differs from `mcp_directory_stats()`. Add a Playwright check for 390px overflow and 16px inputs on key routes in the same pass.

---

## 6. What was not checked

- Signed-in pages were not loaded live (Tracker, Journal, Dashboard, Settings, hours, shifts). Tracker phone card layout, the shared-device and two-tab behaviours, and the "Sign in" popup tab hand-off (L-level, `HourTracker.tsx:436-445`, likely but not run) are inferred from code.
- A true hanging request was never simulated; only offline rejection was tested.
- Google account linking, the effect of the empty `auth.identities` table, and which end of `listUsers` GoTrue cuts off were not tested. No throwaway accounts were created.
- Whether production email sending is configured, whether support@clinicalhours.org has an inbox, and whether email_eligible includes the two test accounts were not verified.
- iOS zoom and tap-target problems were not observed on a device; toast overlap with the tab bar was not observed live.
- Project `max-rows`, PostgREST payload sizes and the 5 GB egress figure were not re-measured.
- How many clinics use `clinical_hours` for ranking, and whether privacy controls filter review and Q&A displays, were not checked.
- The llms.txt hospital and clinic counts, the 318-versus-12,516 clinic taxonomy gap, link-check false-positive rates beyond one sample, and chip colour differences were not re-verified.
- Hospital-side pages, admin analytics, the MCP connector behaviour and the Premium payment flow were out of scope beyond the cited copy.
- "Ask us to check" was not used live; SQL was bounded and read-only; the repository was read via `git show` and `git grep` on origin/main only.
