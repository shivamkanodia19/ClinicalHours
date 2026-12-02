# ClinicalHours persona usability report, round 3 (Dec 2026)

Six brand-new test accounts (zero data) on the live site: Dana (freshman, pre-med, desktop plus phone check), Luis (pre-PA, phone), Hannah (high school, mostly desktop), Omar (senior, 2027 cycle, desktop plus phone), Grace (pre-nursing, skeptical), Tyler (post-bacc, phone).

## Read this first

- The save gate, stale checklist, map-token class of problems from round 1 are mostly fixed. The save flow now works for every persona with no "verify your email" dialog. Hours math, pace and goal validation are good.
- The biggest new problem is that the setup checklist now says "Setup complete" or "3 of 4" after one logged shift, because the journal step is credited from hours (4 of 6 personas). It makes the first-run feel untrustworthy.
- Second biggest: hours and places are not connected. Hours logged for a saved place show 0 on the tracker (Grace, Tyler), and imported tracker rows all read "Your clinic" (Omar). For students who already track in a spreadsheet, this is the main reason not to switch.
- The round 2 report path given for this run (`docs/research/2026-12-persona-usability-round2.md`) does not exist in the repo. Only the round 1 report is on disk. Section 0 therefore checks round 1 items, and says "not retested" where the testers did not touch an item.
- The admin page could not be checked live (all non-admin accounts are redirected, and nobody tried to bypass that). Section 8 is a code-level review instead, because you asked for the admin check.

## Items dropped or downgraded as likely tester error

- Dana, Hannah, Luis, Tyler: "typing into the date segments did not work". Grace typed the same field by key presses and it saved correctly. This is mostly browser automation. The real, repeated problem is the covered "Show date picker" button, kept as a medium.
- Hannah: "signed out while on Tools, goal 100 did not persist". Looks like a one-time-link session expiry in a test account. Not counted as its own bug. The same symptom (a goal save that did not stick) also showed for Tyler with no sign-out, so it stays as part of the goal editor item with "needs repro".
- Grace: "no hero video on the home page". Five others saw it playing. Ignored (autoplay or network on her run).
- Tyler: one screenshot through the wrong browser tool. No site impact. Tyler did not test desktop or dark/light.
- Luis and Tyler: duplicated "Start with your state" links in page text. Probably a marquee or mobile copy. Kept as low, not visually confirmed.
- Grace: "verify gate untested because the account is already verified". True, so the round 1 gate fix is only confirmed for verified accounts. Not a bug.
- Dana: "Remind Me timezone CST is ambiguous". The browser was America/Chicago. Dropped as a bug; see the timezone item in Bugs (Tyler, Grace saw a mismatch with their profile city).

---

## 0. Round 1 fixes: verified fixed / still broken / regressions

| Round 1 item | Status | Evidence |
|---|---|---|
| Save place blocked or silent (verify-email gate) | **Fixed** (caveat) | All 6 saved from search, listing and dashboard with the "Saved to your tracker" toast. Grace's account was pre-verified, so an unverified account was not tested. Omar: dashboard "Openings near" card still shows "Save" after saving (Houston Methodist). |
| Setup checklist stale after onboarding | **Partly fixed, new regression** | Right after onboarding it now shows "1 of 4" and counts city (all). But after logging one shift it jumps to "3 of 4" or "Setup complete" with 0 journal entries (Dana, Luis, Omar, Grace). Omar and Grace also saw it lag until reload. |
| "Add your location" card after entering location | **Fixed, new inconsistency** | Card goes away once a school is entered (Dana), but Openings and distance sorting still ask for a city. |
| Map blank | **Still broken** | "The map is unavailable right now" for all 6. "Show as a list" does nothing for Hannah, lands on an unfiltered list for Dana. |
| Explore "Something went wrong" | Not seen | No tester hit it. |
| Tracker dates not persisting | **Fixed** | Omar: Applied, Deadline, Follow-up persisted and show under Coming up on the dashboard. |
| Log hours date input overlap | **Still broken** (low-medium) | Button still covered (all 6). Typing works for Grace. |
| Pace card says "behind pace" at 0 hours | **Fixed** | Reads "0 hrs/wk" at zero, math correct for Dana, Luis, Hannah, Omar, Grace, Tyler. |
| Year fields start in the past, three overlapping | **Mostly fixed** | Options start 2027, application year is not preselected. Still: grad year 2027 to 2037 in onboarding and Settings but 2027 to 2034 in the dashboard benchmark (Omar, Grace); application year asked twice on the dashboard (Luis). |
| School picker returns nothing | **Still broken** | Dana, Tyler, Grace: no suggestions and no "saved as typed" hint (free text does save). |
| City then State | **Fixed** | City search offers Houston, Atlanta, Seattle, Chicago and auto-fills the state. |
| Goal editor: 0, negative silently reverted | **Fixed** | Inline "Goal must be at least 1 hour." and "Enter a number of hours". Goal below logged hours is still accepted (all 6). |
| Hours max hint and absurd values | **Fixed** | "A single session can't be more than 24 hours." (all). Tyler: the red error stays after correcting to a valid value. |
| Search results missing state / ranking ignores city | **Partly fixed** | Nearest-to-profile-city sort works (Dana, Grace). Short queries still substring-match ("osu" returns Ammonoosuc, Neurosurgery). |
| Tracker "Add" disabled without hint | **Still broken** | Dana: Add greyed on the row with hours logged, purpose unclear. |
| Journal "From your hours log" shows only notes | **Still broken** | Tyler: lists only the session with notes, no label saying so. |
| Tour overlay blocks first click | **Still broken** | Omar after onboarding Finish, Grace after tour Done: body.driver-active stays until Escape. |
| Email gate copy about deletion | Not retested | Nobody saw the gate. |
| Listing internal labels (link_check, Helipad: Y) | **Fixed** | Dana, Tyler, Omar saw none. |
| /explore 404 | **Fixed or changed** | Grace opened `/explore?city=Atlanta&state=GA` and got a Georgia page, but the city parameter is ignored. |
| Directory names and duplicates | **Still broken** | "Columbus Va", "Osu Total", "Usaf", "Harris Ctyhosp Dist", "Haymarket Center" x3. |
| Copy: "100 more reaches 100", duplicate lines | **Partly fixed** | New wording "Goal reached: 8 of 5 hours", shown twice (Omar). |
| Hours default of 2 | **Still broken** | Dana, Luis, Tyler, Grace saw it pre-filled. |
| Premium upsell high up | **Still there** | Dana (Tools page leads with Premium), Omar (dashboard), Hannah (hours and journal). |
| Empty Reviews and Nearby headings | **Still broken** | Omar, Tyler: heading with no empty state. |
| Hours list shows literal "notes" label | **Fixed on desktop** | Notes show on desktop (Omar, Grace), but are hidden on a 390px phone (Luis, Tyler). |

New problems that were not in round 1 are marked in the top 10 below.

---

## 1. Top 10 issues to fix

| # | Issue | Severity | Hit by | Page and repro |
|---|---|---|---|---|
| 1 | Setup checklist and "Setup complete" count the journal step from hours | High (trust) | Dana, Luis, Omar, Grace (4/6) | `/dashboard`. New account, finish setup, log one shift with no journal entry. Banner reads "3 of 4" or "Setup complete. You have ... a journal entry started" while Journal says 0 entries. Omar and Grace also saw it stale until reload. |
| 2 | Missing static assets return 200 HTML with `immutable` one-year cache | High (infra) | Omar (1/6, verified with curl) | `/assets/<nonexistent>.css`: HTTP 200, text/html, `Cache-Control: public, max-age=31536000, immutable`. His main stylesheet was cached as HTML and the whole site rendered unstyled until a forced reload. Fix: return 404 for missing `/assets/*`, apply immutable only to hashed real files. Cheap to check, nasty if hit during a deploy. |
| 3 | Map is unavailable, and the fallback is weak | High | All 6 | `/map` shows "The map is unavailable right now." twice (Omar). "Show as a list" does nothing (Hannah) or drops the Saved-only filter (Dana). Known Mapbox token issue. |
| 4 | School picker is a dead end | High | Dana, Tyler, Grace (3/6) | Setup step 3 and Settings: type "Ohio State", "UW", "Georgia State". No suggestions, no network request (Tyler), no "not in our list, we'll save it as typed" hint. Settings uses a different plain text box than setup. |
| 5 | Logged hours are not tied to saved places | High for spreadsheet users | Grace, Tyler (2/6) | Save Shepherd Center, log 8 h on `/hours` with the same organization name, open `/tracker`: Hours column is 0. Organization on Log hours is free text. |
| 6 | Tracker import shows "Your clinic" for every imported row | High | Omar (1/6, specific repro) | `/tracker` > Import > paste CSV with 4 sites > Import 4 rows. The real names appear only under dashboard Coming up. Also an invalid applied date (2026-13-40) is silently blanked with no preview warning. |
| 7 | Goal editor: below-logged goals accepted silently, copy contradicts, no "Saved" state, benchmark goes stale | Medium-high | All 6 | `/dashboard` > Edit goal. Goal 3 with 4.5 logged reads "Goal reached: 4.5 of 3 hours" (Tyler: next to "240 more to reach your 250-hour goal"). Editor closes with no confirmation. Hannah: Class benchmark keeps the old goal until reload. Tyler and Hannah each had one save that did not persist (needs repro, may be a reload before the write finished). |
| 8 | Tour overlay stays after Done or Finish and blocks clicks | Medium-high | Omar, Grace (2/6) | Take the tour, press Done on 5 of 5, then click Help or a Save button: covered until Escape (body.driver-active). Luis also found a sticky 56px link row covering journal tags and Edit goal on a phone; verify whether it is the same layer. |
| 9 | Log hours form: prefilled 2, silent empty submit, covered date picker | Medium | Dana, Luis, Tyler, Grace (hours default); all 6 (date button) | `/hours` > Log hours. Hours already says 2, so a quick Save records an unintended 2-hour shift. Save with empty Organization or Date shows no message (Luis). "Show date picker" is under the native date input. Error outline stays after fixing 30 to 6 (Tyler). |
| 10 | Listing data contradicts itself | Medium | Hannah, Omar, Luis, Dana (4/6) | Dashboard shows "Accepting, checked Dec 1" for a place whose listing says "Openings: Varies", "Last checked Nov 2026" (Hannah, Omar). Nearby places lists Texas Heart Institute as Houston, "< 1 mi" though Denton is far away (Omar). Every ZIP 77030 result says "< 1 mi" (Luis). Names with raw abbreviations and casing (Ctyhosp, Va, Osu, Usaf), and "Haymarket Center" three times (Hannah). |

---

## 2. Bugs list (deduped, high first)

**High**
1. Setup checklist credits the journal step from hours, and lags until reload. (Dana, Luis, Omar, Grace)
2. `/assets/*` missing files return 200 HTML with immutable cache. (Omar)
3. Map unavailable; "Show as a list" no-op or drops Saved-only; message repeated. (all 6)
4. School picker gives nothing and no free-text hint. (Dana, Tyler, Grace)
5. Hours per saved place shows 0 on the tracker. (Grace, Tyler)
6. Tracker import rows display "Your clinic"; bad dates silently dropped; preview omits Follow-up and Notes. (Omar)

**Medium**
7. Goal editor: goal below logged hours accepted, "Goal reached: X of Y hours" wording, duplicated line, no Saved confirmation, closes after each save, Class benchmark stale until reload, two saves that did not persist. (all 6)
8. Tour overlay persists after Done/Finish and blocks clicks. Sticky 56px bar covers journal tags and Edit goal at 390px. (Omar, Grace; Luis)
9. Hours field prefilled with 2; empty required fields give no message; error outline lingers. (Dana, Luis, Tyler, Grace)
10. Date control: native input covers "Show date picker". (all 6; typed entry works for Grace)
11. Listing/dashboard status mismatch ("Accepting, checked Dec 1" vs "Varies, Nov 2026"). (Hannah, Omar)
12. Distances wrong: ZIP search all "< 1 mi" (Luis); Nearby places wrong city and distance (Omar).
13. No "High school student" path in onboarding (it exists in Settings); no minimum-age field or filter on listings. (Hannah)
14. Tracker status vocabulary mismatch: tracker has Saved, Researching, Applied, Waiting, Interview, Accepted, Rejected, Archived; dashboard buckets are Interested, Applied, Accepted, Closed; header says "3 interested", rows say "Saved". Job-search words (Interview, Rejected) do not fit volunteering. (Dana, Hannah)
15. Setup step says school counts for "city or school", but Openings and distance sorting still demand a city; Next with no path or city proceeds silently with no "optional" label. (Dana, Tyler, Luis)
16. Default goal is 150 for Pre-PA (Luis wants about 2000); onboarding silently changed Grace's goal 150 to 100 (pre-nursing); Pre-med is preselected on the path step (Grace). Hannah and Tyler reached the path step with nothing pressed, so preselection may depend on the account.
17. Dashboard "Openings near" card still shows "Save" for a saved place; Houston Methodist (Omar).
18. Application year asked twice on the dashboard (chips and card); "Not sure yet" removes the chips and leaves "No deadline set" with no control (Dana, Luis).
19. Hours page summary tiles mix all-time (Total, Sessions) with 30-day scope (Place, Hours last 30 days). After moving an entry to Oct 3, Place read 0 while Hours by place still listed it. (Grace)
20. Two heatmaps with different month ranges for one active day. (Omar)
21. Session notes hidden in the list on a phone (table is below the md breakpoint). (Luis, Tyler)
22. Journal "From your hours log" lists only sessions with notes, unlabeled. (Tyler)
23. Short search matches substrings ("osu" returns Ammonoosuc, Neurosurgery); results A to Z, local match not first. (Dana)
24. `/explore?city=Atlanta&state=GA` ignores city: empty search box, A to Z. (Grace)
25. Reminder dialog shows "CST" from the browser, not the profile city (Atlanta, Seattle). (Tyler, Grace, Dana)
26. Premium upsell leads the Tools page and appears in Hours and Journal. "Reflections are Premium" while a free journal entry saves. (Dana, Omar, Hannah, Tyler)
27. Reviews and questions heading with no empty state. (Omar, Tyler)
28. Tracker "Add" action greyed on a row with hours, purpose unclear; "Not confirmed", "Rolling", "Varies" unexplained. (Dana, Hannah, Grace, Tyler)

**Low**
29. Name casing: "Columbus Va Ambulatory Care Center", "Osu Total", "Usaf Academy". Raw names "Harris Ctyhosp Dist", a men's shelter typed as Clinic, "Legacy Wellness Bar". (Dana, Luis, Omar)
30. Settings repeats the same "Used for: hospital applications" helper four times; asks phone, LinkedIn, GPA, resume on day one. (Dana, Hannah)
31. Guilt-leaning copy "The details are gone by Friday" repeated on dashboard, hours, journal. (Dana, Hannah)
32. AMCAS terms undefined for newcomers ("AMCAS is easy later", "Most Meaningful (0 of 3)", 1,325 limit). (Hannah, Grace)
33. Explore results show no count after filters; "24+ within 50 mi" is vague; placeholder does not mention ZIP; empty state "No places match zzqx" gives no hint. (Omar, Tyler, Hannah)
34. Onboarding: "Done. You will see openings near Houston" appears above the School field mid-step; year chips share a screen with the path question. (Luis)
35. Duplicate last shift: date resets to today and notes are not copied, without saying so. (Omar)
36. Naming drift: Tracker/Hours vs "Hour tracker"/"Application tracker"; profile completeness jumps 63% to 75% with no missing-fields list. (Omar)
37. Pace card numbers unexplained ("1.3 hrs/wk"); no weeks-to-goal line. (Luis, Tyler)
38. "Save place" on listings vs "Save" on Explore. (Dana)
39. Goal 0% shows "x% logged" disappearing once the goal is reached. (Dana)
40. State link list appears three times in the DOM. (Luis, Tyler; unconfirmed)
41. Listing "Time commitment: Varies" and "Availability: Varies" repeat; hospice listing uses hospital requirements copy. (Dana, Hannah, Luis)

---

## 3. What students want MORE of, and LESS of

**More (count of 6 personas)**
- Hours connected to saved places, shown on the tracker row, with a place picker in Log hours: 3 (Grace, Tyler, Omar)
- Clear "Saved" feedback after goal, hours and journal changes: 4 (Luis, Hannah, Omar, Tyler)
- Goal that means something: suggested by path with source, pace to goal, weeks left: 4 (Luis, Tyler, Omar, Dana)
- Honest, short setup with a reason for each question and a skip: 4 (Dana, Luis, Grace, Omar)
- Openings near my city that are open now, with the checked date and the real apply link: 3 (Grace, Dana, Hannah)
- Real distances from my ZIP or school: 3 (Luis, Dana, Omar)
- AMCAS or CASPA-ready export from hours and tracker: 3 (Omar, Grace, Tyler)
- A working map or a visible list link: 2 (Luis, Dana)
- Session notes visible in the list on phone: 2 (Luis, Tyler)
- A path for high school students plus a minimum-age field or filter: 1 (Hannah)
- A tracker table that shows real names, dates, and one status vocabulary: 3 (Omar, Dana, Hannah)
- A follow-up reminder with a real due date on Applied places: 1 (Dana)
- A results count and empty states: 2 (Omar, Tyler)

**Less**
- Premium upsell before any value (Tools, Hours, Journal, dashboard): 4 (Dana, Hannah, Omar, Tyler)
- Pre-filled values that look typed (Hours = 2, preselected Pre-med, default goal 150): 5 (Dana, Luis, Tyler, Grace, Omar via 'Goal reached')
- Repeated or duplicated text (Settings helper x4, "Goal reached" twice, map message twice, summary totals three times): 4 (Dana, Omar, Tyler, Luis)
- Guilt and pressure copy ("gone by Friday"): 2 (Dana, Hannah)
- Job-search status words for volunteering: 2 (Hannah, Dana)
- Unexplained jargon and "Varies" everywhere (AMCAS, Most Meaningful, Not confirmed, Rolling, Varies): 5 (Hannah, Grace, Tyler, Luis, Omar)
- Duplicate or raw directory entries: 4 (Hannah, Luis, Omar, Dana)
- Second application-year prompt: 2 (Luis, Dana)
- Long ChatGPT/Claude prompts for people with no notes yet: 2 (Hannah, Tyler)

---

## 4. Feature ideas worth building, ranked by value over effort

1. Fix checklist logic so each step ticks only on its own data. High trust, tiny effort.
2. Link a logged session to a saved place (picker in Log hours, match by name), roll hours up on the tracker row. Removes the main reason to keep a spreadsheet.
3. One status vocabulary shared by tracker, header and dashboard, with volunteer wording (Interested, Emailed, Called, Orientation, Volunteering, Done). Small, removes three bug reports.
4. Goal setup by path with a one-line source, and "X of Y, about Z weeks at your pace". Gives the number meaning.
5. Inline "Saved" state and a shared toast for goal, hours, journal and settings saves.
6. Make the school field accept free text with a visible "we'll save it as typed" hint, same control in setup and Settings.
7. Show a freshness-checked date on every "Accepting" claim, and use the listing's own data on the dashboard card.
8. High school student path and a minimum-age field or 16+ badge on listings.
9. Import preview that shows real names and flags bad dates before importing.
10. Fix distances (ZIP centroid, nearby places) and add a results count.
11. After the first shift, prompt "start a journal entry" pre-filled with the shift details.
12. First-timer checklist after saving a place (orientation, TB test, age, background check), pulled from the requirements field.
13. Follow-up due dates on Applied places that feed Coming up.
14. Export hours by place in AMCAS or CASPA layout, with notes. (Omar, Grace, Tyler asked.)

---

## 5. Quick wins (under an hour each)

1. Journal step in the checklist: use journal entry count, not hours. (copy one condition)
2. Hours field: empty with placeholder, and an inline "Add the organization name" and date message on empty Save.
3. Goal editor: show "You've logged X hours" and block or confirm goals below X, show "Saved" for 2 seconds, say "Goal reached: X hours logged of Y".
4. Class benchmark goal text: read from the same state as the goal card.
5. Tour: call `driver.destroy()` on Done and Finish.
6. `/assets/*` missing files: return 404 in the host config; keep immutable only for hashed files.
7. Add "optional" labels on the path and city steps; move "Done. You will see openings near..." after Finish.
8. Single message for map down, hide the "Show as a list" toggle or make it carry the Saved-only filter.
9. Remove the second application-year prompt on the dashboard; keep one editable control, including after "Not sure yet".
10. Tracker import rows: use the Site column for the table display name.
11. Dashboard openings card: show "Saved" when saved.
12. Remove "Interview" and "Rejected" labels or rename for volunteering; align header and dashboard counts.
13. Settings: show the privacy note once instead of four times.
14. Add "High school student" to the onboarding path list (already exists in Settings).
15. Copy: drop "gone by Friday"; reword reminders as calm one-time tips.
16. Empty state for Reviews and questions; one grad-year list (2027 to 2037) everywhere.
17. Show the note line under each session on phone.

---

## 6. Profile data and verification: what students would enter, what they want in return, when verification is acceptable

**What they entered easily (all 6):** career path, city (auto-fills state), grad year, an optional "how did you hear" line, and the hours goal. School was entered as free text by everyone, though the picker never suggested anything.

**What they hesitated over or called too much for day one:** phone, LinkedIn, GPA and resume in Settings (Hannah, Dana, marked "used for hospital applications"), application year with no reason given (Dana, Luis), Major (Hannah). The persona who would say no to more: Hannah, age 16, who found the pre-med framing off-putting.

**What they want in return for each field:**

| Field | What students expect back | Status today |
|---|---|---|
| City | Openings near me, distance sorting | Works (Dana, Grace). Checklist treats school as enough, but openings do not. |
| School | Distance fallback and class benchmark | Picker dead; benchmark uses generic 100/150/250 (Tyler). |
| Grad year | A real class benchmark | Generic benchmark, range mismatch. |
| Application year | Pace to deadline | Fixed, but duplicated and uneditable after "Not sure yet". |
| Path | A goal that fits (PA 2000, nursing, HS) | Defaults are 150 or silently 100. |
| Phone, LinkedIn, GPA, resume | One-tap apply to a hospital that asks | Students would give it only at the moment they apply to a specific place. |

**When verification is acceptable (this round's evidence is thin):** no persona hit a verify wall (saving and logging worked for all six, and Grace's account was pre-verified). From what they said and did:
- Acceptable: before a hospital sees contact data (phone, resume), before any email reminder is sent, before export or sharing, before public reviews or suggested corrections.
- Not acceptable: Save, log hours, goal, journal, tracker, search. Students expect those to work in the first minute.
- Grace asked for reminders without a verified email. A reminder email needs a confirmed address, so keep the verify step there and say why in one line.
- Next test needed: one account that really is unverified, to confirm the round 1 gate fix holds and the copy no longer warns about account deletion.

---

## 7. Value: what the site gives students they cannot get from Google plus a spreadsheet, and what would make them come back weekly

**What is genuinely better than Google plus a spreadsheet (said or shown by 4+ personas):**
- Openings near my city with a distance and a checked date, right after onboarding (Grace, Dana, Hannah, Tyler). This is the clearest edge.
- ZIP search with nearest-first (Luis, Tyler) and the profile-city sort (Dana, Grace).
- One tap from a listing to the tracker, with dates feeding Coming up (Omar).
- Math that is right: totals, pace, cost estimator and CASPer math (Omar, Dana, Luis).
- The journal pulling sessions from the hours log, plus import helpers that only change layout (Omar, Dana, Luis).

**What still sends them back to the spreadsheet:**
- Hours not linked to places (Grace, Tyler, Omar's tracker names). A spreadsheet already gives place-by-place totals.
- A generic goal and generic benchmark. A spreadsheet row is at least their own number.
- Contradicting data (Accepting vs Varies, "< 1 mi", wrong city). One contradiction makes a skeptic double-check everything (Grace).
- No export that matches AMCAS or CASPA, which is the real deadline task (Omar, Grace, Tyler).

**What would make them come back weekly (ordered by how often it came up):**
1. A weekly nudge that reads their real progress: "X of Y hours, about Z weeks left, and 2 places to follow up on" (Dana, Luis, Tyler).
2. Due dates on Applied and Follow-up places that email or notify (Dana, Omar).
3. Fresh openings: "3 new openings near Atlanta this week" for saved city and path (Grace, Hannah).
4. A short "log last week" prompt after a shift, pre-filled with place and hours (Luis, Omar, Tyler).
5. A path-specific target and a visible streak or pace that reads as encouragement, not guilt (Dana, Hannah).

Honest limit: the personas are one-session testers, so "would return" is stated intent, not behavior. The admin Growth page (section 8) is where this should be checked with real weekly numbers.

---

## 8. Admin page: accuracy, tracking and completeness (code-level, not live)

**What was and was not checked.** All three personas that tried (Omar, Grace, Tyler) were redirected from `/admin` to the dashboard, as designed (`/admin` now redirects to `/analytics`, which is admin-only). Nobody tried to escalate. This section is from reading `src/pages/analytics`, `src/lib/analytics/definitions.ts`, `docs/revamp/tracking.md` and the call sites. Live numbers, SQL results and the admin-role check were not verified. A person with an admin account still needs to confirm the numbers.

**Looks right**
- Definitions are explicit and shown as tooltips (`definitions.ts`), and the Overview mirrors them. Test personas, staff, admins and test emails are excluded from `analytics_students` (migration `20261210000300_admin_accuracy.sql`), so this round's six test accounts should not inflate signups, hours or saves. Worth confirming live after this round.
- Saves, hours and journal come from tables (source of truth), not events, which is the right choice.
- Growth page already reports onboarding finished, tour started or finished, imports and journal entries, and Overview reports visitors, signups, active and returning students, searches, outbound apply clicks, saves, hours and applications.

**Tracking gaps found in code**
1. `trackProfileCompleted` is defined in `src/lib/tracking.ts` but has no call site. The `profile_completed` event in the taxonomy never fires.
2. `trackApplyStarted` and `trackApplySubmitted` have no call site outside the tracking library. "Applications submitted" and "internal applies started" will read near zero unless the internal apply flow exists elsewhere. Confirm which, and hide the card if there is no internal flow.
3. Features this round touched have no event: goal set or changed, setup-checklist step completed, duplicate last shift, Log hours here, saved-places card, reminder set or .ics download, tracker import success (journal import does fire), map-unavailable shown, and school field no-match. These are the things the personas hit hardest, and the admin cannot see how often.
4. No event for the "Save" on the dashboard openings card as distinct from list saves, though `source` exists on `opportunity_saved`. Check that `source: "dashboard"` is passed.

**Tracking questions that could make numbers wrong**
5. "Active students" and "returning students" count any clean event. A session expiry like Hannah's or Tyler's (redirect to `/auth`) can count as a second visit. Confirm `login` is excluded from "returning".
6. `visitor_to_signup_rate` is a ratio of signups to anonymous visitors, not a per-person conversion. The label says so; the number is easy to over-read.
7. Google signups: onboarding step and email-confirmed step are near 100% for Google, as the page notes. Read onboarding finished with the launch date in mind.
8. `apply_started` blends legacy `apply_link_clicked`; the label says so but the trend will have a seam.
9. The asset-caching problem (issue 2) would also show up as `client_error` spikes and missing page views. Add a deploy-time check on the admin Overview or an alert.

**Worthwhile information that the admin does not show (add, in order)**
1. Setup funnel by step: onboarding opened, path chosen, city set, first save, first shift, first journal entry, with median time to each. The checklist bug in this report would have been visible here.
2. Weekly return: share of last week's active students active again this week, by signup cohort (Retention exists; link it from Overview).
3. Data health: share of tracker rows with a linked hours total, saved places with hours, and stale "Accepting" claims by age.
4. Failed or empty searches (`zero_results`) and top zero-result queries, by state (supply gap).
5. Path mix (pre-med, PA, nursing, high school, other) next to goal-reached rate.
6. Error rate and "map unavailable" count as a health tile.
7. Verification funnel: signups, verified, and how many hit the gate on save or reminders.

**Verdict.** Definitions and exclusion rules look careful and honest. Two things to do before trusting the apply numbers (items 1 and 2 above), and a handful of events to add so the next persona round is checkable from data, not only from testers.
