# Brief: admin and analytics gaps

Summary:
1. The admin has Growth and usage, a one-page student profile with a timeline, a Feedback page, and an account-gate card.
2. The gate card undercounts "shown" and "clicks", so conversion is unreliable.
3. Several useful records are not stored: contact-form submissions, the original resume file name, private admin notes.
4. Day buckets use US Central time in the admin; some tables still store UTC.
5. `tracking_events` has no retention rule, and the history has a hole from Oct 30 to Nov 24.

## Goal

Make the admin numbers trustworthy enough to decide on, and close the small gaps that hide what students do.

## Why now

The account gate and the new landing page need evidence. The north-star number is week-2 return. A gate card that cannot count its own denominator cannot judge the gate.

## What the admin has (verify in `src/pages/analytics/` and `src/pages/AdminDashboard.tsx`)

- Growth and usage (`GrowthPage.tsx`, RPCs `get_growth_overview`, `get_growth_breakdown`, `get_product_usage`), Acquisition, Content, Retention (`get_retention_cohorts`), Email, Overview.
- Students list with filters and a student profile page (`StudentsPage.tsx`, `StudentProfilePage.tsx`; RPCs `admin_student_list`, `admin_student_profile`, `admin_student_timeline`, `admin_student_usage`, `admin_student_survey`).
- Feedback page (`FeedbackPage.tsx`; `admin_list_feedback`, shows who sent it).
- Account-gate card on Growth.
- Ops tools: Email tab, Listing tools (`admin_listing_reports`, `admin_listing_checks_usage`, `admin_set_live_checks`).
- Test personas (`ch-persona-*`) and internal users are excluded from analytics (`is_internal_user`). Bots are excluded (`is_bot`); Google's GoogleOther fetcher is flagged as bot.

## Gaps and ideas

1. **Gate shown and clicks undercounted.** The card reads `get_product_usage`, which only counts events tied to a student account. Fix: a small SQL function counting `tool_used` events with `metadata->>'tool' = 'wall'` by action from `analytics_clean_events` without the student filter. Details in `docs/product/2026-12-account-wall.md`, "Measurement".
2. **Private admin notes and tags on a student.** Not built. Needs a table with admin-only RLS and a log row in `admin_log_student_access`.
3. **Contact-form submissions are not stored.** They only email (and email is off). Add a table and an admin list, or the messages are lost.
4. **Original resume file name is not stored.** Admin sees only the stored object path.
5. **UTC day buckets.** The admin analytics moved to US Central (`20261215000100_analytics_central_time.sql`); check every card and `analytics_day` users for consistency, and the student-facing "Checked today" date (round 7 found a UTC date issue; fix is in `fix/r7`).
6. **`tracking_events` retention.** About 110k rows since 2026-01-26 on a 500 MB free database. `run_retention` (migration `20261206000400_retention.sql`) trims crawler checks and cron logs and deliberately does not touch `tracking_events` (owner decision). Decide what to keep and whether to roll up.
7. **Event history gap, Oct 30 to Nov 24.** Page views are missing. Do not compare Oct with Nov without noting it. Cause not recorded in the repo.
8. **Journal text is deliberately hidden from admins.** Privacy decision (owner asked to confirm whether admins may ever see it; the current answer is no). Keep it that way unless the owner says otherwise.
9. **Bot visibility.** Bot rows are dropped at write time since 2026-12-01 (free-tier load), and AI crawlers never ran our JavaScript beacon anyway. Real crawler counts need Vercel logs (see `aeo-investigation.md`).
10. **Heartbeat.** `analytics-heartbeat.yml` runs daily; confirm it opens an issue when events stop.

## First steps

1. Write the SQL function for gate events (item 1), test it as an authenticated admin role and as a student (a student must not call it), apply by hand, add it to the card.
2. Pull the gate funnel after one week of data and record it in `docs/product/`.
3. Decide with the owner on items 2, 3 and 6 before building them.

## Files and tables

`src/pages/analytics/*`, `src/components/admin/*`, `src/lib/accountWallTracking.ts`, `src/lib/tracking.ts`, `supabase/functions/track/index.ts`, `tracking_events`, `analytics_excluded_users`, `analytics_internal_devices`, `admin_*` RPCs.

## Definition of done

Gate card shows a true denominator on live data; each gap is either shipped, or written down with an owner decision. `docs/HANDOFF.md` updated.

## Constraints

Admin RPCs must check `is_super_admin()` or the admin role, and be tested as an authenticated non-admin (must fail). Never trust `user_metadata`. Do not expose journal text. Cheap queries only.

## What NOT to do

Do not add admin features nobody asked for. Do not remove the test-account exclusion. Do not store extra personal data to make charts prettier.
