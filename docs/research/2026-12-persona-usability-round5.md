# ClinicalHours persona usability report, round 5 (Dec 2026)

Regression pass after a large release. Six brand-new test accounts on the live site: Ava (pre-med, Nashville, phone), Diego (pre-PA, Phoenix, laptop), Lena (pre-nursing, Minneapolis, laptop), Noah (high school, Atlanta, phone), Hannah (pre-med, Boston, laptop, signed out then in), Sam (pre-PA returning user, laptop, account and settings stress test). Rounds 1 to 4 were read for comparison.

## Read this first

- The hours core is solid: log, edit, delete with Undo, import with preview and Undo, goal editor, weekly shifts, Confirm / Change hours / Didn't go with Undo, journal, tracker CSV export all worked for most testers.
- Three things are plainly broken and public: the listing survey fails to save (HTTP 500 from listing_reports, Ava and Diego), an internal import label with a person's first name shows in public Nearby places (Ava), and ending a weekly shift says "Ended" but the shift stays active and the calendar file becomes malformed (Lena).
- The CASPA summary is now the biggest trust risk for pre-PA students: an imported period total becomes a "120 hours per week" experience (Diego).
- "Ask us to check" behaves three different ways (15 second read, 6 second read, "next few days" queue) and the copy does not match the brief or the behavior (Ava, Noah, Hannah).
- The tour no longer auto-opens and swallows taps. That open item from rounds 1 to 4 looks fixed (Noah, Hannah).
- Email is paused. Several screens still imply email (reset page, bell copy, default-on switches).

## Items dropped or downgraded as likely tester error

- Typing into native date and time spinbuttons "rejects values" (Lena, Hannah, Ava, Diego, Noah). Same automation artifact as round 4. Dropped, except Diego's import-preview date cell which is a real covered-input problem (kept as a bug).
- "Timezone CST" in Remind Me (Diego in Phoenix, Noah in Atlanta). Test browser was on Central time and the app uses the device zone. Dropped again, as in rounds 3 and 4.
- Lena's place saved as "0700A": her own stray keystroke. Dropped.
- Noah's mistyped slug showing "may have moved": expected for a wrong URL. Dropped.
- Hughes Spalding pointing at choa.org (Noah): unverified and plausibly correct. Dropped.
- Ava's "could not confirm the tour runs": Diego, Noah, Hannah and Sam all ran it. Tool trouble. Dropped. Diego's note that tour text is missing from the accessibility tree is kept as low.
- Sam's "dashboard feedback box missing": Ava, Noah and Hannah all found and used it. One account's state or timing. Downgraded to needs repro.
- Hannah's "Changes at your saved places not shown" and Lena's "Shifts to confirm not shown" before a shift was due: correct behavior for those accounts. Kept only as a discoverability note.
- Diego's undo toast "gone when I came back": timing in automation. Kept only as a low idea (longer Undo).
- Diego held the CSV export download step and Hannah skipped export: not product issues.

---

## Feature: works / broken / confusing

| Feature | Works | Broken | Confusing |
|---|---|---|---|
| Listing survey "Are they taking volunteers right now?" | Card renders with Yes / No / Not sure / Skip. | Every answer fails with "We couldn't save that" (POST listing_reports 500) (Ava, Diego). | Hannah skipped it rather than guess. |
| Hours survey "How did you apply?" | Appears after a shift. | Online form and Skip do not dismiss the card (Ava). | |
| Ask us to check | Signed out: queued message (Ava, Hannah). Signed in: live read in 6 s (Noah, Mercy Care) and 15 s (Ava). | No result in 16 to 25 s on some listings, copy says "next few days" (Noah Crawford Long, Hannah). Dashboard and tracker still show the button after it was used, click says only "Checked today." (Noah). | Signed out, the button just vanishes with no sign-in prompt (Hannah). Brief promised a few seconds. |
| Save then Undo | Delete hours Undo works (all). Tracker delete shows a confirm and Undo, note comes back (Sam). | Unsave toast on the listing has no Undo (Ava). | Explore says "Remove from saved", tracker says "Delete" (Sam). |
| Setup card (path, city, year, How did you hear) | Light, skippable, collapses after city (Noah). City saves and Openings reorder (all). | Pre-PA / High school / Pre-nursing silently change the goal 150 to 2000 / 50 / 100 with no note at the moment (Diego, Noah, Lena). | Titled "Two quick questions", shows three. City asked again in Openings near you (Ava, Hannah). Three setup prompts on dashboard, Explore, tracker (Sam). |
| How did you hear about us | Dropdown saves. | Not in Help > Send feedback (Noah). | "Other" has no text box (Noah). |
| Import my hours | Messy rows parse, duplicates skipped, Undo works, hours formats 3h and 3:30 parse (Ava, Diego, Hannah). | Invalid date row cannot be fixed inline (Diego). "Total" prefix breaks the date (Diego). "Total Oct 2026" flagged Needs a date (Ava). Import modal auto-opens on dashboard reload (Ava). | Two reasons run together ("Needs a date. More than 24 hours"). Empty "Columns" heading, "abc" hours silently blanked (Hannah). |
| Application summary / CASPA copy | PCE/HCE tagging per entry works and totals add up (Diego). | Period total becomes its own experience at 120 hours per week. Every one-day entry shows hours per week equal to total. "All places" counted as a place (Diego). | Activity names on import do not match summary Type values (Diego). |
| Recurring weekly shifts | Create, edit, pause, resume work (Lena, Hannah, Ava). | End toast says ended but shift stays active after reload, ICS gets UNTIL before DTSTART (Lena). | Place is free text, no suggestions (Lena, Hannah). Without a start time the ICS is all day and the reminder does not fire at shift end. Pause hides the whole Shifts to confirm card, due shift included (Lena). |
| Shifts to confirm | Confirm, Change hours, Didn't go, Confirm all, Undo, note prompt all work and totals are right (Lena). | | |
| Calendar file (.ics) | Valid when a start time is set. | UID domain is clinicalhours.com, site is .org (Lena). | |
| Journal | Entry saves, "From your hours log" pulls session notes (Ava, Hannah, Lena). | "Start from a shift" copies date and place but not hours (Lena). | Prompt says "physician" for a nursing student (Lena). Hours log panel collapses after save. |
| Dashboard feedback box and Help feedback | Both send, "Thanks. We read every one." (Ava, Noah, Hannah). | Dashboard box not seen on Sam's account (needs repro). | |
| Settings > Emails | Honest "sending is paused", choices save, inline city ask works (Sam, Noah, Hannah). | Reset-password page still promises an email (Sam). | Three switches ON by default (Hannah). No turn-all-off (Sam). "Confirm your email to get these" shown to a verified account (Sam). |
| Bell "Tell me when this opens" | Saves, sign-in carries the tap over (Ava, Hannah). | | Copy says dashboard, Settings says email (Noah, Sam). "Press to turn off". Three overlapping save controls plus Remind Me (Noah, Hannah, Ava). Signed-out tap carried over silently (Ava, Hannah). |
| Changes at your saved places, next-step suggestions | | Not rendered, no empty state, no per-place suggestion text found (Noah, Hannah, Ava). Unverifiable. | |
| Coming up and follow-up dates | Date saves and shows "Follow up in 9 days" (Noah). | After +1 week the card says "Nothing due" while tracker shows Dec 18 (Noah). | |
| Product tour | Five steps, Next / Back / Skip, no auto-open (Diego, Noah, Hannah, Sam). | | Text not exposed to screen readers (Diego). |
| Search, empty state, search-miss ask | Nearest-first by ZIP works (Noah). No-match shows the ask line (Ava, Noah). | Click on "Tell us what you searched for" shows nothing, line just disappears (Hannah). | No did-you-mean for "Houstn" (Hannah). Header says "Nearest" and "Sort A to Z" together (Ava). |
| Hours, goal editor, delete, tracker CSV export | All work. Export filter and "Export all" split works (Sam). | | Same total shown four times on Hours (Hannah). Hours not in main nav, "Tracker" opens applications (Ava). |
| Map fallback | Redirects to the list with a clear banner (Hannah). | Map still down. | |
| Tracker table | Follow-up dates persist, notes survive reload. | Hours, Notes, Actions columns off-screen at 1366 px, no scroll cue (Hannah). | Date fields show 0 / 0 / 0 (Ava). |
| Profile and progress | Path change toast states the new goal (Sam). | Two-tab edit: stale tab silently overwrites newer edit (Sam). | Two progress meters, "3 of 4 steps" vs "10% filled" (Sam). |

---

## 0. Round 1 fixes: verified fixed / still broken / regressions

| Round 1 item | Status | Evidence (round 5) |
|---|---|---|
| Save blocked by verify-email gate | **Fixed** | Saves from listing, results, dashboard with no dialog (all). |
| Setup checklist stale | **Fixed** | Count correct (Sam "3 of 4"). |
| Tracker dates not persisting | **Fixed** | Follow-ups and notes persist (Noah, Sam, Hannah). But Coming up drops a moved date (see Regressions). |
| Map blank | **Still broken** | Fallback banner only (Hannah). |
| Tour blocks first tap | **Fixed** | No auto-open, taps work (Noah, Hannah). |
| Listing internal labels | **Regressed** | "Batch CSV 5 (Raghav)" in Nearby places (Ava). |
| Goal editor reverts silently | **Fixed** | Saves, clear messages (Sam, Hannah, Noah). |
| Log hours default and cap | **Fixed** | Empty default, 24 h cap messages (Diego, Ava). |
| Search ignores city | **Fixed** | Nearest-first, ZIP works (Noah, Ava). |
| Premium upsell high up | Still there | Premium banner on dashboard (Hannah). |
| City then State | **Fixed** | State fills (all). |
| Pace card at zero | **Fixed** | No errors reported. |
| Date picker button covered | **Still broken** (low) | Ava, Hannah. |
| Repeated setup and year questions | **Still broken** | Ava, Hannah, Sam, Noah. |

## Regressions

Things earlier rounds confirmed working that now fail:

1. **Public internal label leak** (round 1 fixed). "Lloyd C. Elam Mental Health Center - Clinic · Batch CSV 5 (Raghav)" in Nearby places, visible signed out (Ava).
2. **Coming up window** (round 4 "Two-week window is right"). After +1 week, a follow-up at Dec 18 disappears and the card says "Nothing due" (Noah). May be the window, but the card copy contradicts the tracker.
3. **Hours by place and per-place counts** (round 4 "per-place sums right"). "All places" total counted as a place, "Places 8", listed beside real clinics (Diego). Trigger is the new period-total import path.
4. **Unsave and delete Undo pattern** (round 4 Undo works on unsave). Listing unsave toast has no Undo (Ava). Tracker delete still has it (Sam).
5. **Path-specific wording** (round 4 open, partly addressed). Pre-PA empty Hours state still says AMCAS (Sam). Journal prompt says physician for a nursing track (Lena).
6. **Clean setup flow** (round 4 "about two minutes, no nags"). New-account nag "You've been using ClinicalHours for a bit" (Diego, Noah), auto-opening import modal (Ava), sticky notice covering a button at 390 px (Noah).

---

## 1. Top 10 issues to fix

1. **Listing survey saves fail (High).** Ava, Diego. /opportunities/{any}, "Are they taking volunteers right now?", tap any answer, POST /rest/v1/listing_reports returns 500, card stays. Likely a grant or row-level security issue on the new table. Also the Hours "How did you apply?" card does not dismiss on Skip (Ava).
2. **Internal import label shown to the public (High, privacy).** Ava. Any Nashville listing, Nearby places list: place type reads "Batch CSV 5 (Raghav)". Show only public type and city, and strip batch names at the data layer.
3. **Ending a weekly shift does not end it (High).** Lena (reproduced twice). /hours > Recurring shifts > End: toast "Ended", reload, still listed with Pause / Edit / End / Calendar, and the .ics has UNTIL 20261202 before DTSTART 20261208. Add a confirm step and Undo, fix state, guard the ICS.
4. **CASPA summary treats an imported period total as a 120 hours per week experience (High).** Diego. Import a "1/1/2026 to 2/28/2026, All places, 120" row, open /hours > Application summary. Never show per-week for single-day or total rows, keep "All places" out of the place count, and say which day the total lands on.
5. **Import preview cannot fix dates and misreads totals (High-Medium).** Diego, Ava, Hannah. Invalid date (2/30/2026) cell is unreachable and says only "Needs a date". "Total 1/1/2026 to 2/28/2026" and "Total Oct 2026" are rejected. Allow inline date fix, say why a row is flagged, and read period totals.
6. **Goal silently changes when a path is picked (Medium, 3 of 6).** Diego (2000), Lena (100), Noah (50). Dashboard setup card, pick path, goal changes with no note. Show "Goal set to N for Pre-PA. Change" at the moment of change.
7. **"Ask us to check" timing, copy and state disagree (Medium, 3 of 6).** Ava (15 s), Noah (6 s versus queued), Hannah (queued, 25 s no result). Make copy match behavior, show "Checked today at 10:42, next check tomorrow", and swap the dashboard and tracker buttons for that state. Signed out should show a sign-in prompt.
8. **New-account nags and clutter (Medium, 5 of 6).** Ava, Diego, Noah, Hannah, Sam. "You've been using ClinicalHours for a bit" on day one, import modal on reload, sticky notice over a button, repeated "You've saved 1 place" cards, city asked in two places, three setup prompts, ten dashboard sections. One next step at the top, setup asked once.
9. **Email promises while email is paused (Medium-High, 4 of 6).** Sam (reset page "we'll send you a link"), Noah and Ava (bell copy), Hannah (three switches default ON). Add a pause note on the reset page with a contact route, say "Shows on your dashboard. Email coming soon" on the bell, and add a turn-all-off link (Sam).
10. **Weekly shift and journal glue (Medium).** Lena, Hannah. Place is free text with no suggestions (also Hannah), start time controls the reminder but is optional with no hint, Pause hides due confirmations, journal "Start from a shift" drops hours, journal prompt says physician. Fix together as one "weekly shift polish" pass.

Near the line: Coming up drops a moved follow-up (Noah), two-tab last-write-wins on hours edit (Sam), hours missing from nav (Ava), tracker columns off-screen (Hannah).

---

## 2. Bugs list (deduped, high first)

**High**
- Listing survey POST listing_reports returns 500 (Ava, Diego).
- Internal batch label and first name in public Nearby places (Ava).
- Recurring shift End does not persist, ICS UNTIL before DTSTART (Lena).
- CASPA summary: total row becomes a 120 h/week experience, per-week equals total on single days, "All places" counted as a place (Diego).
- Reset-password page promises an email while sending is paused (Sam).
- Hours survey card "How did you apply?" does not dismiss on answer or Skip (Ava).

**Medium**
- Import preview: invalid date cell unreachable, "Total" prefix breaks parse, "Total Oct 2026" skipped, mixed reasons run together (Diego, Ava).
- Goal silently changes on path pick, 150 to 2000 / 100 / 50 (Diego, Lena, Noah). Sam's path change in Settings does show a toast, with no Undo.
- Ask us to check: timing and copy mismatch, button stays after use, signed-out button vanishes (Ava, Noah, Hannah).
- Coming up says "Nothing due" after +1 week while tracker has Dec 18 (Noah).
- Two-tab hours edit: stale save overwrites silently (Sam).
- Journal "Start from a shift" does not copy hours (Lena). Prompt says physician for nursing (Lena).
- Weekly shift: place is free text (Lena, Hannah), no start time gives all-day ICS (Lena), Pause hides Shifts to confirm (Lena).
- Unsave toast has no Undo (Ava).
- New-account nag "You've been using ClinicalHours for a bit" (Diego, Noah). Import modal auto-opens on reload (Ava). Sticky notice covers +1 week button at 390 px (Noah).
- Listing first screen on phone: setup and survey cards push Save and Ask us below the fold (Ava).
- Dashboard repeats: same empty-state nudge twice, city asked twice, two year pickers (Ava, Hannah). Three setup prompts and two progress meters (Sam).
- Import does not tag PCE/HCE, 130.5 of 142.5 hours untagged, total row cannot be split (Diego).
- Import Activity names do not match summary Type names (Diego).
- Email: three switches default ON while paused (Hannah), no turn-all-off (Sam), "Confirm your email" shown to a verified account (Sam), bell copy contradicts Settings (Noah, Sam).
- Pre-PA empty Hours state says AMCAS (Sam).
- "Tell us what you searched for" click does nothing visible (Hannah). Needs repro, Ava and Noah only saw it appear.
- No did-you-mean for misspelled city (Hannah).
- Three labels for unknown status: "Varies", "We couldn't confirm this yet", "Not confirmed" (Hannah). Most Atlanta and Houston rows are unknown (Noah, Hannah).
- Tracker table 1917 px in a 1150 px box, no scroll cue (Hannah).
- How did you hear about us: not in Help feedback, "Other" has no box (Noah).
- Changes at your saved places and per-place next-step text not rendered, no empty state (Noah, Hannah, Ava).
- Hours not in main nav, "Tracker" is applications (Ava).

**Low**
- Hours page shows the same total four times (Hannah).
- ICS UID domain .com versus .org (Lena).
- Journal "From your hours log" collapses after save (Lena).
- Tracker date fields show 0 / 0 / 0 (Ava).
- Search header says "Nearest" and "Sort A to Z" (Ava). Placeholder omits ZIP (Noah).
- Three overlapping save and reminder controls, "Press to turn off" (Noah, Hannah, Ava).
- Explore "Remove from saved" versus tracker "Delete" (Sam).
- Landing steps 2 and 3 share the same link text (Hannah).
- Dana-Farber "Rolling" with no source line (Hannah).
- Pre-PA import "ask ChatGPT or Claude" prompt has no privacy caution about supervisor names (Diego).
- Two-click city combobox (Diego). React "Select uncontrolled to controlled" warning (Diego).
- Tour text not in accessibility tree (Diego).
- Remind Me button disabled until a day is picked, no hint (Diego).
- Delete hours has no confirm, Undo only (Noah).
- Signed-out save intent carried over silently after sign-in (Ava, Hannah).
- Period-total toast and "Total" row wording, "Columns" heading empty (Hannah).

---

## 3. What students want MORE of, and LESS of

**More (count of 6 personas)**
- Honest, specific "Ask us to check" feedback: progress, stamp, next check date (5: Ava, Noah, Hannah, Diego, Sam via copy).
- Visible "Changes at your saved places", with an empty state and a "what is next" line (4: Noah, Hannah, Ava, Sam).
- Setup asked once, answers reused, changes explained at the moment of change (5: Ava, Hannah, Diego, Noah, Lena).
- Real statuses and a source line for each (3: Hannah, Noah, Ava).
- Import and CASPA summary handling period totals and per-week math correctly, with inline fixes (2: Diego, Ava).
- Weekly shift tied to directory or saved places, clear Pause / End / Paused badges (2: Lena, Hannah).
- Hours reachable from the nav (1: Ava).
- Path-aware wording (CASPA, nursing, not AMCAS or physician) (2: Sam, Lena).
- Calendar reminders that work without email, including correct end-of-shift reminder (2: Lena, Diego).
- Conflict warning on stale edits and Undo for edits (1: Sam).
- Turn-all-off for email (1: Sam).
- Did-you-mean city search (1: Hannah).

**Less**
- Day-one nags and repeated nudges (5: Ava, Diego, Noah, Hannah, Sam).
- Silent changes (goal, schedule state, auto-save after sign-in) (5: Diego, Lena, Noah, Ava, Hannah).
- Overlapping save and reminder controls (3: Noah, Hannah, Ava).
- Duplicate totals and progress meters (2: Hannah, Sam).
- Email promises while paused (3: Sam, Noah, Hannah).
- Internal labels and survey failures (2: Ava, Diego).
- Three words for "unknown" status (1: Hannah, Noah by implication).
- Native date and time inputs and free-text where a pick-list belongs (2: Lena, Hannah).

---

## 4. Feature ideas worth building, ranked by value/effort

1. **Fix and keep the listing survey, with a visible "Thanks, noted".** Very high value (feeds status data, the core edge over Google), low effort once the 500 is fixed.
2. **"Checked today at 10:42, next check tomorrow" stamp plus live progress on Ask us to check.** High value (trust), low effort.
3. **Period-total handling in import and summary: choose "one entry on last day" or "spread across days", never per-week.** High value for pre-PA, medium effort.
4. **"Your next step" line at the top of the dashboard (next shift, follow-up, or save-place action), replacing repeated cards.** High value, low-medium effort.
5. **Visible "Changes at your saved places" card with empty state ("No changes yet, we check every few days").** High value for weekly return, low effort.
6. **Place suggestions from directory and saved places for weekly shifts and hours.** Medium-high value, low effort.
7. **End and Pause confirm with Undo, Paused and Ended badges, ICS safe from UNTIL before DTSTART.** Medium value, low effort.
8. **Ask for the start time up front, with "sets your calendar reminder", and default to a one hour event.** Medium value, low effort.
9. **Log a shift from a saved listing, pre-filled with place and today.** Medium value, low effort (Ava).
10. **Source and date line behind each status ("read from their volunteer page, Dec 1").** High value for skeptics, medium effort.
11. **Undo on edits and a stale-tab warning.** Medium value, medium effort.
12. **Email turn-all-off link and "email coming soon" copy everywhere.** Medium value, very low effort.
13. **Next-step suggestion on each saved place.** Medium value, low effort.
14. **Did-you-mean search.** Low-medium value, medium effort.

---

## 5. Quick wins (under an hour each)

- Strip batch names from Nearby places type and hide first names at render.
- Make Skip and answer dismiss the "How did you apply?" card.
- Add Undo to the unsave toast.
- Add a pause notice to the reset-password page ("Email is paused. Contact us").
- Change bell copy to "Shows on your dashboard. Email coming soon".
- Show "Goal set to N for {path}. Change" when a setup path changes the goal.
- Remove the "You've been using ClinicalHours for a bit" card for accounts under a week old.
- Open the import modal only from its button.
- Keep period totals out of the "Places" count and out of CASPA per-week fields.
- Add a confirm and Undo to End weekly shift, and clamp UNTIL to DTSTART.
- Copy hours into the journal when starting from a shift.
- Match journal prompt wording to the chosen path.
- Use .org in the ICS UID.
- Replace "Two quick questions" with the real count or trim to two.
- Turn the default email switches OFF, or note they are on by default.
- Add a scroll cue or sticky first columns to the tracker table.
- Label one unknown-status wording across search, listing and dashboard, and fix the tour line "Each listing shows if they are taking volunteers".
- Add a free-text box for "Other" in How did you hear about us.
- Add "ZIP" to the search placeholder.
- Show a blank placeholder, not 0, on empty tracker date fields.
- Show a confirmation or form after clicking "Tell us what you searched for".
- Dashboard saved cards: swap "Ask us to check" for "Checked today" once used.

---

## 6. Profile data and verification

**What students would enter now**

| Field | Would enter | Notes |
|---|---|---|
| Career path | All six | Obvious. Silent goal change is the cost (Diego, Lena, Noah). |
| City | All six | Asked twice on the dashboard (Ava, Hannah). Works well in Emails (Sam). |
| Application year | Ava, Diego, Hannah | Two year pickers with similar labels annoy (Ava). |
| How did you hear about us | Optional, five would answer | Hard to find after setup (Noah). |
| School, graduation year | Not tested this round | Round 4 said yes for most. |
| Phone, LinkedIn, GPA, resume | Not tested this round | Round 4: none would give early. |

**What they want in return.** A named reason at each ask ("so openings near you come first"), the goal explained when it changes (Diego, Lena, Noah), the answer reused everywhere (Ava, Hannah), and something visible weekly such as changes at saved places or a next-step line (Noah, Hannah, Sam).

**When verification is acceptable.** Nobody was blocked by verification this round. Sam's verified account still sees "Confirm your email to get these", which reads as an open step. With email paused, verification has no payoff for the student. Ask for it when email goes live, with the reason, and never block saving, logging or importing. A 17-year-old (Noah) was fine with light setup and no email pressure.

---

## 7. Value: what the site gives students they cannot get from Google plus a spreadsheet, and what would make them come back weekly

**Already better than Google plus a spreadsheet**
- Messy-hours import with preview, duplicate skip and Undo (Ava, Diego, Hannah).
- Goal, pace, per-place totals and PCE/HCE tagging without formulas (Diego, Noah, Hannah).
- Weekly shifts with Shifts to confirm, one-tap confirm and a note carried to the journal (Lena, Ava).
- Nearest-first search by ZIP with a type filter (Noah).
- Journal pulling notes from the hours log (Lena, Hannah).
- Tracker with notes, follow-ups and CSV export that round-trips (Sam).
- Honest paused-email and queued-check messaging (Ava, Sam).

**Still missing**
- Honest openings. Most listings read "Varies" or "We couldn't confirm this yet", and tour copy overpromises (Hannah, Noah).
- A working status feedback loop. The survey is broken and the check button is inconsistent.
- A CASPA-shaped summary that is correct for imported totals (Diego).
- Any visible sign the site noticed a change at a saved place.

**What would bring them back weekly**
1. A "Changes at your saved places" card that is always visible, with an empty state and a check date (Noah, Hannah, Sam).
2. A working "Are they taking volunteers" survey and a visible tally, so statuses improve and students feel part of it.
3. A weekly shift that reminds at the end of the shift and links to the confirm card (Lena).
4. A pace line against a dated goal and a weekly recap ("3.5 hours this week, 1 place checked").
5. A reminder that does not depend on email, since email is paused (Lena, Diego, Sam).
