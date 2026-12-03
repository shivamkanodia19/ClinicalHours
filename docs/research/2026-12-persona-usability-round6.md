# ClinicalHours persona usability report, round 6 (Dec 2026)

Verification pass on the round 5 fixes. Five brand-new test accounts on the live site: Mia (pre-med, Chicago, 390x844 phone, listing and save flow, bottom nav, map), Ethan (pre-PA, Dallas, laptop, hours import), Zoe (pre-nursing, Portland, laptop, recurring shifts), Leo (high school, Miami, phone, first session and nags), Ivy (careful returning pre-med, Houston, laptop, settings, emails, listings). Round 5 was read for comparison. Rounds 1 to 4 are referenced only through the round 5 table.

## Read this first

- Most round 5 fixes landed. The listing survey saves, ending a weekly shift persists, import reads period totals and impossible dates, the email promises are honest, unsave has Undo, the day-one "for a bit" message and the import popup on reload are gone, and Hours is in the nav.
- Still plainly broken: the map (down since round 1), "Ask us to check" (no "Checked today at <time>", result not saved, daily limit never explained), and the day-one dashboard, which still stacks about ten asks.
- New problems introduced by the fixes: the hours CSV export cannot be imported back (total rows lose their period, "Unspecified place" is rejected), a stale same-tab view after import, a conflict dialog whose Reload and "save yours over it" do not work, and a listing page that says "Details verified Nov 2026" beside "We couldn't confirm this yet."
- Email is still paused, and the site is now mostly honest about it. Two signed-out dialogs still say "queued" and "we'll tell you".

## Items dropped or downgraded as likely tester error

- Mia's "city combobox did not accept typed text" and Ivy's "not_editable" on the same control: automation only (Ivy typed fine after a click). Dropped. This also means Mia's sort-by-distance path is unverified, not broken.
- Zoe's "date picker button covered by native input, no custom calendar": headless Chrome cannot show the OS picker. Unverified, dropped from bugs. Ethan, Mia and Leo logged dates without trouble.
- Zoe's missed Undo on End and Ethan's missing Undo after import: toast timing in automation. Kept only as a low idea (keep Undo longer).
- Zoe's "goal changed silently, no line" for Pre-nursing: Leo, Ethan and Ivy all saw a "Goal set to N" toast. Most likely Zoe missed it. Downgraded to low (no persistent line on the card).
- Leo's tests of Settings > Emails tabs, feedback and the tour: Leo did not run them (and the task text, not the user, had offered permission to submit feedback). Ivy verified Emails, feedback and Help. Dropped as not tested.
- Ivy's /login 404 and /applications 404: those are not linked routes (sign-in is /auth, nav links /tracker). Dropped.
- Ivy "no bell on an accepting place": by design. Ivy's "no Ask us to check on the Harris desktop listing": expected for an accepting place. Dropped.
- Mia and Ivy "Changes at your saved places not visible": no listing changed, so no card. Still unverified (second round in a row), listed as a test gap, not a bug.
- Ivy's "Send feedback just scrolls to the box" and "two Choose file buttons": kept as low.

---

## 0. Round 5 issue: fixed / still broken / changed but wrong

### The ten top issues

| # | Round 5 issue | Verdict | Round 6 evidence |
|---|---|---|---|
| 1 | Listing survey fails (500); Hours "How did you apply?" card does not dismiss | **Fixed** (survey), **Fixed** with a new complaint (hours card) | Survey saves "Thanks, noted." (Mia Yes, Ivy Not sure). Hours card closes on answer or Skip (Mia, Leo), but pops over the "Hours logged" success screen and gives no confirmation (Mia, Leo). |
| 2 | Internal batch label with a first name in public Nearby places | **Not retested** | Nobody opened a Nearby places block on an affected listing. Needs a direct check. |
| 3 | Ending a weekly shift does not end it; ICS UNTIL before DTSTART | **Fixed** (state), **Changed but wrong** (side effects) | After End and reload the schedule stays under "Ended" (Zoe, two schedules). Confirm dialog and Undo exist. But the ended schedule's past unconfirmed shifts stay in "Shifts to confirm" with "Confirm all 4", and the Ended footer still talks about a calendar link (Zoe). ICS UNTIL not checkable, ended items have no calendar button. |
| 4 | CASPA summary: period total becomes 120 hours per week, "All places" counted as place | **Fixed** in the app, **Changed but wrong** on export | Total rows show "Total for Jan 1, 2026 to Feb 28, 2026. Added as one entry dated Feb 28" and "All places" is not listed (Ethan). Per-week figure could not be found, so unconfirmed. CSV export then drops the period (see Top 10 #4). |
| 5 | Import preview: cannot fix dates, misreads totals | **Fixed** | 2/30/2026 flagged in words and fixable inline, 9/14/2026, 2026-09-21, Sep 28 2026, 3h, 3:30, 2:45 all parse, totals parse, duplicates skip (Ethan). Remaining: a plain "Total 9.5 hrs" line with no period becomes a disabled row that cannot be removed (Ivy). |
| 6 | Goal silently changes when a path is picked | **Fixed** (mostly) | "Goal set to 50 hours for High school student. Change" (Leo), "Goal set to 2,000 hours for Pre-PA" (Ethan), Settings toast with Undo (Ivy). Zoe saw none (likely missed). Still no line on the card, and "2000" shows without a comma on the dashboard (Ethan). |
| 7 | "Ask us to check": timing, copy and state disagree | **Still broken** | Result in about 5 to 6 s now and honest ("We read their page and still can't tell", Leo, Ivy, Mia). But "Checked today at <time>" never appears, second tap says only "Checked today.", button keeps its label, and on Access Ashland the queued result vanishes on reload and a second tap queues again (Mia, Ivy). Signed out it now opens a sign-up dialog (better). |
| 8 | New-account nags and clutter | **Changed but wrong** | Fixed: no import popup on reload, no "for a bit" message, setup card is two taps (Leo). Still: about ten asks in five minutes (Leo), two different setup prompts (card on dashboard, banner on Hours, Applications, map notice, collapsed one-liner on listings, Mia), city and "How did you hear" asked in setup and again in Settings (Leo). |
| 9 | Email promises while email is paused | **Fixed** (mostly) | Reset page says paused with a contact route, Settings banner "Email sending is paused", Turn all off / on work, "Confirm your email" prompt is gone, bell and save toast say "Email alerts are coming soon" (Ivy, Leo, Mia). Left over: signed-out dialogs still say "we'll tell you when it opens", "We've queued this check" and "We'll check this in the next day or so" to someone with no account (Mia). |
| 10 | Weekly shift and journal glue | **Fixed** (3 of 5), **Still broken** (2 of 5) | Fixed: start time helper text ("without it the event is set for 5:00 PM"), Pause now says "1 earlier shift still to confirm, above", journal "Start from a shift" copies date and hours, nursing prompt has no "physician" (Zoe). Still broken: no place suggestions in the weekly shift Place field (Zoe), Journal "More" says AMCAS to a nursing student (Zoe). |

### High bugs from round 5 (not already in the table above)

| Round 5 high or medium bug | Verdict | Round 6 evidence |
|---|---|---|
| Reset-password page promises an email | **Fixed** | Honest "paused" page with contact (Ivy). Wording mixes "paused" and "down" (low). |
| Map still down | **Still broken** | /map redirects to the list with "The map is unavailable right now" (Mia). |
| Unsave toast has no Undo | **Fixed** | "Removed ... Undo", then "Restored" (Mia). |
| Coming up says "Nothing due" after +1 week | **Fixed** | "Next: Dec 17 · Camillus ..." (Leo). |
| Import modal auto-opens on reload | **Fixed** | Three reloads, none (Leo). |
| Hours not in nav, "Tracker" opens applications | **Fixed** (nav), **Changed but wrong** (names) | Bottom nav has Hours and Applications (Mia). Footer still says "Hour tracker" (Mia). |
| Journal says physician for a nursing track | **Fixed** | Zoe. |
| Pre-PA / nursing wording says AMCAS | **Still broken** | AMCAS in the nursing journal (Zoe), "amcas-activities" file name and signed-out Hours copy for a pre-PA (Ethan). |
| Two-tab hours edit overwrites silently | **Changed but wrong** | Warning appears, but Reload does not refresh the dialog and Save repeats the warning until the entry is closed and reopened (Ethan). |
| Import does not tag PCE/HCE | **Fixed** in preview, **Changed but wrong** after | "Tag all rows" works, but the same tab shows "Not tagged" until reload (Ethan). |
| City asked in two places | **Changed but wrong** | Values sync, but the question repeats in Settings (Leo). Settings "Change" under New places near you opens an empty city box with Houston set (Ivy). |
| Date picker button covered | **Unverified** | Zoe, headless. Not counted. |
| Silent carry-over of a signed-out save after sign-in | **Still broken** | Applied silently, lands on /dashboard not the listing, no toast (Mia). |
| Three labels for unknown status | **Still broken** | "Varies", "We couldn't confirm this yet", "Not confirmed", "Unavailable" (Mia, Leo). |
| Tracker table columns off-screen | **Not retested** | |
| "Changes at your saved places", per-place next step | **Not retested** | No change events (Mia, Leo, Ivy). |

---

## 1. Feature: works / broken / confusing

| Feature | Works | Broken | Confusing |
|---|---|---|---|
| Signed-out save gates (Tell me, Save place, Ask us) | Clear sign-up dialog, no password asked (Mia). | | "We've queued this check" with no account (Mia). |
| Pending action after sign-in | Applied (Mia). | Lands on /dashboard, not the listing (Mia). | Applied with no toast (Mia). |
| Save toast, unsave Undo, re-save | "Saved. We'll tell you when it opens. ... Email alerts are coming soon." Undo restores (Mia, Leo, Ivy). | | Promise wording differs between toast, dialog and bell (Mia). Stray ". Press to turn off." under the bell (Leo). |
| Listing page first screen (phone) | No horizontal overflow, buttons not covered (Mia, Leo). | | Three save-type buttons plus a second "Ask us to check" line, no one main action (Mia). "Details verified Nov 2026" next to "couldn't confirm" (Mia, Ivy). "Accepting now" stronger than the data (Ivy). |
| Listing survey | Saves, "Thanks, noted." (Mia, Ivy). | | |
| Ask us to check (signed in) | Live read in 5 to 6 s, honest wording (Leo, Ivy, Mia). | No "Checked today at <time>", result not persisted on Access Ashland, limit not explained (Mia, Ivy). | Button keeps its label after use (Mia). |
| Bottom nav, Hours and Applications | Both present (Mia). | | Footer says "Hour tracker" (Mia). |
| /map | | Still redirects to the list (Mia). | |
| Hours: log, edit, delete, Undo, totals | All work, totals agree (Mia, Leo, Ivy). | | "Shift", "session", "Save session" mixed (Leo). |
| Hours survey "How did you apply?" | Dismisses (Mia, Leo). | | Pops over the success screen, no confirmation (Mia, Leo). |
| Import: dates, hours formats, totals, blank place, tag all | All parse, flagged in plain words, dedupe, Undo (Ethan, Ivy). | Stale "Not tagged" in same tab after import (Ethan). Plain "Total 9.5 hrs" row cannot be removed (Ivy). | Toast says 6 places, Summary says 5 (Ethan). "Tag all rows" resets with no sign it applied (Ethan). |
| CSV export then re-import | 7 normal rows skip as duplicates (Ethan). | Total rows blocked ("120 hours is more than 24 in one day"). "Unspecified place" rejected (Ethan). | |
| Two-tab edit conflict | Warning appears (Ethan). | Reload does not refresh, "save yours over it" does not work as written (Ethan). | |
| Weekly shifts: create, confirm, change hours, Didn't go, pause, resume, end, Undo | All work with one-line confirmations (Zoe). | Place field has no suggestions (Zoe). Ended schedule's past shifts keep nagging (Zoe). | "Skipped" toast vs "Didn't go" button. "paused schedule" on a row (Zoe). |
| Calendar .ics download | 666-byte file downloads (Zoe). | | Floating local time, series starts at the next occurrence so past shifts are not included (Zoe, low). |
| Journal: start from a shift, hours-log notes | Date and hours prefill, no "physician" (Zoe). | AMCAS line for a nursing student (Zoe). | Prefill sticks silently (entry about Nov 10 saved as Nov 17). Hours-log notes are read-only (Zoe). |
| Setup card, city picker, goal toast | Short, city saves, "Openings near X" (Leo, Zoe, Ivy). "Other" shows a text box that persists (Ivy). | | Titled "Two quick questions" shows three. Goal shows "2000" without a comma (Ethan). |
| Follow-up dates and Coming up | "Next: Dec 17" after +1 week (Leo). | | |
| Settings > Emails, Forgot password | Honest paused banner, Turn all off/on, no "Confirm your email" (Ivy). | | "paused" vs "down" (Ivy). |
| Search, empty state, search-miss ask | Nonsense query shows ask, "Thanks, noted" (Ivy). | | Sort line mixes "Nearest" and "Sort A to Z", then "Best matches first ... Sort by distance" (Ivy). Duplicate rows (Mia, Leo). |
| Calendar reminder dialog (listing) | Month grid, time select (Ivy). | | Today disabled, "CST" only (Ivy). |
| Tour | No auto-open (Ivy). | | Not run by others. |
| Dashboard feedback box | Sends (Ivy). | | Help > Send feedback just scrolls to the box (Ivy). |
| Changes at your saved places | | | Unverified again (no change events). |
| Sticky bars at 390 px | Header 64 px and bottom nav 57 px, nothing covered (Leo). | | |

---

## 2. Regressions

Things earlier rounds confirmed working that now fail. No old round 1 item reopened. The regressions are all in newer features.

1. **CSV backup round trip** (rounds 4 and 5: "CSV export round-trips"). Hours export writes a total as one day with 120 hours and drops the period, so re-import blocks it. "Unspecified place" exports and is then rejected (Ethan). Cause is the new total-row path.
2. **Same-tab view after import** (round 4 and 5: totals and tags right after import). Summary and Edit dialog show "Not tagged" until a reload (Ethan).
3. **Place counts agree everywhere** (round 4: per-place sums right). Import toast says 6 places, Summary and Hours by place say 5, and the unspecified bucket label says "for example an imported total" though totals were attached to real places (Ethan).
4. **Honest, consistent status on a listing** (rounds 3 and 4 had no verified-date line). "Details verified Nov 2026" now sits above "We couldn't confirm this yet" (Mia, Ivy), and a tracker row says "Accepting now" while the listing says "rolling basis. Checked Dec 1" (Ivy). New listing redesign, so a regression in trust, not in function.
5. **Ask us to check result is kept** (round 5 had a queued message). On Access Ashland the result disappears on reload and a second tap queues again (Mia).
6. **Journal prefill honesty** (round 5 only copied date and place). Now hours are copied too, but the date and hours stick even when the user writes about another day (Zoe).

---

## 3. Top 10 fixes

1. **Ask us to check: show the result and the limit (High, Mia, Ivy, Leo).** Any listing, signed in, tap "Ask us to check", wait about 6 s, tap again. Show "Checked today at 9:14 AM, you can check again tomorrow", turn the button into that state, and save the result so a reload shows it. On queued results, keep the "queued" state after reload and block a second queue.
2. **Map (High, Mia).** /map redirects to the list with a notice. Down since round 1. Either ship a map or remove the map link until it works, and say "Map coming soon" instead of a redirect.
3. **Listing first screen (High-Medium, Mia, Ivy, Leo).** Open any listing with "couldn't confirm". Three save-type buttons, a second "Not confirmed yet. Ask us to check" line, and a verified date beside "couldn't confirm". Show one main action, Save as a toggle, "Ask us to check" as secondary, and drop the verified date or label it "Details last updated". Never show "Accepting now" more firmly than the checked data.
4. **Hours CSV must import back (High, Ethan).** Hours > Import sample with a total row, Export CSV, Import it. Add start and end date columns, accept "Unspecified place" on import, and share one place count between toast, Summary and list.
5. **First-session dashboard (Medium, Leo, Mia, Ivy).** About ten asks (setup card, tour, import, log, weekly shift, grad year, application year, profile meter, premium footer, survey), two different setup texts, and city and "How did you hear" asked again in Settings. One next step at the top, setup asked once, Settings shows the saved value, no profile progress or Premium footer on day one.
6. **Honest signed-out and post-sign-in copy (Medium, Mia).** Signed out "Ask us to check" says "We've queued this check" and "We'll check this in the next day or so". Say "Create a free account and we'll check it." After sign-in return to the listing with a toast ("Saved. We'll show it on your dashboard"), not silently on /dashboard. Use the same bell sentence everywhere and drop the stray ". Press to turn off."
7. **Weekly shift cleanup (Medium, Zoe).** Ending a schedule leaves its past unconfirmed shifts in "Shifts to confirm" ("Confirm all 4"). Say in the End dialog what happens to them or move them to one "Review old shifts" step. Add place suggestions from saved and logged places. Hide the calendar sentence when no schedule has a link. Say "paused" in plain words on rows.
8. **Stale-tab handling (Medium, Ethan).** Edit session in two tabs. Make Reload refresh the open form, make "save yours over it" a real button, and refresh the Summary and list from the server after import so tags show without a reload.
9. **One status vocabulary, deduped search (Medium, Mia, Leo, Ivy).** "Varies", "We couldn't confirm this yet", "Not confirmed", "Unavailable" and "Accepting now" describe nearly the same state. Pick four words with one-line meanings ("Open", "Opens <date>", "Not confirmed yet", "Closed"). Merge duplicates ("219 Health Network" x3, "Select Specialty Hospital-Miami" and "- Miami").
10. **Program wording and journal prefill (Medium, Zoe, Ethan).** Show the right application service per path (CASPA, NursingCAS, AMCAS), including the export file name and the signed-out Hours copy. Hide the AMCAS "Most Meaningful" line for non-med paths. Show the journal date and hours on a prefilled entry ("From Tue Nov 17, 3.5 h") and let the date change.

Near the line: "Total 9.5 hrs" row cannot be removed (Ivy), the survey "How did you apply?" over the success screen (Mia, Leo), Settings "Change" city opens an empty box (Ivy), goal shown as "2000" with no way back (Ethan).

---

## 4. Would they come back and why

| Persona | Would come back? | Why |
|---|---|---|
| Mia (pre-med freshman, phone) | Not yet | Saving and hours work and the totals agree. But the map is down, the check shows no time, and the first screen is busy. She would return once the map works and the check shows a clear result. |
| Ethan (pre-PA) | Yes, for the import, with a caveat | The import is the best part. He would not trust the CSV export as a backup until totals round-trip. A per-week figure he can quote for CASPA would bring him back. |
| Zoe (pre-nursing) | Probably | The recurring confirm flow is quick and clear. She would log by hand until place suggestions exist, and the ended-schedule nagging pushes her away. A reminder that does not depend on email would help. |
| Leo (17, high school) | Maybe, next week only if a follow-up date or opening reappears | He likes the saved places, openings near Miami and the log. Too many asks on day one, and "Varies" and "Unavailable" are confusing. Email is not live, so the bell alone is not a reason. |
| Ivy (careful returner) | Probably yes | Honest emails, working import with Undo, a clear weekly shift flow. She wants "Accepting now" to match the checked data and a visible "what changed since I last visited" line. |

Common thread: they come back for the hours log and the import. They do not yet have a reason to come back weekly for the directory.

---

## 5. Bugs list (deduped, high first)

**High**
- Map still redirects to the list with "The map is unavailable right now" (Mia).
- "Ask us to check": no "Checked today at <time>", button keeps its label, second tap says only "Checked today." (Mia, Ivy). On Access Ashland the result vanishes on reload and a second tap queues again (Mia).
- Hours CSV: total rows lose their period and re-import blocks them ("120 hours is more than 24 in one day"), and "Unspecified place" is rejected on re-import (Ethan).

**Medium**
- Listing first screen has three save-type buttons, a duplicate "Ask us to check" line and a "Write one." button (Mia).
- "Details verified Nov 2026" beside "We couldn't confirm this yet" (Mia, Ivy). Tracker "Accepting now" vs listing "rolling basis" (Ivy).
- Signed-out "Ask us to check" dialog says "We've queued this check" and "next day or so" with no account (Mia).
- Pending action after sign-in lands on /dashboard with no toast (Mia).
- Setup prompt differs by page: full card on dashboard, banner on Hours, Applications and map notice, one-liner on listing after about 20 s (Mia).
- City and "How did you hear" asked in setup and again in Settings (Leo). Settings "Change" under New places near you opens an empty city box with Houston set (Ivy).
- About ten asks on the first dashboard visit, repeated import and log CTAs (Leo).
- Hours survey "How did you apply?" opens over the "Hours logged" success screen, no confirmation (Mia, Leo).
- Same-tab "Not tagged" after import until reload (Ethan).
- Two-tab conflict: Reload does not refresh the dialog, Save repeats the warning, "save yours over it" only appears after that (Ethan).
- Import toast says 6 places, Summary and Hours by place say 5, unspecified bucket label misleading (Ethan).
- Plain "Total 9.5 hrs" row becomes a disabled row that cannot be unticked or removed (Ivy).
- Ending a weekly shift leaves its past unconfirmed shifts in "Shifts to confirm" with "Confirm all N" (Zoe).
- Weekly shift Place field gives no suggestions, not even for places already logged (Zoe).
- Journal "More" says "Most Meaningful is an AMCAS feature" for a nursing student (Zoe). Export file is named amcas-activities and signed-out Hours copy says AMCAS to a pre-PA (Ethan).
- Journal "Start from a shift" prefill (date and hours) sticks to an entry about another day (Zoe).
- Status words: "Varies", "We couldn't confirm this yet", "Not confirmed", "Unavailable" for one kind of state (Mia, Leo).

**Low**
- Signed-out "we'll tell you when it opens" vs save toast "Email alerts are coming soon" (Mia). Stray ". Press to turn off." under the bell (Leo).
- Footer "Hour tracker" vs nav "Hours" (Mia). "Add a shift / Log a shift / Save session / Session updated" (Leo).
- Duplicate search rows: "219 Health Network" x2 plus "Inc." (Mia), "Select Specialty Hospital-Miami" and "- Miami" (Leo).
- Goal "2000 hrs" with no comma (Ethan). Goal changes with only a toast, no one-click way back on the card (Ethan, Zoe).
- Rounding: 2.75 shows as 2.8 in the list and CASPA text, total 187.75 in the toast but 187.8 in Summary (Ethan).
- "Tag all rows" resets to "Choose..." with no sign it applied (Ethan).
- Dashboard saved list says "Log hours here" on every row (Leo).
- Premium AMCAS footer and graduation-year nag on the first session (Leo).
- Calendar .ics: floating local time, past occurrences not included (Zoe). Calendar dialog disables today and shows only "CST" (Ivy).
- "Skipped" toast vs "Didn't go" button. "4 hrs · paused schedule" on a row (Zoe).
- Undo toast after End disappears in a few seconds (Zoe).
- Journal hours-log notes are read-only and sit apart from "Your entries" (Zoe).
- Ended footer still mentions a calendar link (Zoe).
- Search sort line changes meaning with a query (Ivy).
- Settings Profile has two "Choose file" controls (Ivy). Help > Send feedback only scrolls to the bottom box (Ivy).
- Reset page says both "paused" and "down" (Ivy).
- "Tell us what you searched for" disappears after the tap, only a toast (Ivy).

---

## 6. What students want MORE of, and LESS of (5 personas)

**More**
- A clear "Checked today at <time>" result and limit message on Ask us to check (3: Mia, Ivy, Leo).
- A calm first session: one next step, setup asked once (3: Leo, Mia, Ivy).
- Clear listing status with one-line meaning and a source or date that agrees with it (3: Leo, Mia, Ivy).
- A working map, or no map link (1: Mia).
- A CSV backup that imports back, with total rows and period columns (1: Ethan).
- Place suggestions in weekly shift and hours forms (1: Zoe).
- Confirmation after sign-in of what was saved, with a return to the listing (1: Mia).
- A visible hours-per-week figure for the application summary (1: Ethan).
- A reminder that does not depend on email (2: Zoe, Leo).
- "What changed since I last visited" on the dashboard (2: Ivy, Leo).
- Program-correct wording, no AMCAS for nursing or PA (2: Zoe, Ethan).

**Less**
- Repeated asks and CTAs on one screen (3: Leo, Mia, Ethan via goal, Ivy via two controls).
- Duplicate save buttons and duplicate "Ask us to check" lines (1: Mia).
- Contradictory status text, "Accepting now" wording stronger than the data (3: Mia, Ivy, Leo).
- Promises of alerts while email is not live (2: Mia, Leo).
- Silent changes, such as goal changes and pending actions applied after sign-in (3: Ethan, Mia, Zoe).
- Surveys over success screens (2: Mia, Leo).
- Duplicate listings in search (2: Mia, Leo).
- Premium upsell, profile progress meter and grad-year nag on day one (1: Leo).
- Nagging from ended schedules (1: Zoe).

---

## 7. Feature ideas worth building, ranked by value/effort

1. **"Checked today at 9:14 AM, check again tomorrow" with a saved result.** Core trust feature, low effort, fixes the biggest repeat issue (3 of 5).
2. **Single main action on a listing with Save as an icon toggle.** Removes the busiest screen, low effort (Mia).
3. **Period columns in the CSV and accepting "Unspecified place" on import.** Makes the backup real, low-medium effort (Ethan).
4. **A "Your next step" card replacing the stack of day-one cards.** Brings calm and a return reason, low-medium effort (Leo).
5. **Source and date line behind each status ("read from their page, Dec 1").** The edge over Google for skeptics, medium effort (Ivy, Mia).
6. **Place suggestions from saved and logged places, with last-used hours.** Medium value, low effort (Zoe).
7. **Return to the listing after sign-in with a confirmation toast.** Low effort, removes a surprise (Mia).
8. **A "Review old shifts" step when a schedule ends.** Medium value, low effort (Zoe).
9. **Reload that refreshes and a real "save yours over it".** Medium value, low-medium effort (Ethan).
10. **Show "Next: Tue Dec 8 9:30 AM" on each weekly shift.** Low effort, reason to return (Zoe).
11. **Hours-per-week figure that treats totals as periods.** Medium effort, pre-PA value (Ethan).
12. **Calendar file with a timezone and the series start date.** Low value, low effort (Zoe).
13. **Goal change line on the card with a one-click way back.** Low effort (Ethan, Zoe).
14. **Let students delete a bad import row.** Low effort (Ivy).

---

## 8. Quick wins (under an hour each)

- Replace signed-out "We've queued this check" with "Create a free account and we'll check it."
- Drop "Details verified Nov 2026" when the status is "couldn't confirm", or rename it "Details last updated".
- Make the bell sentence one string everywhere and remove the stray ". Press to turn off."
- Make "Hours" the footer label too.
- Show "Checked today at <time>" on the second tap and change the button label.
- Delay the "How did you apply?" survey until the user leaves the Hours success screen, and show a short "Thanks".
- Pick one setup prompt text and use the collapsed one-liner on every page.
- Remove city and "How did you hear" from Settings Profile once set (show the value, not the question).
- Prefill the Settings "Change" city box with the saved city.
- Add a comma to the dashboard goal number.
- Remove the AMCAS "Most Meaningful" line unless the path is pre-med.
- Rename the export file to match the path (CASPA for pre-PA).
- Show the journal prefill date and hours as a visible label.
- Add a "remove row" control to every import preview row, including disabled ones.
- Keep the End Undo toast about 10 seconds.
- Use "Didn't go" on the toast as well as the button.
- Hide the Ended-section calendar sentence when no schedule has a link.
- Merge "Select Specialty Hospital-Miami" and "- Miami" and the "219 Health Network" rows.
- Show today as selectable in the calendar reminder dialog and name the time zone.
- Make "paused" and "down" the same word on the reset page.
- Make "Send feedback" in Help open the box in a dialog instead of scrolling.

---

## 9. Round 1 fixes: verified fixed / still broken / regressions

| Round 1 item | Status | Evidence (round 6) |
|---|---|---|
| Save blocked by verify-email gate | **Fixed** | Saves, unsave and re-save work with no gate (Mia, Leo, Ivy). |
| Setup checklist stale | **Not retested** | |
| Tracker dates not persisting | **Fixed** | Follow-up pushed +1 week shows "Next: Dec 17" (Leo). |
| Map blank | **Still broken** | Redirect to list (Mia). |
| Tour blocks first tap | **Fixed** | No auto-open (Ivy). Not run by others. |
| Listing internal labels | **Not retested** | |
| Goal editor reverts silently | **Fixed** | Edit goal 150 to 200 works (Ivy). |
| Log hours default and cap | **Fixed** | Empty default, 4 h and 3 h logs, 24 h cap message on a 120 h total (Mia, Leo, Ethan). |
| Search ignores city | **Fixed** | "Nearest to Houston, TX, from your profile" and "Nearest to Miami" (Ivy, Leo). |
| Premium upsell high up | **Still there, lower** | Footer upsell on dashboard and Hours (Leo). |
| City then State | **Fixed** | City picker sets state (Zoe, Leo, Ivy). |
| Pace card at zero | **Fixed** | "Your pace, last 4 weeks" reads 0 hrs/wk correctly (Ethan). |
| Date picker button covered | **Unverified** | Headless (Zoe). |
| Repeated setup and year questions | **Still broken** | City and "How did you hear" in two places, two year pickers (Leo). |

---

## 10. Profile data and verification: what students would enter, what they want in return, when verification is acceptable

**What students would enter now**

| Field | Would enter | Notes |
|---|---|---|
| Career path | All five | Obvious. The goal-change toast is clear now (Leo, Ethan, Ivy). |
| City | All five | Asked in setup, then again in Settings (Leo). |
| Application year | Leo, Ivy | "Pick a year" dropdown on the dashboard adds a nag (Leo). |
| How did you hear about us | Ivy chose "Other" and the box persisted | Asked twice (Leo). |
| School, graduation year | Not tested this round | Leo sees the grad-year nag as a duplicate of Settings. |
| Phone, LinkedIn, GPA, resume | Not tested | Leo calls the 25 percent profile meter noise on day one. |

**What they want in return.** A named reason at each ask ("so openings near you come first"), the answer reused everywhere, and a visible next step (Leo, Mia, Ivy). The goal change line is now a good model (Leo).

**When verification is acceptable.** Nobody was blocked this round. The "Confirm your email" prompt is gone for the verified account (Ivy), email is paused, and the sign-in link flow was easy for all five. Ask for verification only when email goes live, give the reason, and never block saving, logging or importing.

---

## 11. Value: what the site gives students they cannot get from Google plus a spreadsheet, and what would make them come back weekly

**Already better than Google plus a spreadsheet**
- Messy-hours import with preview, plain-word errors, period totals, duplicate skip and Undo (Ethan, Ivy).
- Weekly shifts with one-tap confirm, change hours, Didn't go, pause, resume, end and Undo (Zoe, Ivy).
- Totals, goal, pace and PCE/HCE tagging without formulas (Ethan, Mia, Leo).
- Nearest-first search from the profile city (Ivy, Leo).
- Save with Undo and a dashboard of saved places, plus follow-up dates with "Next: <date>" (Leo, Mia).
- Honest status messages ("We read their page and still can't tell", email paused) (Leo, Ivy).

**Still missing**
- Honest openings. Most listings stay "couldn't confirm" or "Varies", and "Accepting now" on one listing looks stronger than the data (Mia, Leo, Ivy).
- A check that shows what it found and when, and remembers it (Mia, Ivy).
- A map, which a student expects from a directory.
- A backup that comes back in (Ethan).
- Any visible sign the site noticed a change at a saved place (unverified for three rounds).

**What would bring them back weekly**
1. A visible "what changed at your saved places" card with an empty state and a check date (Ivy, Leo).
2. A "Checked <date>" stamp and a saved result on each listing, so a return visit shows something new (Mia, Ivy).
3. A "Next" line on the dashboard (next shift, follow-up, or save-place action), not ten cards (Leo).
4. Weekly shift reminders that work without email, with the next date on the card (Zoe).
5. A working map for finding places near them (Mia).
