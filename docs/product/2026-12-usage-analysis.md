# Usage analysis: what students actually do on ClinicalHours

Written 2026-12-02 (data pulled about 17:45 UTC) from the production database, read-only. Nothing was changed, sent or scheduled.

## Read this first

You came in with three beliefs. Here is what the data says about each.

| Your belief | Verdict | Plain version |
|---|---|---|
| "Most people never make it past onboarding" | **Mostly a measurement gap, but the underlying problem is real and bigger** | Until 2026-12-01 there was no onboarding to fail: only 2 of 1,056 older accounts have `onboarding_complete = true`. The new setup dialog has 4 completions, 0 skips and 1 miss among 5 sign-ups on 2026-12-02 (UTC). That is too few to judge. What the older data shows is a drop *after* sign-up: 83% land on the dashboard within an hour, but only 17% ever fill in a school, 7% pick a path, 9% come back on a later day. |
| "Most people just save" | **No. Under 1 in 12 save.** | 88 of 1,066 students (8.3%) have ever saved a place. 12 (1.1%) have ever logged hours. Saving is the most common action, but 91.7% of accounts never do it. |
| "People who save should be told when places open" | **Right idea, tiny audience today, held back by missing status data** | 85 of the 88 savers have at least one saved place that is not open right now. But 83% of saved places have no usable status at all, and only 28 savers have agreed to opening emails. Worth building, but it will fire rarely until status coverage improves. |

Three findings you did not ask about, and that matter more than the above:

1. **90% of students are active on exactly one day, ever.** 824 of 921 students with any signed-in activity were seen on only one calendar day. The first session is the whole product for most people.
2. **Return rates fell off a cliff.** About 12% of the March to July sign-ups came back later. Sep to Nov sign-ups: 2.2% for the non-applicants. The 73 people who signed up 2026-11-25 to 11-28: none have signed in again (0 of 73, 4 to 7 days later).
3. **The one thing that clearly brings people back is an in-product application to a partner clinic.** 14 of 25 students who submitted one came back (56%), against 6.6% of everyone else. There are only 11 partner-linked listings out of 26,584.

## How to read the numbers

**Who counts as a student.** `auth.users` rows where `NOT public.is_internal_user(id)` and the email is not a `ch-persona-*` address. That is **1,066 accounts** (770 Google = 72%, 296 email = 28%). The 19 persona accounts are already flagged internal, so the second filter changes nothing; I kept it as a belt and braces check.

**Where numbers come from.** Two kinds of source, and they cover very different time spans:

| Source | Covers | Use it for |
|---|---|---|
| Tables (`saved_opportunities`, `experience_entries`, `profiles`, `student_applications`) | Full history, March 2026 on | Anything about saving, hours, profile, applications. These are the numbers to trust most. |
| `tracking_events` page views and logins with a user id | 2026-03-10 on, **blank from 2026-10-30 to 2026-11-23** | Did a student reach a page; did they come back. |
| `tracking_events` feature events (`opportunity_search`, `opportunity_viewed`, `outbound_apply_click`, `tool_used`, `opportunity_saved`) | **Only 2026-11-30 on (saves: 2026-12-02 on)** | Search and listing behaviour. About 3 days of data. Treat as a first look, not a trend. |

**Clean events.** `NOT is_bot AND NOT is_internal AND NOT is_dup`. Then I also removed about 610 sessions that look like an unflagged crawler (section 8). Where a number uses events, the period is stated next to it. All times are UTC.

**Other definitions.**
- *Returned* = any signed-in event (page view, login, listing view, search, hours, tool) on a later calendar day than sign-up, cross-checked against `auth.users.last_sign_in_at` (which does not depend on tracking and does not have the gap).
- *Saved* = a row in `saved_opportunities`. *Logged hours* = a row in `experience_entries`.
- *Status today* = `directory.effective_status` rules applied to `directory.entries_mv`, best program per listing: `accepting` / `opening_soon` / `rolling` / `closed` / `unknown`, plus "no program row" (the crawler found no program page for that listing).
- A listing counts as **open now** when its effective status is `accepting` or `rolling`.

**How sure.** Each finding is tagged High (large sample, from tables), Medium (decent sample, one proxy), or Low (under about 30 people or about 3 days of events). Low means "look, don't decide".

---

## 1. Onboarding

### 1.1 The funnel as it can actually be measured

Sign-ups from 2026-03-10 on (n = 1,008). Page steps use page views with a user id. Actions use the tables.

| Step | Students | Share of sign-ups |
|---|---|---|
| Signed up | 1,008 | 100% |
| Saw `/dashboard` within 1 hour | 839 | 83.2% |
| Saw `/dashboard` at any time | 864 | 85.7% |
| Opened `/settings` at any time (the only place to fill the profile before 12-01) | 231 | 22.9% |
| Filled a school (all 1,066 accounts) | 184 | 17.3% |
| Picked a path (all 1,066) | 79 | 7.4% |
| Saved a place | 86 | 8.5% |
| Opened `/hours` | 47 | 4.7% |
| Logged hours | 10 | 1.0% |
| Wrote a journal entry (all external accounts) | 0 | 0% |
| Added a tracker row (all external accounts) | 0 | 0% |

Journal and tracker launched 2026-12-02, so zero is expected. They are not evidence of low interest yet.

**What the data says.** Most people do reach the dashboard. The loss is between "arrived" and "did anything": 83% reach the dashboard, 8.5% save a place, 1% log hours, and 77% never open settings.
**How sure.** High for the shape (n = 1,008, from tables). Medium for the page steps (event coverage has a hole, see section 8).
**What it suggests.** The problem is not that people cannot find onboarding. For nearly all of history there was nothing on the dashboard that asked them for anything or showed them a reason to stay.
**Cheapest change.** Already built (setup dialog, setup strip, checklist). The change is to measure it properly, see change 1 at the end.

### 1.2 The new setup dialog (live from about 2026-12-02 00:36 UTC)

There is **no "dialog shown" event**, only `step_saved`, `completed` and `skipped`. So "saw the dialog, then closed at step 1" cannot be measured today. What can be said, for the 5 external sign-ups on 2026-12-02 (UTC):

| | Count |
|---|---|
| Signed up | 5 |
| Reached `/dashboard` (where the dialog opens) | 4 |
| Finished the dialog (`completed`) | 4 |
| Skipped (`skipped`) | 0 |
| Never reached `/dashboard`, so never saw it | 1 (an email sign-up that went `/check-email` to a search) |

Time from account creation to finishing: 78, 96 and 161 seconds for three of the four, and 17 seconds for one (possibly an unflagged tester).

`profiles.onboarding_complete` over time (external accounts):

| Cohort | Sign-ups | `onboarding_complete = true` |
|---|---|---|
| Jan to Nov 2026 | 1,056 | 2 |
| 2026-12-01 | 5 | 0 (dialog not live yet) |
| 2026-12-02 | 5 | 4 |

**How sure.** Low. Five people. "4 of 4 who saw it finished" is not a completion rate, it is a first look at a working dialog.
**What it suggests.** Nothing has gone wrong yet. Do not claim success or failure until about 50 sign-ups have passed through it.
**Cheapest change.** Add a `dialog_shown` event (one line in `FirstRunFlow.tsx` where `setOpen(true)` is called) and a `step_viewed` event per step, so a drop at a specific step shows up. Metric in the ranked list.

### 1.3 Who never gets the dialog: people sent back to a listing

The dialog opens only on `/dashboard`. Anyone who signs up from a "Sign in to save" or "find the application" prompt is returned to the listing they came from, not to `/dashboard`.

Sign-ups 2026-11-30 to 12-02 (n = 11, so Low confidence):

| | Google | Email |
|---|---|---|
| Sign-ups | 7 | 4 |
| First page after sign-up was the listing they came from | 6 | 0 |
| Eventually reached `/dashboard` | 5 of 7 | 2 of 4 |
| Never reached `/dashboard` | 2 (sign-ups at 11-30 23:23 and 12-01 19:44) | 2 (one went to `/hours`, one to a ZIP search) |

Before 2026-11-30, this cannot be measured: only 58 of 1,008 sign-ups (6%) have any page view recorded under the same browser id before the account was created. The older tracker did not record pre-login browsing in a way that links to the account.

**How sure.** Low (n = 11) for the split, High that the pre-sign-up trail is missing for 94% of history.
**What it suggests.** Some Google sign-ups skip the dialog by design (they return to a listing), and so far 4 of 11 never saw `/dashboard` at all. `SetupStrip` covers `/opportunities`, `/map`, `/journal`, `/tracker`, `/hours` and `/kit`, but not individual listing pages.
**Cheapest change.** Show the slim setup strip on listing pages too for signed-in students whose setup is not finished. Measure with change 4.

### 1.4 Split by sign-up method and device

Sign-ups from 2026-03-10 (n = 1,008) for steps; all 1,066 for saves and hours.

| | Google | Email |
|---|---|---|
| Accounts (all time) | 770 | 296 |
| Reached dashboard within 1h | 84.5% (650 of 769) | 79.1% (189 of 239) |
| Opened settings | 21.8% | 26.4% |
| Saved a place (all time) | **5.7%** (44) | **14.9%** (44) |
| Saved, sign-ups Mar to Sep | 6.0% | 19.7% |
| Saved, sign-ups Oct to Dec | 5.0% | 10.7% |
| Logged hours (all time) | 5 | 7 |

| Device of first event (sign-ups Mar 10 on) | Accounts | Reached dashboard in 1h | Saved | Logged hours |
|---|---|---|---|---|
| Desktop | 668 | 94.9% | 10.2% | 7 |
| Mobile | 226 | 83.2% | 5.8% | 1 |
| Tablet | 18 | 17 of 18 | 2 | 0 |
| No event found | 96 | n/a | 3 | 2 |

**What the data says.** Email sign-ups save at 2 to 3 times the rate of Google sign-ups, in every period. Desktop saves at nearly twice the mobile rate.
**How sure.** Medium. Large samples, but people self-select into each method and device, so this is a pattern, not a cause.
**What it suggests.** One-click Google sign-up brings in a lot of low-intent people (72% of accounts). Email sign-up takes effort, so it filters for people with a goal. Do not conclude "remove Google".
**Cheapest change.** None on this alone. It matters for how to read every other metric: report Google and email separately.

### 1.5 Entry page: where did people sign up from?

**Not answerable for history, thinly answerable for the last 3 days.**

- 94% of sign-ups have no recorded page before the account existed (section 1.3).
- Sessions 2026-11-30 to 12-02 (clean, crawler-like sessions removed, 419 sessions):

| Landing page type | Sessions | One page view only | Signed up |
|---|---|---|---|
| Home `/` | 174 | 60 | 6 (3.4%) |
| `/opportunities` list | 35 | 32 | 0 |
| A listing page | 59 | 53 | 0 |
| SEO hub or guide | 122 | 114 | 0 |
| `/auth` direct | 15 | 11 | 0 |
| Other | 14 | 13 | 0 |

(The `signup_completed` event undercounts Google sign-ups, so treat 6 as a floor. Accounts actually created in the window: 11.)

**How sure.** Low. Three days and 11 sign-ups.
**What it suggests.** Visitors who land on a listing or an SEO page almost never go further (93% leave after one page). The home page produces nearly all the sign-ups in this window.
**Cheapest change.** Record the entry page on the account at sign-up (change 1). Without it you will never know which pages earn sign-ups.

### 1.6 Time from sign-up to first action

| Action | Students | When |
|---|---|---|
| First save | 88 | Median **4 minutes** after sign-up. 69 (78%) within 10 min, 78 (89%) within a day, 4 in days 1 to 7, 6 after a week. |
| First hours | 12 | 10 of 12 on the day they signed up. 2 later. |

**What the data says.** If someone is going to act, they act in the first session. Nobody warms up over a week.
**How sure.** High.
**What it suggests.** First-session design is the whole game. Anything meant to help a new student has to be in front of them in the first 10 minutes.

### 1.7 People who finish setup versus people who skip

No one has skipped yet (0 `skipped` events), so there is no skip group. The closest comparison is "filled any profile field" versus "filled none", for sign-ups old enough to measure (n = 924, return within 28 days):

| | Students | Returned |
|---|---|---|
| Filled at least one profile field | 196 | 42 (21.4%) |
| Filled none | 728 | 23 (3.2%) |

**How sure.** Low as a cause. A student who comes back is more likely to fill the profile, so the arrow could point either way.
**Cheapest change.** None. Re-run this once the dialog has 50 or more completions and a `dialog_shown` event.

---

## 2. Saves, and the "tell me when it opens" idea

### 2.1 How many save, how much, how soon

All time, 88 savers, 464 saves, 425 different places (March to 2026-12-02).

| Saves per saver | Students | Saves |
|---|---|---|
| 1 | 30 | 30 |
| 2 | 11 | 22 |
| 3 to 4 | 23 | 78 |
| 5 to 9 | 13 | 77 |
| 10 or more | 11 | 257 (55% of all saves) |

Median 3 saves, mean 5.3, largest 80 (one student saved 78 places in Utah). Saves by sign-up month: 12.8% (Apr), 13.5% (May), 7.9% (Jun), 3.4% (Jul), 6.7% (Oct), 4.1% (Nov).

**How sure.** High. From the table.
**What it suggests.** Saving is a first-session, low-count habit. A few heavy users carry most of the saves, so averages mislead.

### 2.2 From where, what kind, which states

- **Source (list / detail / map / dashboard):** only 7 `opportunity_saved` events exist (all 2026-12-02, all `source = list`). Everything earlier was not recorded. This cannot be answered yet. Low.
- **Type of saved place:** hospitals 366 saves (77 students), clinics 95 (47), hospice 2, EMT 1. By category: hospital 426 of 464 (92%), clinic 18, free clinic 9, other 9, hospice 2.
- **States (saves, students):** TX 124 (24), UT 78 (1 student), CA 39 (11), OH 32 (5), WA 19 (2), GA 19 (3), KS 18 (1), MO 18 (2), FL 12 (5), PA 12 (4).

**What it suggests.** Students save hospitals. Hospices, EMT and non-hospital clinics are barely used, even though the directory has them.

### 2.3 Do saved places have a status?

Effective status today, per saved place (425 places):

| Status | Saved places | Share | Whole directory (26,025 listings) |
|---|---|---|---|
| No program row (crawler found no program page) | 249 | 58.6% | 80.7% |
| Unknown | 103 | 24.2% | 14.2% |
| Rolling | 64 | 15.1% | 4.1% |
| Opening soon | 7 | 1.6% | 0.3% |
| Closed | 2 | 0.5% | 0.5% |
| Accepting | 0 | 0% | 0.2% |

**How sure.** High for the counts. Note the crawler has been running for one day, so these shares will move.
**What it suggests.** About 83% of what students save has no usable status. Students already save places that are slightly better covered than the average listing (15% rolling versus 4%), probably because search surfaces them, but it is still thin.

### 2.4 The "tell me when it opens" audience

Students with at least one saved place that is **not open right now**: **85 of 88 (96.6%)**.

| Group | Students |
|---|---|
| Savers | 88 |
| Have at least one saved place not accepting or rolling | 85 |
| Have only places with no usable status (unknown or no row) | 60 (68%) |
| Have at least one place with a known `opening_soon` or `closed` status | 5 |
| Have at least one place that is open now (rolling or accepting) | 26 |
| Have all places open now | 3 |
| Have agreed to opening emails (`email_preferences.openings = true`) | **28 (32%)** |

Of all 1,066 students, 150 (14.1%) have `openings = true`. All 158 rows in `email_preferences` were created on 2026-12-02 by a backfill from the old "email me about new places" checkbox, so this is old consent, not consent to the new alerts.

**How sure.** High for counts. The key limit is not the audience, it is the data: for 68% of savers the system cannot say whether any of their places has opened.
**What it suggests.** Build it, but fix status coverage first or alongside (change 6). A "notify me" feature that has no status to react to is silent. Also remember sending is currently off.
**Cheapest change.** Add a "Tell me when this opens" toggle on any listing that is not open now, writing to the existing `email_preferences.openings` plus a per-listing watch row. Do not email anyone until the sending pipeline is on.

### 2.5 How many saved places changed status in the crawler history

The crawler's first run was 2026-12-01, so history is one day deep.

- 3,383 page checks on 2026-12-01 across 3,318 pages. 469 changes, but 457 of them are `unknown` becoming something (first discovery, not a real change).
- Real changes from a known status: **12** page-level changes (7 `accepting` to `unknown`, 2 `rolling` to `unknown`, 1 `accepting` to `rolling`, 1 `accepting` to `opening_soon`, 1 `opening_soon` to `unknown`). That is 0.4% of pages checked.
- `directory.status_history_v` lists 94 listings with a change. 35 of the 425 saved places appear there. This is an upper bound: one page covers many listings in a hospital system.

**How sure.** Low. One day of history. We cannot yet say how often statuses change.
**Cheapest change.** Nothing. Wait two to four weeks, then count real changes per 100 saved places per week. That number decides whether alerts will be useful or rarely fire.

### 2.6 Outbound apply clicks per saver

From 2026-11-30 (clean events, crawler removed), 100 `outbound_apply_click` events, of which only **5 came from signed-in users** (49 distinct browsers clicked). So clicks per saver cannot be computed. What can be said, by status of the listing viewed:

| Listing status today | Sessions that viewed it | Sessions that clicked apply |
|---|---|---|
| No program row | 110 | 37 (34%) |
| Unknown | 57 | 23 (40%) |
| Rolling | 18 | 6 (33%) |
| Opening soon, accepting, closed | 5 in total | too few |

**How sure.** Low. Three days, and statuses are mostly unknown.
**What it suggests.** Nothing about status yet. A known "open now" label cannot be tested on 18 sessions.

### 2.7 What savers do next

All 88 savers, 464 saves:

| Next step | Students | Rows |
|---|---|---|
| Still just "Saved" | most | 462 |
| Marked Applied | 1 | 1 |
| Marked Accepted | 1 | 1 |
| Set a deadline, reminder, contact flag, interview flag or note | 0 | 0 |
| Logged hours (any) | 6 | |
| Logged hours linked to a place | 5 | 10 entries |
| `reminders` table | 0 rows | |

Saver to applied: 1 of 88 (1.1%). Applied to accepted: 1. Accepted to logged hours: not observed.

**How sure.** High. From the table.
**What it suggests.** Save is a dead end today. The saved list does not lead to a next step, so it is a bookmark. This is where the product loses people who showed intent.
**Cheapest change.** On the saved list, show one next step per place ("Open their application page" with a "Mark applied" button right after the click). 1 of 88 is the number to beat.

### 2.8 The in-product application: a strong signal

42 applications exist in `student_applications`; 30 from 25 external students (2026-04-10 to 10-18): 16 new, 7 rejected, 5 accepted, 2 under review. 99 external students (9.3%) opened an `/apply/` page, more than the 88 who saved anything.

| | Students | Returned later |
|---|---|---|
| Submitted an in-product application | 25 | 14 (56%) |
| Did not (signed up 8+ days ago) | 957 | 63 (6.6%) |

Only 1 of the 25 also saved a place.

**How sure.** Medium. 25 people. The difference is large enough to take seriously, and the mechanism is plausible (an application in flight gives you a reason to return).
**What it suggests.** The product's stickiest feature is not saving or hours. It is applying inside the product to a partner clinic. There are 11 partner-linked listings in a directory of 26,584.
**Cheapest change.** Surface the 11 partner clinics in search results and on the dashboard ("Apply here, answers in the app"), and make `/my-applications` reachable from the main nav for anyone who has applied.

---

## 3. Hours, journal and imports

### 3.1 Who logs hours

12 external students ever logged hours (1.1%); 80 entries; 520 hours.

| | |
|---|---|
| Entries per logger | median 2.5, mean 6.7, range 1 to 23 |
| Free-text place | 70 of 80 entries (87.5%) |
| Linked to a listing | 10 of 80 (12.5%), from 5 students |
| First entry on the sign-up day | 10 of 12 |
| Also saved a place | 6 of 12 |
| Path set | 1 of 12 (the rest blank) |

The 4 heaviest loggers (23, 19, 12 and 10 entries) saved nothing; between them they hold 64 of the 80 entries and 393 of the 520 hours. One of them signed up on 2026-12-01, went straight to `/hours` from a "Sign up" link there, and typed in 19 shifts in 15 minutes.

**How sure.** Medium for the pattern, Low for any single group (12 people).
**What it suggests.** Hours is a separate need from saving. People who come to log hours are often adding hours they already have, one shift at a time. That is the exact use case for bulk import.
**Cheapest change.** Put "Add hours you already have" on the first screen after sign-up when the person arrived from `/hours`, and offer paste/CSV import there (change 5).

### 3.2 Do students already have hours elsewhere?

Yes, and mostly not in the tracker.

| Evidence | Students | Note |
|---|---|---|
| Profile `clinical_hours` greater than 0 | 37 (3.5%) | Claim **9,687 hours** in total; values 3 to 1,000 |
| Of those, also logged in the tracker | **1** | |
| Of those, uploaded a resume | 20 | |
| Resume uploaded (all students) | 65 (6.1%) | 16 of them saved places; 2 logged hours |

**How sure.** Medium. Self-reported numbers, 37 people.
**What it suggests.** Students arrive with hours already earned (for example 9,687 claimed, 520 tracked), and the tracker holds about 5% of that. Import is the missing bridge, and the resume (65 files) is a ready source.

### 3.3 Journal and imports

| Measure | Value |
|---|---|
| Journal entries by external students | **0** (31 rows exist, all 17 accounts internal, all created 2026-12-02 00:00 to 05:59 UTC) |
| Of those, `import_paste` | 9 rows, 2 accounts, internal |
| Tracker items by external students | 0 (9 rows, 3 internal accounts, 2026-12-02) |
| Events for `csv_import`, `import_completed`, `llm_prompt_copied` | **0 rows, any user, since 2026-11-30** |
| Imports started versus completed | cannot be measured: no "started" event, and the "completed" events were not recorded even for the internal imports |

**How sure.** High that there is no external usage so far. These features are under 24 hours old.
**What it suggests.** Do not read "no one imports" as rejection. Nobody has had time, and the tracking for it is not showing up (section 8). Judge imports after one to two weeks and after the events are verified.
**Cheapest change.** Verify the import events fire in production with a test account, then re-run in two weeks (change 1).

---

## 4. Retention

**Definitions.** *Week 1* = a signed-in event on days 1 to 7 after sign-up; *week 2* = days 8 to 14; *week 4* = days 22 to 28. Only people old enough are counted. Cross-checked with `last_sign_in_at`.

### 4.1 Overall (sign-ups 2026-03-10 to 11-24, n = 924)

| Returned in | Students | Share |
|---|---|---|
| Week 1 | 38 | 4.1% |
| Week 2 | 23 | 2.5% |
| Week 4 | 6 | 0.6% |
| Any later day (to 12-02) | 87 | 9.4% |

Week 2 and 4 are undercounted for cohorts after 2026-10-02 because the event gap (10-30 to 11-23) hides their return. So the sign-in check below is better for recent cohorts.

### 4.2 By sign-up month, using sign-in dates (no event gap)

| Cohort | Accounts | Signed in again on a later day | Share |
|---|---|---|---|
| Mar | 51 | 9 | 17.6% |
| Apr | 86 | 9 | 10.5% |
| May | 185 | 23 | 12.4% |
| Jun | 191 | 23 | 12.0% |
| Jul | 146 | 18 | 12.3% |
| Aug | 19 | 0 | 0% |
| Sep | 53 | 3 | 5.7% |
| Oct | 193 | 4 | **2.1%** |
| Nov (mostly 11-25 to 11-28) | 74 | 0 | **0%** (all 4 to 7 days old) |

Recent weekly cohorts (events, so Oct cohorts are undercounted for weeks 2 and 4): week of 09-28 n = 50 (1 returned in week 1), 10-05 n = 75 (2), 10-12 n = 50 (0), 10-19 n = 31 (1), 10-26 n = 21 (0), 11-23 n = 73 (0 so far).

Excluding the 25 in-product applicants, Mar to Jul sign-ups returned at 67 of 734 (9.1%); Sep to Nov sign-ups at 7 of 320 (2.2%). So the fall is not just the applicants leaving.

**How sure.** High that recent cohorts return far less than spring ones (hundreds of people). Medium on the cause, which the data cannot name.
**What it suggests.** Something changed after July: traffic source and intent, the product, or both. The 11-25 to 11-28 burst (73 sign-ups in 4 days after 26 days of none) brought people who looked at listings (68 of 73) and then vanished. No UTM, so the source is unknown.
**Cheapest change.** Record the entry page and campaign on every account (change 1). Then compare returning rates by source.

### 4.3 What the first day predicts

Sign-ups from 2026-03-10 that are at least 29 days old (n = 924), returned within 28 days:

| First-day action | Students | Returned |
|---|---|---|
| Browse only (no save, no hours) | 846 | 57 (6.7%) |
| Saved on day 0 | 69 | 6 (8.7%) |
| Logged hours on day 0 | 4 | 2 |
| Both | 5 | 0 |

**How sure.** Low. The save and hours groups are too small to tell from browsing.
**What it suggests.** Saving does not by itself predict coming back. A save with nothing after it (section 2.7) is not a hook. "Search only" cannot be measured (search events start 2026-11-30).

### 4.4 Frequency and resurrection

Among 921 students with any signed-in activity: 824 (89.5%) were active on one day only, 68 on two days, 22 on three or four, 7 on five to nine, none on ten or more. 97 were active on two or more days; 36 came back after a gap of 14 days or more; **24 came back after 30 days or more**.

**How sure.** Medium (event gap affects the Oct and Nov part).
**What it suggests.** Coming back after a long gap does happen (24 people) with no prompt at all. A single well-timed reminder has something to work with.

---

## 5. Search and discovery

All from 2026-11-30 to about 12-02 17:40 UTC, clean events, 3 days. One Android Chrome mobile crawler removed where noted. Low confidence overall; useful as a first look.

### 5.1 Volume and quality

| | |
|---|---|
| Search events | 693 from 119 distinct browsers (events are fired as people type, so 355 distinct browser-and-query pairs) |
| Searches with zero results | 135 (19.5%) |
| Searchers who then viewed a listing | 89 (75%) |
| Searchers who then clicked an outbound apply link | 39 (33%) |
| Searches by signed-in users | 32 |

| Kind of query | Events | Zero results | Browsers |
|---|---|---|---|
| ZIP code | 160 | **75 (47%)** | 66 |
| Free text | 471 | 55 (12%) | 84 |
| "City, State" | 62 | 5 (8%) | 23 |

ZIP searches that return zero results include 78705 (3 browsers), 90024 (2), 15213 (2), 32304 (2). 66 of 119 searchers (55%) used a ZIP.

**How sure.** Medium. Small, but the ZIP failure rate is large and consistent across different ZIPs.
**What it suggests.** More than half of searchers type a ZIP, and almost half of those get nothing. That is a dead end for the most common way people look.
**Cheapest change.** For a ZIP with no results, widen the radius automatically and say so ("Nothing within 25 miles of 78705, showing within 50"). Metric: ZIP zero-result share, from 47% to under 10%.

### 5.2 Top searched places and filters

By distinct browsers: Los Angeles (5), New York (4), Austin (4), Pittsburgh (3), Phoenix (3), plus ZIPs 15213 (3) and 78705 (3). Madison, Davis, Pomona and San Antonio each came from 1 browser that searched 7 to 12 times. 81% of searches use no filter; 106 use a state filter; 17 use a type filter; 7 use "near me".

**What it suggests.** Demand is campus towns and big cities. No one region dominates this sample.

### 5.3 Which entry pages bring sign-ups

Cannot be answered from history (94% of sign-ups have no pre-sign-up trail). In the 3-day window, listing and SEO pages produced 0 sign-ups from 181 sessions; the home page produced 6 from 174 (section 1.5). Low.

**Cheapest change.** Change 1. One column on the profile (`signup_landing_path`) fixes this for good.

---

## 6. Profile and segments

### 6.1 Fill rates (all 1,066 accounts)

| Field | Filled | Share |
|---|---|---|
| Name | 1,066 | 100% |
| Graduation year | 189 | 17.7% |
| School | 184 | 17.3% |
| Major | 181 | 17.0% |
| State | 179 | 16.8% |
| City | 161 | 15.1% |
| Email opt-in (old checkbox) | 150 | 14.1% |
| GPA | 81 | 7.6% |
| Path | 79 | 7.4% |
| Resume uploaded | 65 | 6.1% |
| Avatar | 4 | 0.4% |
| Application year | 3 | 0.3% |
| "Where I'm at" (`journey_stage`) | 4 | 0.4% |
| "How did you hear about us" | 0 | 0% |
| Hours goal | 0 | 0% |
| Old dashboard tour finished or skipped | 377 | 35.4% |

The last four new fields (heard about, goal, journey, application year) exist only since 2026-12-01.

### 6.2 Who they are

- **Path (79 filled):** pre-med 54, pre-PA 4, pre-dental 3, and about 18 different free-text answers (post-bacc variants, "pre vet", "surgery", one 100-character paragraph). The old field was free text, so counts are loose.
- **Graduation year (189):** 2029: 46, 2028: 45, 2027: 41, 2030: 34, 2026: 13, 2025 or earlier: 5, obvious typos (2034, 2035): 2.
- **States (179):** Texas 66 (written as "Texas" 49 and "TX" 17), California 24, Ohio 7, New Jersey 6, Pennsylvania 5, Florida 5, Illinois 5, Missouri 4, Georgia 4, New York 4. Mixed spellings; the dialog now normalises them.
- **Schools (184 filled, 100 distinct), top 15 by count:**

| School | Students |
|---|---|
| Texas A&M University | **72** |
| UC San Diego | 3 |
| Nova Southeastern University | 3 |
| Case Western Reserve, Michigan, Emory, Michigan State, DePaul, Brown, Rutgers, UW-Madison, UT Austin | 2 each (9 schools) |
| Saint Louis University, Grand Canyon, Avila | 1 each (ties; 85 more schools at 1) |

### 6.3 The one segment that behaves differently: Texas A&M (and what is probably behind it)

| | Students | Returned within 28 days | Resume uploaded |
|---|---|---|---|
| Texas A&M | 73 | 28 of 72 (**39%**) | 35 (48%) |
| Other school filled | 111 | 14 of 99 (14%) | 29 |
| No school filled | 882 | 35 of 811 (4.3%) | 1 |

Texas A&M sign-ups: 2 (Jan), 2 (Feb), 6 (Mar), 7 (Apr), 10 (May), 18 (Jun), 27 (Jul), 1 (Dec). Their most visited pages are `/apply/<id>` (61 students), `/my-applications` (34), and one listing, `/opportunities/bcs-free-health-clinic` (35 students). Only 7 of 73 saved a place.

**How sure.** Medium. 73 people, but a large and unusual gap.
**What it suggests.** This is not "A&M students are better". It looks like a partner clinic near campus that takes applications in the product, a campus channel feeding it, and students who stay because an application is in progress. It matches section 2.8. It stopped after July.
**Cheapest change.** Find out how that channel worked in spring and summer, and whether it can be repeated for the next clinic and campus. This is a go-to-market question; the product change is promoting partner clinics (section 2.8).

---

## 7. Premium interest

| | |
|---|---|
| Page views of `/premium` or `/premium/purchase`, 2026-03-12 to 11-28 | 164 by 122 distinct visitors (125 views are `/premium/purchase`) |
| Page views since 2026-11-29 | 2 |
| `premium_viewed` or `checkout_started` events recorded | **0, ever** (code exists on main; nothing recorded) |
| Students who opened `/premium/purchase` on their sign-up day (sign-ups since 03-10) | 78 of 1,008 (7.7%) |
| Premium accounts | 6 of 1,066: 4 marked paid (3 with subscriptions created 2026-03-10 to 03-14; 1 who signed up in September and expired 2026-10-30), 1 added by hand, 1 with no source |
| New subscription rows since 2026-03-14 | none |

**How sure.** Medium on counts, but where people came from is not recorded.
**What it suggests.** About 8% of new students look at the purchase page on day one, and roughly 0.4% have ever paid. We do not know whether they hit a free-lookups wall (`FindApplicationButton` links to the purchase page when the daily limit is used), a Premium gate, or a menu link.
**Cheapest change.** Check `premium_viewed.source` is actually reaching the database (change 1) and read it for a week. Do not redesign pricing on this data.

---

## 8. Data quality: which numbers to trust

| Issue | What it affects | Trust |
|---|---|---|
| **Zero sign-ups AND zero events from 2026-10-30 to 11-24** (26 days; 2 to 12 sign-ups a day before). Cause unknown: outage, paused free-tier project, or something else. | Any trend that crosses it; week 2 and 4 retention for October cohorts | Low. Worth finding out what happened. |
| **Probable unflagged crawler:** 613 Android Chrome mobile sessions, each one page view on a different listing (609 distinct pages), mostly 2026-12-02 00:00 to 05:59 UTC. | Sessions, bounce rate, listing views, mobile share. About 60% of all "clean" sessions since 11-30, and about 69% of `opportunity_viewed` events (491 of 716). | I removed them from this report. The admin Analytics pages probably still count them. |
| **Feature events only exist from 2026-11-30**; `opportunity_saved` only from 2026-12-02. 457 older saves have no event. | Any "where did they save from" question | 7 events match the 7 external saves that day exactly. From now on, good. |
| **Google sign-ups were never recorded as sign-ups** until 2026-12-01 (legacy `signup` events cover email only: 205 events vs 296 email accounts). | Sign-up method split from events | Use `auth.users.raw_app_meta_data->>'provider'` instead. `signup_completed` since 12-01: 7 events vs 11 accounts, still a floor. |
| **Pre-sign-up trail missing** for 94% of accounts. | Entry page, source | Not answerable before 2026-11-30. |
| **No `dialog_shown`, import-started, tracker-status or unsave events.** `premium_viewed`, `checkout_started`, `tracker_status_changed`, `opportunity_unsaved`, `llm_prompt_copied`, `csv_import`, `import_completed`: 0 rows. | Onboarding drop point, imports, premium source | These cannot be measured at all yet. |
| **Rows without events:** 31 journal entries (22 web, 9 import) with 0 `entry_created` events; 39 hours rows on 12-02 with 0 `hours_logged` events (12-01: 19 rows, 19 events, matches). | Using events for journal or hours | Use the tables. Events for bulk inserts and imports are not emitted. |
| **Only 5 of 100 outbound apply clicks have a user id.** | Clicks per saver, per student | Cannot join clicks to savers. |
| **Share of page views with a user id:** 28 to 36% each month Mar to Nov, **5.7% in Dec**. | Signed-in funnels from events | Mostly the added anonymous and crawler traffic. Not proven to be a break. |
| **Flagged traffic:** 2026-12-01 to 12-02 had 12,067 rows, 4,101 clean (34%). | Volume | Fine if you always filter. |
| `profiles.email_verified` is false for 71 email accounts, while `auth.users.email_confirmed_at` is set for 294 of 296. | Verification funnel | Use `auth.users`. |
| `saved_opportunities.status` stores "Saved", "Applied" (capitalised) | Joins and filters | Case-sensitive. |
| `profiles.state` mixes "Texas" and "TX"; `pre_med_track` is free text for older accounts | State and path segments | Normalise before reporting. |
| `profiles.onboarding_complete` is true for 2 accounts before 2026-12-01 | Historical onboarding rate | Not a usable history. |
| `email_preferences` (158 rows) created by a single 2026-12-02 backfill, all `openings = true` | "Consent" counts | Reflects the old checkbox, not the new flows. |

**Most trustworthy:** saves, hours, profile fields, applications, sign-up counts, directory status (all from tables). **Least trustworthy:** anything from sessions or listing views before the crawler is removed, anything crossing 10-30 to 11-24, and anything with "source".

---

## What I could not answer, and what to do about it

| Question | Why not | What would answer it |
|---|---|---|
| Closed the dialog at step 1 vs never shown it | No `dialog_shown` event | change 1 |
| Where each sign-up came from | Not recorded | change 1 |
| Import started vs completed | No events | change 1, then two weeks |
| Saves by source (list / map / dashboard) | Only 7 events | wait; events now fire |
| How often statuses change | Crawler is one day old | wait 2 to 4 weeks |
| Search-only first sessions | Search events start 11-30 | wait 4 weeks |

---

## The 10 changes the data argues for

Ranked by expected impact divided by effort (S is under a day, M a few days, L a week or more). Metrics use events and tables that exist today unless marked NEW.

| # | Change | The number behind it | Effort | Metric that would prove it worked, and how to measure it |
|---|---|---|---|---|
| 1 | **Record where each sign-up came from, and add the missing events.** Store `landing_path`, `first_referrer_host` and `utm_*` on the profile at sign-up. Add `onboarding.dialog_shown`, `onboarding.step_viewed`, a `signup_completed` for Google, and verify import, journal and premium events reach the database. | 94% of sign-ups have no entry page; the dialog has no "shown" event; Google sign-ups missed; 0 import and premium events. | S | Share of new accounts with an entry page: from 6% to 90%+ (`profiles` new column). Share of new accounts with `dialog_shown`: should match `/dashboard` visitors. NEW events: `onboarding.dialog_shown`, `onboarding.step_viewed`. |
| 2 | **Guard the analytics: alert on zero sign-ups or zero events for 48 hours, and filter the crawler** (single-page Android Chrome sessions hitting many distinct listings) out of the clean views. | 26 days with nothing recorded; about 60% of recent "sessions" look like a crawler. | S | A daily check (existing `get_data_health`) returns 0 alerts in a week; clean session count drops by about 60% in the window. Measure with `analytics_clean_events`. |
| 3 | **Fix ZIP search dead ends.** If a ZIP has no results in the radius, widen the radius and say so. | 47% of ZIP searches return nothing; 55% of searchers use a ZIP. | S | ZIP zero-result share under 10% (`opportunity_search`, `metadata->>'zero_results'`, ZIP pattern). Then searchers who view a listing, now 75%. |
| 4 | **Show the setup prompt wherever a new student lands, not only on `/dashboard`.** Add the slim setup strip to listing pages for signed-in, unfinished students. | 6 of 7 recent Google sign-ups return to a listing; 4 of 11 never saw `/dashboard`; 17% have a school, 7% a path. | S | `onboarding_complete` within 24h of sign-up, now 4 of 5 (tiny); target 50%+ on 50 or more sign-ups. Measure with `profiles.onboarding_complete` joined to `auth.users.created_at`. |
| 5 | **Make "add hours I already have" the first thing a new logger sees, and offer paste/CSV import there.** Show it on the dashboard for anyone with `clinical_hours` above 0 or a resume. | 37 students claim 9,687 hours, 1 logged any; 10 of 12 loggers log on sign-up day; one typed 19 shifts by hand. | S | Share of new sign-ups with at least one hours entry in 7 days: 1.1% now. Import events NEW once verified (change 1): `import_completed` per new sign-up. |
| 6 | **Crawl what students actually save and view first.** Order the crawler by saves, listing views and searched cities. | 83% of saved places have no usable status (58.6% no program, 24.2% unknown); directory-wide it is 95%. | S to M | Share of saved and viewed places with a known effective status. SQL: effective status over `saved_opportunities` joined to `directory.entries_mv` (section 2.3). Target from 17% to 60%. |
| 7 | **"Tell me when this opens" on every listing that is not open now**, using the existing `openings` preference. Send nothing until sending is on. | 85 of 88 savers have such a place; 28 consented; 0 reminders set. | M | Alert sign-ups per 100 listing views (NEW event `tool_used: alerts.watch_added`); later, return within 7 days of an alert email. Needs change 6 to have anything to send. |
| 8 | **Promote partner clinics and in-product applications.** Show the 11 partner clinics in search, near-you and on the dashboard; link `/my-applications` in the nav once someone has applied. Recruit the next partner near a campus. | 56% of applicants returned vs 6.6%; 99 students opened an `/apply/` page vs 88 who saved; 11 partner listings of 26,584. | M to L | Weekly returning signed-in students per new sign-up (section 4.2, last-sign-in measure), and `/apply/` views per 100 new sign-ups (now 9.3 per 100 over all history). |
| 9 | **Give the saved list a next step.** After "Open application page", show "Did you apply?" with one tap, and offer a reminder. | 462 of 464 saves still "Saved"; 1 of 88 applied; 0 deadlines or reminders set. | S to M | Saved-to-applied rate, now 1.1% (`saved_opportunities.status`); reminders set per saver (`reminders` table, now 0). |
| 10 | **Fix the first screen on mobile listing pages**, so Save and a status line are visible without scrolling. | After crawler removal: mobile 225 sessions, 79% leave after one page, 3 auth views, 0 sign-ups; desktop 182 sessions, 54%, 19 auth views, 4 sign-ups. | S to M | Mobile sessions per auth view, now 1.3%; mobile one-page-bounce share, now 79%. Measure from `page_view`, `auth_viewed`, `device_type` after the crawler filter in change 2. |

Not in the ten, on purpose:
- **Premium redesign.** 4 paid accounts ever, none since March, and the source of the 8% who view the purchase page is unknown. Collect the data first (change 1).
- **A "we're back" email to the dormant.** Probably worthwhile (0 of 73 recent sign-ups returned, 24 came back unprompted after 30 or more days), but sending is off, and only 150 students (14%) have any opening-email consent. The existing plan in `docs/product/2026-12-email-plan.md` covers it. Decide after consent copy is settled.
- **Removing Google sign-in.** Google users save less, but they are also 72% of accounts. This is an intent difference, not a defect.

## Re-run list

Re-check after the changes above, with the same definitions:
1. Onboarding completion once `dialog_shown` exists and 50 or more sign-ups have passed (about 2 to 3 weeks at the current 5 a day).
2. Real status changes per 100 saved places per week, after 4 weeks of crawling.
3. Import and journal use by external students, after 2 weeks.
4. The return rate by sign-up source, once change 1 has run for a month.
