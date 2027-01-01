# Student analytics v2: tracking and metrics

This covers how ClinicalHours records student behaviour, the event taxonomy (with the file that should fire each event), the exact meaning of every admin metric, and the order to apply and deploy things.

Owner files:

- Client: `src/lib/tracking.ts`, `src/components/PageViewTracker.tsx`
- Ingest: `supabase/functions/track/index.ts`
- DB: `supabase/migrations/20261130000001_analytics_v2.sql` (additive) and `supabase/migrations/20261130000002_analytics_lockdown.sql` (apply last)
- External read API: `supabase/functions/student-analytics/index.ts`
- Snapshots: `supabase/functions/metric-snapshot-recompute/index.ts`

---

## 1. Architecture

```
browser (src/lib/tracking.ts)
  anon_id      localStorage "ch_anon_id"   persistent, survives login/logout
               (first run reuses the legacy device id so history stays linked)
  session_key  sessionStorage "ch_session_v2", new after 30 min idle
  first touch  captured once per session: landing_path, first_referrer_host,
               utm_source / utm_medium / utm_campaign
  queue        batched every 2s, max 25 events per request; flushed on
               visibilitychange(hidden) and pagehide with fetch keepalive
  auth         Authorization: Bearer <supabase access token> when signed in
        |
        v  POST {v:2, events:[...]}
edge function `track` (verify_jwt = false)
  - accepts the legacy single-event body AND the v2 batch
  - user_id = auth.getUser(JWT); a body user_id is honoured only for legacy
    single-event requests that send no Authorization header
    (turn off with env TRACK_ACCEPT_BODY_USER_ID=false once the old client is gone)
  - is_bot: bot UA regex, or a request with no Origin and no Referer
  - device_type / browser / os from the UA; country from cf-ipcountry /
    x-vercel-ip-country headers (IP never stored); host from Origin/Referer
  - is_internal when host is not clinicalhours.org / www.clinicalhours.org,
    or the path is /hospital*, /admin*, /analytics*, /pending-approval,
    /opportunities/:slug/admin
  - source_channel from first_referrer_host + utm_*
  - metadata over 2,000 chars is replaced with {_dropped:"oversize"}
  - rate limit: 120 events a minute per session, 1200 per address, counted in memory; busy keys also via reserve_edge_rate_limit
  - upsert ON CONFLICT (event_id) DO NOTHING
        |
        v
public.tracking_events  + BEFORE INSERT trigger tracking_events_derive()
  - flags only ever turn ON (a client cannot clear is_bot/is_internal)
  - is_internal if is_internal_user(user_id); that browser's anon_id is then
    added to analytics_internal_devices and every later event from it is internal
  - is_dup: same session_id + page_url page_view within 3s
  - legacy rows (no session_key): continue the device's session if it had an
    event in the last 30 min, else start a new one; first touch parsed from
    referrer_url / page_url
        |
        v
views   analytics_clean_events  = tracking_events WHERE NOT is_bot AND NOT is_internal AND NOT is_dup
        analytics_students      = profiles JOIN auth.users WHERE NOT is_internal_user(id)
                                  (safe columns only: no phone, stripe ids, notes)
RPCs    get_student_overview, get_student_timeseries, get_acquisition,
        get_signup_funnel, get_content_engagement, get_student_list,
        get_student_detail, get_retention_cohorts, get_data_health
        (SECURITY DEFINER; analytics_assert_admin(); EXECUTE for authenticated + service_role only)
```

### Internal accounts: `is_internal_user(uuid)`

True when any of these holds:

- the user is in `analytics_excluded_users`, which admins can insert into
- `user_roles.role` is `admin` or `moderator`
- the user is in `hospital_members`
- the user has a `clinic_members` row with `onboarding_source = 'existing_staff'`
- the `auth.users.email` matches an internal pattern: an `@clinicalhours.org`, `@example.*`, `@test.com` or `@mailinator.com` address, a local part containing `test` as a word (such as `john.test@`), or a local part starting with `clinicalhours`

### Admin guard

`analytics_is_admin_ctx()` is true in three cases:

- an authenticated user with the `admin` role
- the `service_role` JWT, which edge functions use
- a direct database session that does not go through PostgREST (SQL editor, cron, migrations)

The old `assert_admin()` let in any caller with `auth.uid() IS NULL`, which includes the anon key. The migration rewrites it to use the same check. That also closes the hole for `get_admin_dashboard_kpis` and the other old RPCs. `admin_unified_activity` and `admin_student_summary` are now gated the same way, because anon could `SELECT` them before.

---

## 2. Event taxonomy

All helpers live in `src/lib/tracking.ts`. Identity is automatic: never pass user ids, because legacy `userId` arguments are accepted and ignored. Call a helper after the action succeeds, not on intent, unless the event name says "started" or "click". Helpers never throw.

| Event | When | Properties (metadata) | Helper | Call from |
|---|---|---|---|---|
| `page_view` | pathname change, after auth resolved | `has_query?` | `trackPageView()` | **done**: `PageViewTracker.tsx` (do not call elsewhere) |
| `identify` | browser becomes a known user (once per user per tab session) | none | `identify(userId)` | **done**: `PageViewTracker.tsx` |
| `auth_viewed` | /auth mounted | `mode: signin\|signup\|reset`, `from?` | `trackAuthViewed()` | `src/pages/Auth.tsx` (mount, and when the mode tab changes) |
| `signup_started` | email sign-up submitted / Google button clicked in sign-up mode | `method: email\|google\|hospital` | `trackSignupStarted(method)` | `src/pages/Auth.tsx` |
| `signup_completed` | account created | `method` | `trackSignupCompleted(method)` (legacy `trackSignup` maps here) | `src/pages/Auth.tsx` (email, already calls `trackSignup`), `src/pages/GoogleAuthCallback.tsx` **when the user is new** (e.g. `user.created_at` within 2 min of now). Today Google signups only log `login`. |
| `login` | sign-in succeeded | `method` | `trackLogin(_, method)` | `src/pages/Auth.tsx` (existing), `GoogleAuthCallback.tsx` for returning users |
| `logout` | sign-out | none | `trackLogout()` | wherever signOut is triggered (call **before** signOut so the token is still attached) |
| `email_verified` | verification succeeded | none | `trackEmailVerified()` | `src/pages/VerifyEmail.tsx` |
| `profile_completed` | settings saved with university, graduation year and state all filled (first time) | `fields_filled[]`, `completeness?` | `trackProfileCompleted()` | `src/pages/Settings.tsx` |
| `guest_mode_entered` | "continue as guest" | `from?` | `trackGuestModeEntered()` | `src/hooks/useAuth.tsx` `enterGuestMode` (replace the direct `guest_sessions` insert, which Migration B blocks); `Auth.tsx:122` (its legacy `trackEvent("page_view",{action:"guest_mode_entered"})` is shimmed to this) |
| `opportunity_viewed` | an opportunity is opened | `opportunity_id`, `source: list\|detail\|dialog\|map\|search\|dashboard`, `position?`, `slug?` | `trackOpportunityViewed(id, {source})` | `Opportunities.tsx` (list select, existing), `OpportunityDetail.tsx` (mount, `source:"detail"`), `OpportunityDialog.tsx` (open), `MapView` marker popup |
| `opportunity_search` | debounced search settles | `query`, `result_count`, `zero_results`, `filters?` | `trackOpportunitySearch(q, count, {filters})` | `Opportunities.tsx` (existing), map search |
| `filter_changed` | a filter value changes (debounced) | `filter` (type, radius, location, state, …), `value` | `trackFilterChanged(filter, value)` | `Opportunities.tsx`, `MapView` |
| `opportunity_saved` | save succeeded | `opportunity_id`, `source` | `trackOpportunitySaved(id, {source})` | `Opportunities.tsx` (existing), `OpportunityDetail.tsx`, `OpportunityDialog.tsx`, dashboard |
| `opportunity_unsaved` | unsave succeeded | `opportunity_id`, `source` | `trackOpportunityUnsaved(id, {source})` | same places as save |
| `tracker_status_changed` | saved-opportunity status/checkbox changed (contacted, applied, heard_back, interview, …) | `opportunity_id`, `status` | `trackTrackerStatusChanged(id, status)` | dashboard tracker components |
| `outbound_apply_click` | **core conversion**: click to the opportunity's own website / application link | `opportunity_id`, `destination_host`, `source`, `label?` | `trackOutboundApplyClick(id, url, {source})` | `OpportunityDetail.tsx` website/apply link, `OpportunityDialog.tsx` "Visit website", any card "Apply" link to an external URL |
| `apply_started` | internal application opened | `position_id`, `source?` | `trackApplyStarted(positionId)` (legacy `trackApplyLinkClicked` maps here) | `OpportunityDetail.tsx` (existing), `PositionApplyPage` / `HospitalApplyPage` mount |
| `apply_submitted` | internal application submitted successfully | `position_id` | `trackApplySubmitted(positionId)` | `PositionApplyPage`, `HospitalApplyPage` |
| `hours_logged` / `hours_edited` / `hours_deleted` | experience entry created / updated / deleted | `hours`, `activity_type`, `opportunity_id?` | `trackHoursLogged({hours, activity_type, action})` with `action: created\|edited\|deleted` | `src/pages/HourTracker.tsx` and its dialogs |
| `premium_viewed` | /premium viewed or the upsell opened | `source?` | `trackPremiumViewed({source})` | `src/pages/Premium.tsx`, upsell modals |
| `checkout_started` | before calling `create-checkout-session` | `plan` | `trackCheckoutStarted(plan)` | `src/pages/PremiumPurchase.tsx` |
| `tool_used` | a tool produces a result | `tool: amcas\|competencies\|costs\|quiz\|map\|secondaries\|projects`, `action?` | `trackToolUsed(tool, action)` | `AMCASGenerator` (generate), `CompetencyMapper`, `CostSimulator`, quiz completion, `SecondaryEngine` |
| `client_error` | uncaught error / unhandled rejection (auto, 25% of page loads, ≤5 per page) | `message`, `name`, `stack` (5 lines), `source` | `trackClientError(err, {source})` | **auto** from `initTracking()`; also call from `src/components/ErrorBoundary.tsx` `componentDidCatch` with `{source:"error_boundary"}` |
| `web_vitals` | LCP, CLS, INP, FCP, TTFB (auto, 50% of page loads) | `metric`, `value`, `rating`, `path` | `trackWebVitals()` | **auto** from `initTracking()` (dynamic `import("web-vitals")`) |

The server still accepts the legacy event names (`signup`, `button_click`, `guest_conversion`, `apply_link_clicked`, `profile_incomplete_bounce`) so the old client keeps working. New code should not emit them.

Nothing is sent from `/hospital*`, `/admin*`, `/analytics*`, `/pending-approval` or `/opportunities/:slug/admin`, and nothing is sent in `vite dev` unless `VITE_ENABLE_TRACKING=true`. In dev, events are written to `console.debug`.

### Conventions for call sites

- Put ids in `opportunity_id` / `position_id` (uuid strings). Content reports join on them.
- Keep metadata small: anything over 2,000 characters is dropped server-side.
- Never put emails, names, phone numbers or free text the student typed (other than search queries) into metadata.

---

## 3. Metric definitions

All ranges are half-open, `[p_since, p_until)`, and default to the last 30 days. Buckets are UTC.

Terms used throughout:

- **visitor key** = `coalesce(anon_id::text, session_id)`
- **session key** = `coalesce(session_key::text, session_id)`
- **clean events** = `analytics_clean_events`
- **students** = `analytics_students`

Student-attributed event metrics count events whose `user_id` is NULL (anonymous) or belongs to a student.

### `get_student_overview(p_since, p_until) → jsonb`

The function returns every key below twice: once for the current period and once under `previous` for the period of equal length just before it. It also returns `since`, `until`, `previous_since` and `previous_until`.

| Key | Definition |
|---|---|
| `visitors` | `count(DISTINCT visitor key)` over clean events in range |
| `anon_visitors` | the same, restricted to events with `user_id IS NULL` |
| `sessions` | `count(DISTINCT session key)` over clean events. Legacy rows were sessionized with a 30-minute gap rule by backfill/trigger |
| `page_views` | clean `page_view` count |
| `new_signups` | `count(*) FROM analytics_students WHERE created_at` in range |
| `visitor_to_signup_rate` | `new_signups / anon_visitors` (4 dp, null when there are no visitors) |
| `active_students` | `count(DISTINCT user_id)` over clean events by students in range |
| `returning_students` | students with clean events on ≥2 distinct UTC days in range |
| `opportunity_views` | clean `opportunity_viewed` events (0 before v2 call sites ship) |
| `opportunity_page_views` | clean `page_view` where path matches `^/opportunities/[^/]+$` (works for history) |
| `searches` | clean `opportunity_search` events |
| `outbound_apply_clicks` | clean `outbound_apply_click` events |
| `apply_started` | clean `apply_started` + legacy `apply_link_clicked` |
| `saves` | `saved_opportunities` rows created in range by students (source of truth, not events) |
| `hours_logged` / `hours_entries` | `sum(hours)` / `count(*)` of `experience_entries` created in range by students |
| `applications` | `student_applications` with `submitted_at` in range by students |

### `get_student_timeseries(p_metric, p_since, p_until, p_granularity) → TABLE(bucket timestamptz, value numeric)`

- `p_granularity`: `hour` | `day` | `week` | `month`, at most 1,000 buckets. Buckets are zero-filled.
- `p_metric`: `visitors` | `sessions` | `page_views` | `signups` | `active_students` | `opportunity_views` | `outbound_apply_clicks` | `searches` | `saves` | `hours_logged` | `applications` | `wau` | `mau`. Each has the same meaning as in the overview, but per bucket.
- `wau` / `mau` = distinct students with clean events in the trailing 7 / 30 days, ending at the bucket end.

### `get_acquisition(p_since, p_until) → jsonb`

Each clean session in range is reduced to its first event, the session's first touch. For each dimension, the function returns the top 25 rows as `{key, sessions, visitors, signups}`.

Dimensions:

- `channel`
- `referrer` (`(direct)` when there is no external referrer)
- `utm_source`
- `utm_campaign`
- `landing_path`
- `device`
- `country`
- `ai_assistant`: `chatgpt` | `perplexity` | `copilot` | `gemini` | `claude` | `other_ai`, sessions with an AI-assistant first touch only

`totals` = `{sessions, visitors, signups, signups_stitched, signups_unattributed}`.

**Signups are attributed by first touch.** For each student created in range, the first touch is the earliest non-bot, non-dup event (`_analytics_first_touch`) that meets both conditions:

- it is on any browser (`anon_id`) the student ever used, or it carries `user_id = student`
- it happened no later than 1 day after signup

`stitched = true` means that first touch was an anonymous (pre-signup) event. `unknown` means no event was found, which is common for legacy accounts: before v2, the guest and logged-in device ids differed.

`source_channel` rules are in `analytics_classify_channel`, mirrored in `track/index.ts`. They are applied in this order:

1. `ai_assistant`: an AI-assistant referrer or utm_source, or utm_medium `mcp` (links returned by the MCP connector, utm_source = calling app)
2. `email`: utm_medium email/newsletter or a webmail referrer
3. `social`
4. `organic_search`: search-engine referrer or utm_source, or utm_medium organic/cpc
5. `direct`: no external referrer and no utm
6. otherwise `referral`

Before classification, these referrer hosts are ignored (treated as direct):

- the site's own host
- `*.vercel.app` and Lovable previews
- `*.supabase.co`
- `accounts.google.com` (OAuth return)
- `*.stripe.com`

### `get_signup_funnel(p_since, p_until) → jsonb`

- `visitor_steps` count distinct visitor keys with clean events in range. The steps are independent rather than strictly ordered:
  - `landed`: any event
  - `viewed_opportunities`: `opportunity_viewed`, `opportunity_search`, or a page view of `/opportunities*` or `/map*`
  - `auth_viewed`: `auth_viewed`, or a page view of `/auth*`
  - `signup_started`
  - `signed_up`: the browser belongs to an account created in range
- `student_steps` follow the cohort of student accounts created in range:
  - `signed_up`
  - `verified`: `email_confirmed_at` set
  - `activated_7d`: a save or experience entry within 7 days of signup
  - `applied`: any of an `outbound_apply_click` / `apply_submitted` event, a `student_applications` row, or `saved_opportunities.applied = true`
- `guest`:
  - `entered` = visitor keys with `guest_mode_entered`, or the legacy page_view with `metadata.action = guest_mode_entered`
  - `converted` = those browsers that ever sent an event with a `user_id`

### `get_content_engagement(p_since, p_until) → jsonb`

- `top_opportunities` (25): for each `opportunity_id`, the counts below. Rows are joined to `opportunities` (`name`, `slug`, `type`, plus `city` and `state` split from `location`) and ordered by views, then saves, then apply clicks.
  - `views` and `viewers`: from `opportunity_viewed`
  - `saves`: `saved_opportunities` rows in range
  - `apply_clicks`: from `outbound_apply_click`
- `top_searches` (25): lower-cased query → `count`, `visitors`, `avg_results`
- `zero_result_searches` (25): searches with `result_count = 0` or `zero_results = true`
- `top_pages` (30): page views and visitors by path. `/apply/:id` and `/waitlist/:slug` are collapsed into single rows
- `filter_usage`, `tool_usage`: counts by `metadata.filter` and `metadata.tool`

### `get_student_list(p_search, p_segment, p_sort, p_limit, p_offset) → TABLE(...)`

The function pages server-side (`p_limit` from 1 to 200). `p_search` matches name, email or university with ILIKE.

Returned columns:

- `user_id`, `full_name`, `email`, `university`, `graduation_year`, `state`
- `joined_at`
- `last_seen_at` = greatest(`auth.users.last_sign_in_at`, last clean event)
- `sessions_30d`, `saves`, `apply_clicks` (outbound), `hours_logged`, `applications`
- `is_premium`, `segment`
- `total_count`: the count after filtering, identical on every row

Segments, checked in this order:

1. `new`: joined in the last 14 days
2. `never`: no activity recorded more than 1 day after joining
3. `active`: last seen ≤7 days ago
4. `cooling`: last seen 8 to 30 days ago
5. `dormant`: last seen more than 30 days ago

`p_sort` is one of `last_seen` (default), `joined`, `name`, `saves`, `hours`, `sessions`, `apply_clicks` or `applications`. All sorts are descending except `name`.

### `get_student_detail(p_user_id) → jsonb`

Returns these keys:

- `profile`: safe columns, plus email, last sign-in, email confirmation and `is_internal`
- `first_touch`
- `stats`
- `timeline`: the latest 300 items, merging clean events (including pre-signup events on the student's browsers, flagged `pre_signup`), saves, experience entries and applications
- `saves` (up to 200)
- `experience` (up to 200)
- `applications` (up to 100)

Returns NULL for an unknown id.

### `get_retention_cohorts(p_weeks = 12) → TABLE(cohort_week, cohort_size, week_offset, active_users, retention)`

- A cohort is the set of students grouped by the UTC week (Monday) they signed up, covering the last `p_weeks` weeks (at most 52).
- A student counts as active in a week if any of these happened that week: a clean event, a save, an experience entry, or their latest sign-in.
- Week 0 is 100% by definition.

### `get_data_health() → jsonb`

Returns:

- `last_event_at`, `last_clean_event_at`, `last_v2_event_at`, `first_event_at`
- `totals` {`events`, `clean`, `bot`, `internal`, `dup`, `v2_events`, `unsessionized`}
- `last_7d` {`total`, `clean`, `bot`, `internal`, `dup`, `pct_filtered`, `pct_bot`, `pct_internal`, `pct_dup`}
- `event_types_7d` (clean)
- `zero_days_90d` and `zero_day_ranges`: complete UTC days in the last 90 with zero clean events, including the outage
- `known_gaps`: the documented 2026-10-30 to 2026-11-23 outage
- `students`, `internal_accounts`

Show this as a trust strip on the admin page, and shade `zero_day_ranges` on every chart.

### Other changes

- `admin_unified_activity` reads clean tracking events with the real emitted names: login, signup, signup_completed, email_verified, profile_completed, guest_mode_entered, opportunity_saved and unsaved, tracker_status_changed, outbound_apply_click, apply_link_clicked, apply_started, apply_submitted, hours_logged, checkout_started.
- `metric-snapshot-recompute` makes these changes:
  - uses `analytics_students` for `total_students`
  - uses `get_student_overview` for `active_students_7d` (no more 1000-row cap)
  - fixes `hospital_accounts.account_status`
  - drops the non-existent `opportunities.is_active` filter
  - reports insert errors
- `student-analytics` makes these changes:
  - accepts the token only in the `x-api-token` or `Authorization: Bearer` header; a `?token=` request gets a 400
  - never logs request params
  - exposes the v2 reports (`report=`) and allowlisted datasets with fixed column lists (`dataset=`), never raw profiles, phone numbers, Stripe ids or notes
  - maps the old `analytics=kpis|timeseries|funnel|student|cohort` names onto v2 reports

---

## 4. Apply and deploy order

1. **Migration A**: `supabase/migrations/20261130000001_analytics_v2.sql`. It is additive, so the old client and old `track` keep working.
   - What it does:
     - adds columns
     - installs the trigger, which also classifies rows from the old client
     - runs a one-time UPDATE backfill (no deletes; about 96k rows, a few seconds; inserts wait briefly on the table lock)
     - creates the views and RPCs
     - hardens `assert_admin()`
     - gates the admin views
   - Re-running is safe. `SELECT public.analytics_backfill_events('<since>')` can be re-run later as service_role or from the SQL editor.
2. **Deploy edge functions**: `track`, `student-analytics`, `metric-snapshot-recompute`. `track` still accepts the old payload.
3. **Regenerate Supabase types** so the new RPCs are typed for the admin UI (`src/integrations/supabase/types.ts`).
4. **Deploy the web client** with the new `src/lib/tracking.ts` / `PageViewTracker.tsx` and the call sites.
5. **Verify**: new rows have `event_id IS NOT NULL`, and `get_data_health().last_v2_event_at` is recent.
6. **Migration B**: `supabase/migrations/20261130000002_analytics_lockdown.sql`. It drops the anon INSERT policies on `tracking_events` and `guest_sessions` and revokes direct writes. Apply it only after step 5. First, `useAuth.enterGuestMode` must stop inserting into `guest_sessions` and call `trackGuestModeEntered()` instead.
7. After a few weeks, once old tabs are gone, set the edge env `TRACK_ACCEPT_BODY_USER_ID=false`.

### Known limitations

- Before v2, guest and logged-in browsing used different device ids, so pre-signup attribution for legacy accounts is mostly `unknown` or `direct`.
- `opportunity_viewed`, `outbound_apply_click`, search and filter events have no history; production never shipped them. Content and funnel numbers start when v2 call sites deploy.
- Country is only recorded for v2 rows.
- No events exist for 2026-10-30 to 2026-11-23.
- `analytics_students` evaluates `is_internal_user` for each profile. That is fine at about 1k students; materialize it if the student base grows by orders of magnitude.
