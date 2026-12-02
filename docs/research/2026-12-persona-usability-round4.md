# ClinicalHours persona usability report, round 4 (Dec 2026)

Five brand-new test accounts on the live site: Nia (pre-PA, Denver, phone), Ben (high school, Phoenix, laptop plus phone), Sofia (pre-med, Boston, laptop plus phone check), Raj (pre-dental, Dallas, phone), Mei (pre-med freshman, San Diego, laptop plus phone check). Round 3 report was read for comparison, as were the round 1 and round 2 files on disk.

## Read this first

- Core flows now hold up. Setup, saving a place with no "verify your email" dialog, goal save and validation, the pace card, the 24-hour cap, and the checklist count all worked for all five. The checklist journal-credit bug from round 3 is gone: it ended at "Setup complete" only after a journal entry (Sofia, Mei).
- The product still feels like a pre-med/AMCAS product to everyone else. AMCAS wording and MD-only costs show on pre-PA and high school accounts (Nia, Ben). The cost calculator defaults to 20 MD schools and MD-only fees for a PA student.
- Trust problems in the data are now the biggest risk: dashboard distances disagree with Explore (Ben), the dashboard saved-places card drops a place (Sofia), "Sorted A to Z" is not alphabetical (Mei), and the result count is always "24+" (Nia).
- The first-run tour still opens over the dashboard and swallows the first tap (Nia, Ben). It was a "still broken" in round 3 and round 1 too.
- The map is still down for all five. The fallback banner is graceful, but it is the oldest open item.
- Email deliverability and email visuals (your other request) were not covered. No tester triggered or received an email, and the only email setting seen was one toggle, "New places near you". That needs a separate check with a real inbox (see "Not covered").

## Items dropped or downgraded as likely tester error

- Date typing "did not work" or digits "landed in Hours" (Ben, Sofia, Raj, Mei, Nia). Raj and Nia typed the same field by real key presses and it saved. This is automation. The one repeated real point is the native date input sitting over the "Show date picker" button (Sofia, Raj, Mei). Kept as low.
- "Timezone CST" in the reminder dialog (Nia in Denver, Ben in Phoenix). The test browser was on Central time and the app uses the device zone. Same call as round 3. Dropped.
- "No toast after saving" (Raj). Four others saw "Saved to your tracker". Timing in automation. Dropped.
- "Good evening, Test" (Raj). The test account's name is Test. Dropped.
- "Duplicate error messages in the DOM" (Raj). Most likely a visible message plus a screen reader live region. Not a user-facing bug. Dropped, with one line in Quick wins to confirm.
- "Could not find a reminder calendar" (Mei). Nia and Ben found Remind Me on the listing page, and Ben's calendar rendered correctly. Mei only looked on the dashboard, tracker and settings. Not a bug, but a discoverability note (see Feature ideas).
- Home page phone hero: Nia says the search box is below the fold, Raj measured it at about 478px, visible. Conflict, kept as a low "check on a real phone".
- Mei's "Organization has no suggestions" versus Sofia's "suggestions from saved places appeared". Conflict. Mei typed an unsaved name first, and her second attempt was after saving. Kept as "needs repro", not a confirmed bug.
- Ben's "Edit with 30 hours closed silently once, then showed the error". Sofia and Raj got the message every time. One-off, kept as low, needs repro.
- Raj's "would recommend" field arrived malformed. Read as "yes, with reservations".

---

## New features: works / broken / confusing

| Feature | Works | Broken | Confusing |
|---|---|---|---|
| Hours linked to saved places ("Hours by place", tracker Hours column) | Free-text org that matches a saved place is credited (Sofia). Totals and per-place sums right (Ben, Mei, Sofia). | Dashboard saved-places card shows only 3 of 4 places and hours on only one (Sofia). An unsaved org's hours never show on the tracker (Nia). | "Hours by place" is collapsed by default (Sofia). Org field suggestions disagree between testers (Mei vs Sofia). |
| Duplicate last shift | Copies org and hours, date set to today (Nia, Ben, Sofia, Raj, Mei). | Drops the PCE/HCE tag (Nia), so totals by type go wrong. | Nothing says the date resets to today or notes clear (Sofia). |
| Goal editor (save, reload, validation) | Saves and persists across reloads for all five. 0, -5 and "abc" give clear messages. | None. | A goal below logged hours is accepted and reads "Goal reached: 7 hours logged (goal 5)" with no warning (all five). |
| Dashboard setup checklist | Counts 1, 2, 3 of 4 and ends only after a journal entry. No stale "0 of 4". | None. | Application year is asked in setup, in a dashboard strip and in an "Application year: Not set" tile (Nia, Sofia, Mei, Ben). |
| Save without email verification | Works from results, listing and dashboard (all five). | None. | None. |
| Tracker CSV import and import helper | Preview lists rows, warns about a bad date, "Imported 4 rows" (Sofia). Helper prompt is clear (Nia, Sofia, Raj). | Importing an already saved place creates a second "Yours" row with no duplicate warning (Sofia). | None. |
| Journal import and "From your hours log" | Step 1 prompt is readable and says it only changes layout (Nia, Ben, Mei, Raj). Session notes are pulled in. | None. | Prompt asks for "## YYYY-MM-DD" headings but the hint says "3/14/2025" (Mei). "Notes are not included in exports" sits under a list of notes (Mei). ".md (Notion export)" jargon (Ben). |
| Setup dialog (path, city, school, grad year) | City search auto-fills the state (all). Grad year and path carry into Settings. About two minutes. | First dashboard render can still say "Pick your graduation year" after Finish (Raj). Dashboard shows application year to a high school student (Ben). | Path and application year share one screen (Nia). |
| School picker | "Baylor" works (Raj). Free text saves. | "UT" returns Tennessee, Utah, Dartmouth, and UT Dallas is missing for a Dallas student (Raj). | None. |
| Search and Explore sorting | "va" works well, nearest-first by ZIP works (Nia, Raj). | "osu" substring junk (Raj). "Sorted A to Z" label with non-alphabetical order (Mei). Count always "24+" (Nia). | "Varies" status has no legend (Nia, Mei). |
| Cost calculator | CASPA and AADSAS lines and totals are correct and sourced (Nia, Raj). | Defaults to MD schools and MD-only fees for a PA student (Nia). | None. |
| Map and fallback | The fallback list banner is readable. | Map unavailable for all five. | None. |
| Listing data | No raw "link_check" labels. "How to apply" is readable. | Header "Checked Nov 2026" vs "Checked Dec 1" on one page (Nia). Mayo "Clinic" vs "General Acute Care Hospital" (Ben). Raw names with "_502" (Ben). Missing word in OSU About text (Raj). | Generic boilerplate on many pages (Sofia, Ben). "Checked today" on every dashboard opening (Ben). |
| Product tour | Five steps, Replay in Settings, clear text (Nia, Raj, Mei, Sofia). | Opens over the dashboard and blocks the first tap or the Edit goal button (Nia, Ben). | Skip link is at the bottom. |
| Reminder dialog | Past days disabled, Today highlighted (Ben). | None. | Hard to find from the dashboard (Mei). |
| Follow-up dates and "Coming up" | Date set, shows "Follow up in 3 days" (Sofia, Mei). Two-week window is right. | None. | No add-to-calendar action there (Mei). |
| Pace card, 24-hour cap, edit session | All correct at zero and with data. Notes show in the list. | None confirmed. | Heatmap last column clipped and org field truncated on a 390px phone (Nia). |
| Settings > Emails | Single toggle seen (Nia). | Not tested. | Not tested. |
| Settings > Profile completeness | Autosaves, "What this unlocks" list helps (Nia). | "50% (4 of 8)" when five fields were filled (Nia). | Asks phone, LinkedIn, GPA, resume early (Ben, Mei). |

---

## 0. Round 1 fixes: verified fixed / still broken / regressions

| Round 1 item | Status | Evidence (round 4) |
|---|---|---|
| Save blocked by verify-email gate | **Fixed** | All five saved from results, listing and dashboard with no dialog. Button changes to "Saved". |
| Setup checklist stale or "0 of 4" | **Fixed** | Counts up correctly (all). Round 3's early "Setup complete" regression is also gone. |
| "Add your location" card after location entered | **Fixed** | Not seen. |
| Map blank | **Still broken** | Fallback banner for all five. |
| Explore "Something went wrong" | Not seen | No tester hit it. |
| Tracker dates not persisting | **Fixed** | Follow-up dates persisted and showed under Coming up (Sofia, Mei). |
| Log hours date input overlap | **Still broken** (low) | Picker button still covered (Sofia, Raj, Mei). Typing works. |
| Pace card "behind pace" at 0 | **Fixed** | "0 hrs/wk", math right (all). |
| Year fields start in past | **Fixed** | Application year options 2027 to 2030 plus "Not sure yet", never preselected. |
| School picker returns nothing | **Partly fixed** | Names appear, but acronym and local ranking is poor (Raj). |
| City then State | **Fixed** | State auto-fills. |
| Goal editor reverts silently | **Fixed** | Clear inline messages, saves persist. |
| Hours cap and absurd values | **Fixed** | Clear message. |
| Search ignores city | **Fixed, new issue** | Nearest-first works. "osu" still returns junk and the page does not say results are far away (Raj). |
| Tour overlay blocks first click | **Still broken** | Nia, Ben. Raj and Mei were fine, so it depends on how the tour opens. |
| Listing internal labels | **Fixed** | None seen. |
| Directory names | **Still broken** | "Valle del Sol_502" (Ben). |
| Premium upsell high up | **Still there** | Ben, Mei. |
| Hours default of 2 | **Fixed** | Hours field empty by default (Raj). |
| Duplicate-looking copy and errors | **Partly fixed** | "Goal reached: 12 hours logged (goal 5)" now reads cleanly. |

**Regressions found this round:** none in round 1 items. New problems: duplicate-shift tag reset, cost defaults, dashboard distances and card gaps.

---

## 1. Top 10 issues to fix

1. **Non-med paths get AMCAS and MD content (High).** Nia, Ben (Mei confused by the term). Pages: /journal ("AMCAS lets you mark up to 3 entries"), /hours ("Export a summary for AMCAS", "Premium can draft your AMCAS descriptions"), /tools (AMCAS drafter, 17 AAMC competencies), dashboard, home page pitch. Repro: finish setup as Pre-PA or High school, open those pages.
2. **Cost calculator defaults to MD (High for PA and dental).** Nia. /costs. Set path Pre-PA: still 20 MD schools, MCAT $345, MSAR $28, PREview $100. Her total read $5,087 against about $1,460 of CASPA-relevant items. Dental (AADSAS) rows were fine (Raj).
3. **Dashboard distances and order disagree with Explore (High).** Ben. Dashboard "Openings near Phoenix": Banner 8 mi, Deer Valley 7 mi, Lincoln 1 mi, not nearest first. Explore says Banner 1.4 mi. Listing says Valleywise 0.6, Explore 0.8. Every row says "Checked today". Repro: Phoenix profile, compare dashboard to /opportunities.
4. **Tour opens over the dashboard and eats the first tap (Medium-High).** Nia, Ben. /dashboard right after Finish or on reload. Nia's first Save did nothing, Ben's Edit goal button was blocked. Third round in a row.
5. **Dashboard "Your saved places" card drops a place and hides hours (Medium).** Sofia. Four saved, three shown, Boston Medical Center (4.5 h, the most) missing, only one place shows hours, while "See all in Tracker (4)" says four. Repro: save four places, log hours at two, open /dashboard.
6. **Duplicate last shift loses the PCE/HCE tag (Medium).** Nia. /hours, log an 8-hour HCE shift, tap Duplicate last shift, Experience type is "Not tagged". Saving silently skews per-type totals.
7. **Teen eligibility is invisible (High for high school, one persona).** Ben. Every listing says "They haven't listed any" for requirements and "often 18". No minimum-age field, no "accepts under 18" flag. This is the reason a 16-year-old would leave.
8. **Search and sort labels are untrustworthy (Medium).** Mei ("Sorted A to Z" but Charter Hospice before Absolute Hospice, /opportunities?q=San+Diego), Nia (count always "24+ places" even with a type filter), Raj ("osu" returns Urosurgical and Ammonoosuc; nearest is 914 mi away), Nia and Mei ("Varies" with no legend).
9. **Application year and graduation year asked repeatedly, and shown to the wrong path (Medium).** Nia, Sofia, Mei, Ben. Setup step, dashboard "When are you applying?" strip, "Application year: Not set" tile, and a benchmark card that asks for the grad year already given (Nia, and Raj on first render right after Finish). High school accounts still see the application year chips (Ben).
10. **Tracker CSV import duplicates a saved place (Medium).** Sofia. /tracker, Import, a CSV row for an already saved place (Massachusetts General Hospital) creates a second "Yours" row. Preview says "added as your own clinics" with no duplicate note.

Also near the line: map still down (all five, covered in Bugs), listing data hygiene (Ben, Nia, Raj, Sofia), school picker ranking (Raj).

---

## 2. Bugs list (deduped, high first)

**High**
- Dashboard vs Explore distances, ordering and "Checked today" disagree (Ben).
- No under-18 eligibility data on listings (Ben).
- AMCAS and MD wording and tools on Pre-PA and High school accounts (Nia, Ben).
- Cost calculator defaults to MD schools and MD-only fees for a PA account (Nia).

**Medium**
- Tour auto-opens over dashboard and blocks the first tap (Nia, Ben).
- Dashboard saved-places card shows 3 of 4 and uneven hours (Sofia).
- Duplicate last shift resets the PCE/HCE tag (Nia).
- CSV import creates a duplicate of an already saved place with no warning (Sofia).
- "Sorted A to Z" label does not match the order (Mei).
- Explore count always "24+" even with filters, and "Varies" has no legend (Nia, Mei).
- Short searches substring-match junk, and far results are not flagged (Raj).
- School picker ranks acronyms poorly, UT Dallas missing for a Dallas student (Raj).
- Application year shown on the high school dashboard (Ben), asked more than once for others (Nia, Sofia, Mei).
- Benchmark card can say "Pick your graduation year" right after Finish (Raj) and asks again even when set (Nia).
- Map unavailable, fallback banner (all five).
- Raw directory names ("Valle del Sol_502", "_1209") (Ben).
- Mayo Clinic Arizona: type "Clinic" but About says hospital (Ben).
- Inconsistent check dates on one listing: "Checked Nov 2026" and "Checked Dec 1" (Nia).
- Generic boilerplate and "Not listed / Not confirmed" filler on listing pages (Sofia, Ben).
- Premium upsell on Hours, Tools, Dashboard, Settings before the user has logged anything (Ben, Mei).
- Settings asks for phone, LinkedIn, GPA, resume with the first visit (Ben, Mei).

**Low**
- Date input covers the "Show date picker" button (Sofia, Raj, Mei). Real keyboard path works.
- Organization field: suggestions inconsistent, needs repro (Mei vs Sofia).
- Unsaved org's hours do not appear on the tracker (Nia).
- Goal below logged hours is accepted silently (all five).
- Profile completeness "50% (4 of 8)" with five fields set (Nia). Ben saw "4 of 6", which may be correct.
- Edit session at 30 hours closed with no message once (Ben), needs repro.
- Red error ring stays on Hours after a valid value (Raj).
- Missing word in OSU Total listing: "the in Columbus" (Raj).
- Duplicate search suggestions for Henry Mayo Newhall (Ben).
- "Nearby places" distances read as distance from the visitor (Mei).
- Guilt copy "The details are gone by Friday" on dashboard and Hours (Nia, Mei).
- Journal notes line contradicts the list above it (Mei). Import prompt and hint use different date formats (Mei). ".md (Notion export)" jargon (Ben).
- Phone layout: org field truncates and dropdown arrow overlaps, heatmap last column clipped (Nia). Dashboard place names truncated at 1366px (Sofia).
- Nav label "Explore" goes to /opportunities (Sofia).
- "Hours by place" is collapsed by default (Sofia).
- Empty-state line "Nothing tracked yet" sits under the wrong heading (Mei). Dashboard is long at zero data (Raj).
- "AMCAS is easy later" in the tour is unexplained for a freshman (Mei).
- "Volunteering under 18" tip repeated on Tracker, Hours and Settings (Ben).
- Reminder button states and disabled-until-date have no hint (Nia).
- Home page "Checking" rows on the sample card look unfinished (Nia).
- Hero video height on phone, check where the search box lands on a real device (Nia vs Raj).

---

## 3. What students want MORE of, and LESS of

**More (count of personas, out of 5)**
- Path-aware content: CASPA and PA costs, wording, benchmarks, exports, hidden AMCAS tools (2: Nia, Ben). Raj wants a short dental/AADSAS "what counts" block (1).
- Real statuses and dates on listings: a plain "Varies" explanation, one check date, application deadlines (4: Nia, Raj, Mei, Sofia).
- Hours tied to places, everywhere: tracker, dashboard card, org suggestions (3: Nia, Sofia, Mei).
- Consistent distance and honest counts or sort labels (3: Ben, Nia, Mei).
- Deadline view or "Coming up" with calendar export or reminder (3: Sofia, Mei, Ben).
- Teen eligibility, parent consent and a high school checklist (1: Ben).
- Export that matches a spreadsheet or the application form (2: Sofia, Nia).
- A weekly pace line against a target (2: Mei, Raj).
- A working map (3: Mei, Sofia, Ben).
- Better school and local matching in search (1: Raj).

**Less**
- AMCAS, MCAT, primary and secondary language off the wrong paths (3: Nia, Ben, Mei).
- Repeated application-year and graduation-year questions (4: Nia, Sofia, Mei, Ben).
- Guilt and urgency copy (2: Nia, Mei).
- Premium upsell before any use (2: Ben, Mei).
- Early profile fields: phone, LinkedIn, GPA, resume (3: Ben, Mei, Nia).
- Boilerplate and "Not listed" filler on listings (2: Sofia, Ben).
- Auto-opening tour (2: Nia, Ben).
- Empty cards at zero data (2: Raj, Mei).
- Raw names and noisy search matches (2: Ben, Raj).

---

## 4. Feature ideas worth building, ranked by value/effort

1. **Path-aware defaults (cost calculator, copy, tools, benchmarks).** High value, medium effort. Four of five paths are not pre-med and it is the top complaint.
2. **Teen eligibility field and filter, shown as "Not listed" when unknown.** High value for the high school path, medium effort (data work, not code).
3. **One distance function used on every page, with real "Showing X of N" counts.** High value (trust), low effort.
4. **Dedupe on import and on save ("already on your tracker: skip, merge, import anyway").** Medium value, low effort.
5. **Offer "Save this place" after logging hours to an unsaved org.** Medium value, low effort. Closes the tracker/hours gap (Nia).
6. **Show saved-place hours on every dashboard card.** Medium value, low effort.
7. **Add-to-calendar file for each Coming up follow-up.** Medium value, low effort. Mei wanted a reminder with no email needed.
8. **CASPA/AMCAS-shaped export of hours and experiences, plus spreadsheet-column export.** High value, higher effort. Nia and Sofia both asked.
9. **Weekly recap line ("2 places checked, 3.5 hrs this week") on the dashboard.** Medium value, low effort. Feeds weekly return (see section 7).
10. **Acronym and local-first school search, and "use my school" hint.** Low-medium value, medium effort.
11. **Goal editor note when the new goal is at or below hours already logged.** Low value, very low effort.
12. **Copy-ready under-18 email template for the volunteer office.** Low-medium value, low effort (Ben).

---

## 5. Quick wins (under an hour each)

- Make the tour opt-in, or let the page stay clickable behind it. Do not auto-open it on reload.
- Keep the experience tag (and org link) in Duplicate last shift. Add "Date set to today" as helper text.
- Change "Sorted A to Z" to the real order, or sort A to Z.
- Replace "24+ places" with "Showing 24 of N", and add a one-line legend for "Varies".
- Remove "The details are gone by Friday" and the "By Friday you won't remember" copy.
- Hide the application-year chips on the High school path, and hide the dashboard strip once the year is answered or skipped.
- Show the saved grad year as selected in the benchmark card, and fix the first-render case after Finish.
- Swap AMCAS for CASPA or neutral wording on Journal, Hours and the dashboard when the path is Pre-PA, and for neutral wording on High school.
- Add a "from this place" label to Nearby places distances.
- Use one "Checked" date per listing.
- Open "Hours by place" by default.
- Strip trailing "_NNN" from directory display names.
- Fix the missing word in the OSU Total About text template, and check the template for the same gap.
- Move Settings fields phone, LinkedIn, GPA, resume under a collapsed "Application kit, later" block.
- Show a "Goal is below your logged hours" note once in the goal editor.
- Confirm the doubled error text in the Log hours and goal forms is a live region and not visible twice.

---

## 6. Profile data and verification

**What students would enter now (by persona)**

| Field | Would enter | Notes |
|---|---|---|
| Career path | All five | Obvious and needed. |
| City and state | All five | Auto-fill works. Ben would give city only. |
| School | Nia, Sofia, Raj, Mei yes. Ben only if it unlocks something. | Picker friction for Raj. |
| Graduation year | All five | Wants it shown back (Nia, Raj). |
| Application year | Nia says "once I know it". Mei says "Not sure yet". | Never preselected, good. |
| Major | Maybe, if the dashboard uses it (Mei) | |
| Phone, LinkedIn, GPA, resume | **None of the five, not yet** | Ben (16) would not. Nia and Mei would wait until applying to a specific place. |

**What they want back for it.** A real comparison to something that matters this week: PCE/HCE hours against their program's expectations (Nia), pace against their graduation-year class (Mei, Sofia), openings near their school city with a check date (Mei, Raj), teen eligibility and timing (Ben). Without that, setup feels like a form (Mei).

**When verification is acceptable.** Nia and Mei both said: when they want reminders or syncing across devices, not before the first save or the first logged shift. All five saved and logged without a verify prompt in round 4, which matches this. Mei would want the reason shown next to the prompt. A minor (Ben) should not be asked for a lot of personal data at any point. Parental consent is a question for a different flow.

**Ask-at-the-point-of-need plan.** Setup: path and city. Later, with a reason shown: school and graduation year (for the benchmark), application year (for the timeline), and phone, LinkedIn, GPA and resume only when applying to a specific place.

---

## 7. Value: what the site gives students they cannot get from Google plus a spreadsheet, and what would make them come back weekly

**What is already better than Google plus a spreadsheet**
- Nearby places sorted by distance, with a ZIP or "Use my location" and a type filter in one place (Nia, Raj).
- Hours with PCE/HCE split and per-place totals, calculated for you (Nia, Ben, Sofia). A spreadsheet needs formulas for this.
- The journal pulling in session notes so there is no retyping (Nia, Mei).
- A messy-notes import helper with a clear prompt (all five liked it), which helps students who already keep a spreadsheet.
- Costs with sources, including the AADSAS and CASPA fee schedules (Nia, Raj).
- Follow-up dates surfaced on the dashboard (Sofia, Mei).

**What is still missing**
- Honest status. "Varies", mismatched check dates and "Checked today" on everything remove the main advantage over Google.
- Deadlines and requirements per place, which is what Sofia wanted instead of maintaining a sheet.
- A benchmark with data behind it. Class comparison says "pick your year" or "advisor targets" (Nia, Raj).
- A path-specific answer (CASPA, AADSAS, teen). Today it feels like an MD tool for everyone.

**What would bring them back weekly**
1. A changed list: "N places opened or changed near you this week" with the check date (Mei, Raj, Sofia).
2. A pace line against a dated target ("1.8 hrs/wk toward 150 by March") (Mei, Raj).
3. A follow-up that reaches them before the day, by calendar file or the existing email toggle (Mei).
4. A weekly recap ("2 places checked, 3.5 hrs this week") (Mei).
5. For high school, a teen timeline with program windows (Ben).

Mei's summary applies to all five: right now it is useful for a first session, and not yet a weekly habit.

---

## Not covered

- Email deliverability and email visuals (the sender is clinicalhours.org@gmail.com). No tester received or inspected an email, and "Settings > Emails" showed only the "New places near you" toggle. This still needs a separate check: send each template to a real Gmail and an Outlook inbox, and review headers for SPF, DKIM and DMARC. Note that a Gmail address as the From cannot carry its own DKIM from a third-party sender and Gmail's DMARC policy may cause rejects or spam placement, so a verified own-domain sender is the usual fix.
- Real-phone date picker behaviour, the map, and the reminder email path.
- Admin pages, feedback forms, hospital contact, and account deletion were out of scope for the testers by design.
