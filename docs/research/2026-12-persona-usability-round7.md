# ClinicalHours persona usability report, round 7 (Dec 2026)

Verification of the round 6 fixes. Four brand-new test accounts on the live site: Nora (pre-med, Denver, 390px phone), Owen (pre-PA, Tampa, laptop plus 390px check), Ruth (pre-nursing, Columbus, laptop), Caleb (skeptical pre-dental, San Jose, laptop then phone). Round 6 was read for comparison.

## Dropped as tester error or out of scope

- All four testers refused or skipped the relayed "push to main first". The code repo had nothing ahead of origin. Not a product issue, dropped. (Caleb's remark about being on a feature branch is noise.)
- "Custom date picker button covered by a native date input" (Ruth, Caleb): headless Chrome again. Typed dates save correctly. Still unverified, not counted.
- Owen's signed-out new tab: a harness artifact. Dropped.
- Ruth's "no bell found": the bell is now the button "Save and tell me when it opens". Dropped.
- Nora's "no sent confirmation on feedback": Owen, Ruth and Caleb all saw "Thanks. We read every one." Nora most likely read too early. Dropped.
- Owen's missed Undo toasts: Caleb verified import Undo removes all rows. Kept only as a low idea (leave Undo up longer).
- Ruth's goal "150 to 100 silently" and Nora's "Goal set to 150" when unchanged: kept as low.

---

## 0. Round 6 issue: fixed / still broken / changed but wrong

| Round 6 issue | Verdict | Round 7 evidence |
|---|---|---|
| Map redirects to list, down since round 1 | **Fixed**, **new problems** | Map loads with 26,580 places, search, filters, clusters, pin popups to listings (all four). New: opens as a whole-world globe (Nora, Caleb), stale place sheet after search (Nora), "Loading sites..." text never clears (Owen). |
| Ask us to check: no "Checked today at <time>", result not saved | **Fixed** for most places, **still broken** for some | "Checked today at 6:47 PM. You can check again tomorrow." in 3 to 6 s, persists on reload (Nora, Caleb). Still broken: stays "We're looking" for 90 s to over an hour (Owen, Caleb on John XXIII and Hope Clinic, which have no website). Button is removed after use. Ruth saw a result then a different result after reload (see New #1). |
| Hours CSV cannot be imported back | **Fixed** | Export then re-import: 6 of 6 skipped as already in log, "Unspecified place" accepted, leading "=" neutralized (Owen). |
| Stale same-tab view after import (Not tagged) | **Fixed** | Summary shows PCE 1,048.5 right after import (Owen). |
| Two-tab conflict dialog: Reload and "save yours over it" do not work | **Changed but wrong** | Data path works (reopen shows newer values, second save succeeds), but the toast buttons sit under the modal scrim and cannot be clicked, and a scrim stays after Cancel (Owen). |
| Ended schedule's old shifts keep nagging, calendar wording | **Fixed** | "from a schedule you ended", Dismiss these with Undo, stays under Ended (1), no calendar wording (Ruth). |
| Listing: "Details verified Nov 2026" next to "couldn't confirm" | **Fixed** mostly | "Not confirmed yet." is the single phrase on listing, dashboard and tracker (Caleb, Nora). Ruth still sees "Directory details verified Nov 2026" beside it. |
| Listing first screen: no main action | **Fixed** | One full-width main button, quiet "Ask us to check" link, no overflow at 390px (Caleb, Nora). |
| Signed-out dialogs say "queued" and "we'll tell you" | **Fixed** | "Email alerts are coming soon", nothing queued (Nora). |
| Sign-up return lands on /dashboard silently | **Changed but wrong** | Now saves with a toast, but still lands on /dashboard, not the listing (Nora, via admin link only). |
| First-session dashboard: about ten asks | **Changed but wrong** | Down to one setup card, but it hides the start card (Import, Log a shift, Weekly shift) until Done (Nora). |
| Tour auto-opens, setup nags | **Fixed** | "Take the 1-minute tour" card instead (Owen, Caleb, Nora). |
| Place suggestions in weekly shift Place field | **Still broken** | None on focus or typing (Ruth). |
| AMCAS wording for nursing and pre-PA | **Still broken** | AMCAS shown before a path is chosen, and "Most Meaningful, 1,325 characters" under NursingCAS (Ruth). CASPA wording correct for pre-PA (Owen). |
| Three labels for unknown status | **Changed but wrong** | Listing, dashboard, tracker agree. Explore cards and map popups still show a bare "Varies" (Caleb, Owen). |
| Email promises while email paused | **Fixed** | "Email sending is paused right now" everywhere (all four). |
| Goal toast, comma in "2000" | **Fixed** | "Goal set to 2,000 hours" (Owen). |
| "How did you apply?" over success screen, no confirmation | **Changed but wrong** | Card now follows the Applied toast, but did not appear after logging a shift, and no "Thanks, noted." (Ruth). |
| Search duplicates, sort wording | **Not retested** | |
| "Changes at your saved places" | **Not retested** (third round) | No test account has a changed place. Seed one. |

### Anything new

1. **Ask us to check shows a result, then reverts on reload (High, Ruth, Mount Carmel).** Right after the check the listing said "Taking applications on a rolling basis. Checked Dec 3. The status changed." After reload every screen said "Not confirmed yet". Telling a student a place is open and then taking it back is the worst trust failure. "Checked Dec 3" on Dec 2 also looks like a UTC date next to a local time (6:52 PM CST).
2. **Dashboard contradicts itself (High, Owen).** Top card says 1,048.5 hours, tracker block below says "Nothing tracked yet. Start your tracker."
3. **Pending checks never end (High, Owen, Caleb).** No website means nothing to read, but the student sees "We're looking" forever and cannot retry.
4. **Application summary numbers (Medium, Owen).** "Total hours 1038" with no comma, "Average hours per week 74.1" for Aug 1 to Oct 31 (about 79 by date math).
5. **Dashboard feedback box does not exist (Medium, all four).** Only Help > Send feedback, which works. Decide whether the box was ever meant to ship.
6. **Explore search ignores generic words (Medium, Caleb).** "volunteer Los Angeles" returns 0.
7. **Listing copy (Medium, Caleb).** "look-alike site" and "Apartment 103" on Peninsula Healthcare Connection.
8. **Smaller:** Premium upsell in account menu and flows (Nora, Caleb), three repeated status lines per tracker row (Caleb), "Browse OH" and repeated place name on saved row (Ruth), time spinners default to 0 (Ruth), "Deleted 1 hrs" and no delete confirmation (Owen), Settings says turn off per place in tracker but no control exists (Ruth), two exits on setup card (Nora).

### Ready to stop testing?

Almost. Stop open-ended persona rounds: the remaining findings repeat and the core flows (import, export, recurring shifts, save, email honesty, tour) are stable across 4 personas. Do one narrow recheck after fixing New #1 to #3, the conflict scrim, and the map reset, and seed a changed saved place so "Changes at your saved places" is finally seen. After that, further gains come from data (confirmed statuses) and real email, not from more usability rounds.

---

## 1. Feature: works / broken / confusing

| Feature | Works | Broken | Confusing |
|---|---|---|---|
| Map | Loads, search, filters, pins to listing (all) | Stale sheet after search (Nora), stale "Loading sites..." (Owen) | Opens on a globe (Nora, Caleb) |
| Ask us to check | 3 to 6 s result with time (Nora, Caleb) | Hangs with no website, status reverts on reload (Ruth, Owen, Caleb) | Button vanishes after use |
| Listing status wording | "Not confirmed yet" consistent (Caleb) | | "Varies" on cards and popups, Nov 2026 line (Ruth) |
| Signed-out save | Honest dialog (Nora) | | Returns to /dashboard (Nora) |
| Save, unsave Undo | Works, honest toast (Owen) | | |
| Setup card, goal | Path, city, goal save (all) | | Hides start card (Nora) |
| Import with preview | Dates, ranges, totals, blank place, tag all, dedupe, Undo (Owen, Caleb) | | |
| CSV export and re-import | Round trips, formulas neutralized (Owen) | | |
| CASPA summary | Right wording (Owen) | Number format, 74.1/wk (Owen) | |
| Weekly shifts, confirm, skip, end | All work (Ruth, Owen, Caleb) | No place suggestions (Ruth) | Time spinners 0 (Ruth) |
| Edit conflict | Data safe (Owen) | Buttons under scrim (Owen) | |
| Journal | Nursing prompt, date and hours prefill (Ruth) | AMCAS Most Meaningful in nursing (Ruth) | |
| Settings > Emails | Honest paused, saves (Caleb) | | Per-place off claim (Ruth) |
| Feedback via Help | Works (3) | Dashboard box missing | |
| Tour | No auto-open | | |
| Changes at saved places | | | Unverified, no test data |
| Phone 390px | No overflow (Owen, Caleb) | | |

## 2. Regressions

Mostly none in old features. Two new ones: (1) the check result shown after clicking no longer matches what reload shows (Ruth); (2) the dashboard tracker block now disagrees with the hours total after import (Owen). Round 6 regressions (CSV round trip, stale tags) are fixed.

## 3. Top 10 fixes

1. **Never show an open status from a check that did not persist (High, Ruth).** Save the result before showing it, one source for listing, tracker and dashboard. Use the student's local date, not UTC.
2. **Resolve every check (High, Owen, Caleb).** Time out after about 30 s with "We could not find their volunteer page", say "No website on file" up front, show a disabled "Checked today at X" instead of removing the button.
3. **Dashboard tracker block (High, Owen).** Reload /dashboard after import; show real sessions, not "Nothing tracked yet".
4. **Conflict toast above scrim (High, Owen).** Raise z-index and clear the scrim on Cancel.
5. **Map first view and sheet (Medium, Nora, Caleb).** Open on the profile city or the US. Clear the sheet when the view or search changes. Clear "Loading sites...".
6. **Day-one dashboard (Medium, Nora).** Put the start card with the setup card, one exit.
7. **Neutral program wording (Medium, Ruth).** "Your application" until a path is chosen, hide AMCAS Most Meaningful for nursing and pre-PA.
8. **Status words on cards and popups (Medium, Caleb, Owen).** "Not confirmed yet" instead of "Varies", label time commitment separately.
9. **Weekly shift Place suggestions (Medium, Ruth).** Saved and logged places first.
10. **Summary numbers and sign-up return (Medium, Owen, Nora).** Comma format, fix per-week average, return to the listing after sign-in.

## 4. Bugs list

High: New #1 to #3, conflict scrim. Medium: map globe and stale sheet, day-one start card hidden, AMCAS copy, status "Varies", place suggestions, summary numbers, sign-up return, generic word search, "look-alike" copy, missing dashboard feedback box, "How did you apply?" after logged shift. Low: Premium nags, repeated tracker lines, "1 hrs", no delete confirm, spinners at 0, "Browse OH", per-place off claim, goal toast when unchanged, "Loading sites...".

## 5. Want MORE / LESS (counts, of 4)

More: honest openings data (3: Nora, Ruth, Caleb), email alerts when sending resumes (4), check results that resolve (3), map on my city (2), Changes card visible (2), place suggestions (1), PCE column and weekly pace (1).
Less: Premium upsell (2), repeated status text (2), stale map text or sheet (2), "Varies" (2), AMCAS wording (1), leftover scrims (1).

## 6. Feature ideas, value over effort

1. Disabled "Checked today at X, try tomorrow" state: cheap, fixes trust.
2. "No website on file" with "Tell us their website" link: cheap, feeds the directory.
3. Map "Near me / Show Denver" button: cheap.
4. PCE and HCE column in the Hours table: cheap, direct CASPA value.
5. Hours per week bar against the goal: medium, a weekly reason to open.
6. "Nothing due today" note on Shifts to confirm: cheap.
7. Local-timezone dates on checks: cheap.

## 7. Quick wins (under an hour)

Comma in summary numbers, "1 hour" grammar, scrim z-index, "Not confirmed yet" on Explore cards, clear map sheet on search, hide Premium line from account menu, drop "Browse OH", default spinners blank, neutral wording before path, one status line per tracker row.

## 8. Profile data and verification

Students entered career path, city and years of hours without hesitation, and imported spreadsheets (Owen 6 rows, Caleb 4). In return they wanted ranked openings near them, the goal default, and a CASPA summary. Nobody was asked to verify an account this round, so this round has no new evidence on acceptable verification. Prior rounds stand.

## 9. Value: what they get beyond Google plus a spreadsheet

They get one place that imports the old spreadsheet with a plain-words preview, dedupes, tags PCE, and exports a CASPA-style summary (Owen). They get recurring shifts that ask "did you go?" (Ruth), honest "Not confirmed yet" instead of stale listings (Caleb), and nearby places with distance. Weekly return needs: a trustworthy check result, a visible "Changes at your saved places" card, an hours-per-week view, and real email once sending is on. Right now the only weekly pull is the shift-confirm card.

## 10. Would they come back and why

| Persona | Back? | Why |
|---|---|---|
| Nora | Maybe | Wants one next step on day one, map on Denver, a real weekly email. |
| Owen | Yes, with a caveat | Import and CASPA summary win. Would not trust the check or conflict flow yet. |
| Ruth | Yes | Shift flow is quick. Trust in listing status must be fixed first. |
| Caleb | Not yet | Most listings are unconfirmed and checks hang. Needs dental-relevant confirmed places. |
