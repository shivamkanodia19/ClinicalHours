# Reliability and edge-case audit (2026-12-02)

Summary:
1. Read-only audit of main after #90, through six lenses: data integrity, accounts and sessions, loading and error states, cross-screen consistency, phone/accessibility/speed, background jobs and directory data.
2. No critical issues. Eight high or medium items are worth fixing now. The biggest: the map can spin forever or show "0 places" on phones, and a failed status fetch is cached as "Not confirmed yet".
3. Two items are owner decisions, not bugs: email verification is off by design but old copy and gates assume it, and the prerender exits 0 on data failure (SEO-owned file).
4. All 220 shown positive statuses have evidence and a check date under 30 days old, none past `closes_on`. RLS on student tables is owner-scoped. `user_metadata` is not used for authorization.
5. Fix batches at the end are grouped so no two touch the same file. Method: three reviewers read the code (two lenses each) and ran 13 cheap aggregate queries. The top map and chunk-reload findings were re-read by hand.

Severity: **H** high, **M** medium, **L** low. **Verified** means seen in code or data. **Unverified** means inferred.

## High

| # | Lens | Finding | Evidence | Failure |
| --- | --- | --- | --- | --- |
| H1 | Loading | Map loads all ~26k points in 26 requests, with no timeout. One failed page discards everything. | `src/components/ImmersiveMap.tsx:74-115` (verified by hand) | One hung request leaves "Loading sites…" forever, the round 7 symptom. One 500 empties the map. Every map visit also reads ~26k rows from the free-tier database. |
| H2 | Loading, phone | Map error and "Try again" render only in the desktop panel. | `ImmersiveMap.tsx:482-493` (`hidden md:flex`, verified by hand) | On a phone a failed load shows "0 places on the map", with no message and no retry. |
| H3 | Consistency | A status RPC error returns `null`, which react-query caches as "unknown" for 10 minutes. | `src/lib/stickiness/data.ts:48-56`, `src/components/tracker/DirectoryStatus.tsx:141` | A 429 or network blip makes the listing say "Not confirmed yet" while the dashboard says "Accepting". |
| H4 | Jobs | `directory.refresh_entries()` runs the refresh and `status_requests_mark_covered()` in one transaction. | `supabase/migrations/20261218000100_r7_live_status_and_requests.sql` (added today in #90) | If the second step errors, the refresh rolls back. Statuses stop decaying and stale positives stay visible. No heartbeat checks refresh age. |

## Medium

| # | Lens | Finding | Evidence | Failure |
| --- | --- | --- | --- | --- |
| M1 | Consistency | Cards and map popups turn a bare "Varies" commitment into "Not confirmed yet", the application-status phrase. | `opportunityUtils.ts` `hoursChip` (added in #90) | A card says "Not confirmed yet" for a place the listing shows as Accepting. The listing's own wording is "Not listed. Ask the volunteer office." |
| M2 | Consistency | The tracker ignores a failed hours read. | `src/components/tracker/useTrackerData.ts:~46` | Tracker shows 0 hours and "Nothing tracked yet" while the dashboard shows the real total. |
| M3 | Loading | Dashboard saved-places and tracker cards ignore `isError`. | `SavedPlacesCard.tsx:14,40`, `TrackerSummaryCard.tsx:13` | Saved places vanish from the dashboard on a failed fetch, implying nothing is saved. |
| M4 | Data | Confirming a recurring shift is lookup-then-insert, with no unique key. | `src/lib/shiftSchedules.ts:185-221`; `experience_entries` has only PK/FK | Two tabs or devices confirming at once double-count hours. Related: `pendingShifts.ts:152` dedupes by place and date, so two schedules at one place hide each other. |
| M5 | Data | Hours and export reads are unpaginated. The PostgREST cap is 1000 rows. | `HourTracker.tsx:280`, `HoursCsvDownload.tsx:17`, `useDashboardData.ts:126`, `useTrackerData.ts:44`, `ApplicationKit.tsx:42`; journal `.limit(2000)` | Past 1000 entries, totals disagree across screens and exports are short. Not live yet: the largest user has 23 entries. |
| M6 | Accounts | Losing the session on `/hours` switches silently to browser-only saves. | `HourTracker.tsx:~535-550`; `/hours` is public | After a sign-out in another tab, "Hours logged" shows but nothing reaches the account. |
| M7 | Accounts | A dismissed sign-up sheet leaves a pending save or intent that fires on a later sign-up. | `SignInPrompt.tsx:181-190`, `PendingSaveRunner.tsx:24` | Someone dismisses the sheet on listing A, signs up later from home, and is saved to A and redirected there. |
| M8 | Data | Journal edits are last-write-wins and don't check that a row matched. | `src/components/journal/useJournal.ts:257` | Two tabs overwrite each other. An edit to a deleted entry shows success. |
| M9 | Jobs | The scheduled crawl has never been seen to run. Only manual runs are listed. Backlog is 1,050 due pages against a 700/day cap. | `gh run list --workflow crawl.yml` (3 `workflow_dispatch` runs) | Check after 07:17 UTC on 2026-12-03. If it didn't fire, re-register the schedule. A crawl that never starts opens no failure issue. |
| M10 | Data | A plain `DELETE` on a listing cascades to reviews, questions, reminders and applications. | FK query; `preserve_student_data_before_opportunity_delete` covers hours and saves only | A delete path that skips `merge_opportunity` loses student-written rows. |
| M11 | Loading | The chunk-reload guard loops when sessionStorage throws. "Try again" can't recover from a cached lazy-import failure. | `src/App.tsx:20-69` (verified by hand), `main.tsx:8-17`, `ErrorBoundary.tsx:36` | A stale tab in a storage-blocked browser reloads in a loop. |

## Low

- Map pin detail fetch ignores errors and leaves a permanent skeleton (`ImmersiveMap.tsx:231-251`).
- Map save button changes `aria-label` and sets `aria-pressed` (`ImmersiveMap.tsx:424-428`).
- A failed saved-ids fetch is swallowed, so saved places look unsaved (`useSavedOpportunities.ts:67-73`).
- The hours edit concurrency guard is silently off if the `updated_at` read fails (`HourTracker.tsx:918-935`).
- A failed import rollback is ignored (`hoursImportData.ts:93-96`).
- Sign-out errors are ignored (`useAuth.tsx:~365`). Offline sign-out may leave the session alive (unverified).
- Account deletion removes resumes before the delete RPC (`Settings.tsx:83-106`).
- `AdminOnlyRoute` redirects to `/` on a transient check error (`AdminOnlyRoute.tsx:46`).
- `auth-cookie` edge function runs on every load and token refresh, even without remember-me. That uses free-tier invocations.
- Status caches: 1 hour for tracker and dashboard, 10 minutes for listing, no refetch on focus (`DirectoryStatus.tsx:77`).
- The guest sticky bar may sit under the mobile tab bar (`ListingNudges.tsx:68`, unverified).
- Tap targets of 28-32px pass WCAG 2.5.8 but are small on phones. JS animations ignore reduced motion (no `MotionConfig`).
- The weekly rebuild comment says Monday 06:17 crawl. The crawl is daily at 07:17, so prerendered text can lag the database by up to 7 days.

## Owner decisions (not fixed by agents)

1. **Email verification.** Auth auto-confirms every sign-up (all 108 `email_verified = false` profiles have `email_confirmed_at`). The sign-up sheet says "No verification", so this looks intended. But `useEmailVerified` gates reviews and Premium on it, and `CheckEmail.tsx` says confirming matters. Decide: keep it off and remove the copy and gates, or turn verification on.
2. **Prerender on data failure.** `scripts/prerender-seo.ts` exits 0 when its database fetch fails, so a production build can ship without listing pages. Failing the build is safer, but the file is SEO-owned. Ask the SEO person.
3. **Rebuild cadence.** A daily rebuild keeps static status text fresh but costs one Vercel deployment a day. The daily build limit was hit on 2026-12-02.
4. **`seo_requirement_slugs`.** The migration is not applied in production, so indexing is by status only. It changes noindex decisions, so it's for the SEO person.

## Verified clean

Positive statuses all have evidence and a recent check date. The overlay dirty list empties after each refresh. RLS on `experience_entries`, `saved_opportunities`, `shift_schedules` and `tracker_items` is owner-scoped. `saved_opportunities` is unique per user and place. Super admin is id-based (`platform_super_admins`). Date math is calendar-based (DST-safe). Account deletion works end to end. The cleanup function skips anyone who ever signed in. Entry JS is ~110 KB gzipped, Mapbox is lazy-loaded, and dialogs cap at 90dvh. All AI crawler user agents get the same pages as a browser.

## Fix batches (no shared files)

| Batch | Covers | Files |
| --- | --- | --- |
| 1. Map and cards | H1, H2, M1, map lows | `ImmersiveMap.tsx`, `HospitalCard.tsx`, `opportunityUtils.ts` (+ tests) |
| 2. Status and dashboard reads | H3, M3, saved-ids low, cache lengths | `src/lib/stickiness/data.ts`, `DirectoryStatus.tsx`, `SavedPlacesCard.tsx`, `TrackerSummaryCard.tsx`, `useSavedOpportunities.ts` |
| 3. Hours reads | M2, M5, M6, edit-guard and rollback lows | new `src/lib/fetchAllRows.ts`, `HourTracker.tsx`, `useTrackerData.ts`, `useDashboardData.ts`, `ApplicationKit.tsx`, `HoursCsvDownload.tsx`, `hoursImportData.ts` |
| 4. Shifts | M4 | new migration (schedule source columns, partial unique index), `shiftSchedules.ts`, `pendingShifts.ts` |
| 5. Journal | M8, journal pagination | `useJournal.ts` |
| 6. Gate and auth | M7, sign-out, deletion order, admin redirect | `SignInPrompt.tsx`, `pendingSave.ts`, `useAuth.tsx`, `Settings.tsx`, `AdminOnlyRoute.tsx` |
| 7. Chunk recovery | M11, reduced motion | `App.tsx`, `main.tsx`, `ErrorBoundary.tsx` |
| 8. Jobs | H4, M9 heartbeat, M10 | new migration (`refresh_entries` exception-safe, delete trigger), `crawler/scripts/heartbeat.ts`, `.github/workflows/crawl-heartbeat.yml` |
