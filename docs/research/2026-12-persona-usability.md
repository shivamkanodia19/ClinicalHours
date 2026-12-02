# ClinicalHours persona usability report (Dec 2026)

Source: 8 persona testers on the live site (Maya, Jordan, Priya, Marcus, Elena, Sam, Aisha, Kevin). All used test accounts signed in by one-time link. Six tested on desktop 1366x900, Sam on a 390x844 phone, Priya on both.

## Read this first

- The core loop works. Every tester who tried it changed the hours goal, logged a shift, edited it, and saw totals and the dashboard update correctly. Journal entries saved. Light theme worked. Nobody found a math error in hours totals or the cost calculator.
- Two broken things hit almost everyone: Save place on a listing (7 of 8) and the stale setup checklist (7 of 8). Both are in the first-session path, so they matter more than anything else.
- Premium upsell inside core flows was named by all 8 testers.
- Honest gap: no tester reported a lockout, cooldown or delay on editing the hours goal, and nobody tried editing it repeatedly or from two tabs. That is a known worry (a goal that cannot be changed for hours), so it is untested, not cleared. See "What this round did not test".

## Items dropped or downgraded as likely tester error

- Marcus: Export button gave no feedback. Downloads are blocked in the test harness, so this is probably automation, not a bug. Not listed.
- Elena: "session expired", CLI hangs, stalled clicks. Tool trouble. Not listed.
- Marcus: browser close hung. Tool trouble.
- Elena said her test account was not email verified. Priya and Aisha checked the sign-in token and it says email_verified is true. So the gate looks wrong, not the account. Used the token evidence.
- Sam said the Map loaded with no console errors. Priya and Maya both saw Mapbox 401 and a blank map. Sam probably checked the console, not the canvas. Map stays a bug, with 2 confirmations plus 1 conflicting report.
- Kevin: Hours nav link "stays on the dashboard". Only one tester, and it may be a scroll anchor by design. Kept as a low item to verify, not in the top 10.
- Priya: two "Choose File" controls in Settings, timezone showing CST. Single sighting, and CST is the test browser's own timezone. Dropped the timezone; kept the file control as a low item to verify.
- Date typing failures (item 5) are partly automation, since scripted typing into native date inputs is unreliable. But one tester saw a wrong date actually saved, and two saw digits land in the wrong field. Kept, with a "verify with a real keyboard" note.
- Tracker dates not persisting (Aisha only) was flagged by the tester as possibly automation. Kept as a bug to verify first because the impact is high (reminders).
- Jordan's persona had 300 past hours but the account was empty, so he tested with fresh data. Fine, but his "behind pace" feedback is about the fresh state.
- Jordan's feature idea "theme persists" is not an idea, it is a thing that already works. Dropped.

## 1. Top 10 issues to fix

| # | Issue | Severity | Hit by | Page and repro |
|---|---|---|---|---|
| 1 | Save place is blocked or does nothing | High | Maya, Jordan, Priya, Marcus, Elena, Sam, Aisha (7/8) | `/opportunities/<any listing>`: click Save place. Four testers got a "Verify your email first" dialog (Maya, Priya, Elena, Aisha); three saw no visible change, no toast, tracker still "0 sites" (Jordan, Marcus, Sam). The dialog says the account is deleted in 24 hours. The token says email_verified true. Aisha added the same place from Tracker > Add from ClinicalHours with no gate, so the gate is inconsistent. |
| 2 | Setup checklist and prompts are stale after onboarding | High | Maya, Jordan, Priya, Marcus, Sam, Aisha, Kevin (7/8) | Finish onboarding, land on `/dashboard`. It says "0 of 4 setup steps done", "Add your location" and "Set your year" even though city, school and year were just entered. After reload it says 1 of 4, later 3 of 4. Settings says Profile 38% then 63%, a different model. "Set your year" never clears for Priya even with "Not sure yet" chosen. |
| 3 | Map is blank | High | Maya, Priya (Sam disagreed) | `/map`. Basemap and pins missing. Mapbox dark-v11 style returns 401 on every load. Maya also saw a count query on opportunities with coordinates return 500 and the message "Couldn't load opportunities". Looks like a Mapbox token or URL restriction on www plus a failing query. |
| 4 | Date entry in the Log hours and Edit session forms is unreliable | Medium-high (wrong data) | Maya, Jordan, Marcus, Elena, Sam, Aisha, Kevin (7/8) | `/hours` > Log hours. The native date input sits on top of the "Show date picker" button and the Month/Day/Year segments, so clicks fail. Typed digits went into the Hours field for Marcus and Elena (producing 41124 hours). Maya typed 03/01/2027 and it saved as 12/01/2026. Verify with a real keyboard before treating as certain. |
| 5 | Pace and deadline copy is wrong or discouraging | Medium | Maya, Jordan, Sam, Aisha, Kevin (5/8) | `/dashboard` hours card. With 0 hours logged it says "(you're behind pace)" and "Needed to hit it by June 2027/2028". Nobody set that deadline and it does not match the cycle they chose. Aisha: 8 hours logged, "one extra shift a month closes most of the gap" while the gap is 5.4 hrs/wk. Kevin: "behind the pace you set" when none was set. Also class benchmark reads "100 more reaches 100". |
| 6 | Three overlapping year questions, and past years offered | Medium | Maya, Jordan, Elena, Sam, Aisha, Kevin, Priya (7/8) | Onboarding step 1 ("When are you applying" chips), step 3 (graduation year) and dashboard/Settings (Application year). Graduation year starts at 2026, which is already past. No explanation of which year drives the benchmark or the deadline. |
| 7 | School, city and state pickers fail | Medium | Maya, Jordan, Marcus, Sam (school); Maya, Marcus, Kevin (city/state) | Onboarding step 2 and 3, Settings. School search returns nothing for "University of Texas", "Ohio State", "Univ", "Harv". Major has no suggestions. City dropdown then a separate free-text State that blocks Next (Maya, Marcus). Typing "Columb" returned no city (Kevin). Finish is enabled or disabled unpredictably with free text. |
| 8 | Onboarding and copy assume a pre-med MD applicant | Medium | Priya, Elena, Sam, Jordan | Priya (17, high school): no high-school path, "Major" and "Application year" make no sense, no minimum-age filter or field on listings. Elena (pre-PA): default goal stays 150 not 2000, AMCAS wording where CASPA applies, no PCE vs HCE split. AMCAS and Premium copy shows on hours, journal, tools and tour. Maya also asked what counts as clinical experience and found no answer. |
| 9 | Form validation is silent or missing | Medium | Priya, Marcus, Aisha, Elena, Jordan, Maya | Goal editor: 0 or -5 closes the editor and quietly keeps the old value (Priya, Marcus, Aisha). Goal can be set below logged hours: 5 vs 9 logged shows "Goal reached" (Elena). Hours field accepts 41124 (Elena) and 180 only fails on Save (Jordan). Maya: Save changes silently failed with an open dropdown, fields aria-invalid with no message. |
| 10 | Directory data and listing page polish | Medium | Maya, Jordan, Priya, Elena, Sam, Aisha, Marcus | `/opportunities`. "@heart Hospice" sorts first (5 testers). Duplicates ("1st Care Palliative", "219 Health Network"). Some results show no state, so Austin IN/MN/NV/TX look alike (Maya, Sam). Dental practice in the Hospital filter (Elena). "Last checked ... link_check" leaks an internal label on detail pages (Maya, Elena, Sam, Aisha). "Varies" for commitment/openings on nearly every row. Generic requirements text. Search for "Columbus" ranks GA, MS, NM above Columbus, OH (Marcus). |

Close calls just outside the top 10: tour auto-starts and blocks the first click (Jordan, Kevin); tour says "four things" but has 5 steps (Marcus, Kevin); nav naming (below); tracker dates not saving (below).

## 2. Bugs list (deduped, high first)

**High**
1. Save place gate or silent failure on listing pages. Verified-email gate fires for verified accounts; elsewhere no feedback and no write. (7 testers)
2. Dashboard setup checklist and "Add your location" and "Set your year" stale after onboarding; progress disagrees with Settings. (7)
3. Map blank, Mapbox style 401, opportunities-with-coordinates count query 500. (2)
4. Explore (`/opportunities`) once rendered "Something went wrong" with Try Again, then worked on reload. Intermittent. (Marcus, 1 sighting; needs logs)
5. Tracker dates (Deadline, Follow-up, Applied) not persisting after reload; no write fires; dashboard "Coming up" stays empty. Verify with a real keyboard first. (Aisha, 1)

**Medium**
6. Log hours date input overlaps the picker button and segments; typed digits can land in other fields; one wrong date saved. (7)
7. Pace card shows "behind pace" with 0 hours and cites a deadline the user never set; nudge text does not match the math. (5)
8. Year fields: graduation year list starts at the past year 2026; three overlapping year concepts; deadline appears unexplained. (7)
9. School and Major pickers return no suggestions and give no free-text hint. (4)
10. Onboarding City then State: State is free text, not filled from the city, blocks Next. City search missed Columbus. (3)
11. Goal editor: 0 and negative values silently reverted, goal below logged hours accepted. (4)
12. Hours field has no max hint (24 per session) and accepts absurd values from mistyped dates. (Elena, Jordan)
13. Search box: typing changes label to "Search: Austin" but results stay at 26,584 until Enter. (Maya, 1)
14. Result title click did not navigate; `/opportunities/north-austin-medical-center` rendered only the footer while another listing loaded after about 5 seconds. (Maya, 1; could be slowness)
15. Results missing state, so same-name cities collide. (Maya, Sam)
16. Dental practice appears under the Hospital filter. (Elena, 1)
17. Search ranking ignores the saved city. (Marcus, 1)
18. Tracker "Add from ClinicalHours": top Add button stays disabled with no hint of the missing field. (Jordan, 1)
19. Journal "From your hours log" shows only entries with notes, omits hours, has no edit link; the journal's own Hours field does not change the hours total and dates the entry today instead of the shift date. (Sam, Aisha, Marcus)
20. Edit session: Save silently fails when Activity dropdown is left open; no visible message. (Maya, 1)
21. Product tour overlay blocks the first click on Edit goal until Escape; no visible skip. (Jordan, Kevin)
22. Email gate copy warns the account will be deleted within 24 hours, even for verified accounts. (Maya, Aisha, Priya saw it)
23. Opportunities first load takes over 10 seconds ("Loading...", "Searching..."); Tracker also slow. (Priya, Maya)
24. Listing detail "Last checked ... link_check" leaks an internal label; "Helipad: Y", "Trauma: III", "Ownership: Proprietary" are raw data. (Maya, Elena, Sam, Aisha)
25. Footer "Hour tracker" opens a public marketing page for signed-in users while nav "Tracker" opens in-app applications. (Maya, Jordan, Priya, Sam)

**Low**
26. `/explore` returns 404; nav "Explore" goes to `/opportunities`; 404 page says "closest first" but list defaults to A to Z. (6)
27. Directory names: "@heart Hospice", odd casing ("10Th Medical Group"), duplicates. (5)
28. Tour step 1 says "four things" but there are 5 steps. (Marcus, Kevin)
29. Copy: "100 more reaches 100", "1 hrs/wk", "Class comparison app" footnote, duplicate "10 | 10 | TOTAL HOURS". (Maya, Jordan, Priya, Sam, Marcus)
30. Hours list shows literal "· notes" label instead of the note text. (Kevin, 1)
31. Journal: "Use" button unlabeled; "Most Meaningful (0 of 3)" and 1,325 limit unexplained. (Marcus, Aisha, Kevin)
32. Map count 26,580 vs list 26,584 with no explanation. (Priya)
33. Log hours defaults Hours to 2 and date to today, easy to save a wrong shift. (Sam)
34. Settings shows two "Choose File" controls for Resume. (Priya, verify)
35. Name mismatch: "Test Persona 1" in Settings vs "Good evening, Test". (Maya; likely test data, ignore)
36. Cost calculator: CASPer programs does not follow the school count. (Aisha)
37. Dashboard progress shows 0% for 9 of 2000 hours; should say under 1%. (Elena)
38. Tracker empty state has no guidance; "interested" status is undefined. (Aisha)
39. Premium upsell inside Log hours dialog and journal. (all 8, a design issue more than a bug)
40. Empty "Reviews and questions" and "Nearby places" headings on listing pages. (Maya)

## 3. What students want more of and less of

**More (count of 8 personas)**
- Save that works and shows it (button state or toast, appears in tracker/dashboard): 7
- Inline validation and clear error text (goal, hours, tracker draft, dialogs): 6
- Explanation of pace, deadline and years, with the date editable in place: 6
- Working date entry: 6
- Specific listing info instead of "Varies" and generic text (commitment, openings, age, background check, TB): 5
- Setup that matches the person (high school, pre-PA, gap year; goal default, wording, categories): 4
- A working map with a radius or city filter: 2 (Maya, Priya)
- Results ranked by saved city, State auto-filled from city: 2 (Marcus, Maya)
- A plain answer to "what counts as clinical experience": 2 (Maya, Elena)
- School and major pickers that suggest or accept free text: 4
- Bulk or past-hours entry (CSV, totals by site): 1 (Jordan; high stakes for applicants with history)

**Less**
- Premium upsell inside core logging, journal and dashboard: 8
- Judgmental or unexplained pace copy ("behind pace" at 0 hours): 5
- Internal jargon and raw data (link_check, Ownership, "interested", "Most Meaningful"): 5
- Overlapping nav names (Hours, Tracker, Hour tracker, Journal, Explore/Opportunities/Find places): 5
- AMCAS wording for people who are not applying to MD programs: 4 (Priya, Elena, Sam, Jordan)
- "Varies" everywhere in directory rows: 4
- Auto-starting tour that blocks clicks: 2
- Alarming "account deleted in 24 hours" copy: 3 saw it, 1 flagged it
- Empty section headings: 1

## 4. Feature ideas, ranked by value over effort

1. Goal default and wording by path (pre-med, pre-PA, pre-nursing, high school): pre-PA needs 2000, pre-med differs, and it fixes 4 personas' first impression.
2. Show "Saved" state and a Saved list on the dashboard, and link to Tracker: fixes the silent-failure feel even where saving works.
3. One setup checklist with one progress number shared by dashboard and Settings: ends the conflicting 0 of 4, 38%, 63%.
4. One-line "what counts as clinical" help in the hours logger and onboarding (shadowing, scribe, EMT, non-patient volunteering): answers the first-timer question.
5. Pace card that hides until a deadline exists, shows its source date, and lets you edit the date in place: 5 personas confused.
6. PCE vs HCE tags with separate totals for pre-PA (and clinical vs non-clinical for others): Elena's blocker, also helps AMCAS.
7. Per-listing minimum age, teen friendly flag and an age filter: Priya cannot tell if she may volunteer at all.
8. "Takes students this semester" status on each card with last checked in plain words: replaces "Varies" and link_check.
9. School free-text fallback ("Use 'Ohio State' as typed"): unblocks onboarding for 4 personas.
10. Log hours from a saved place with the organization prefilled, plus duplicate-last-shift: Jordan, Marcus and Aisha asked.
11. Per-site totals on the Hours page and an AMCAS/CASPA export preview: for applicants with history.
12. Bulk entry of past hours (total with a date range, or Hours CSV import; Tracker already has CSV): Jordan has 300 hours and a 24-hour session cap.
13. Reminder preview on dashboard and a one-click snooze on follow-ups.
14. Nearby results ranked by saved city plus a "near me" toggle.

## 5. Quick wins (under an hour each)

1. Redirect `/explore` to `/opportunities` (or rename the nav to match).
2. Hide "link_check" and show "Last checked Dec 2026" only; humanize "Helipad: Y" and "Trauma: III".
3. Strip leading "@" and clean casing at display time (do the data fix separately); dedupe the two known duplicates.
4. Show an inline message when the goal is under 1 or under logged hours (or clamp and say so).
5. Add "Max 24 hours per session" hint under the Hours field and validate on blur.
6. Remove 2026 from graduation year options (or start at the current year).
7. Change "100 more reaches 100" to "100 more to reach 100 hours"; fix "1 hrs/wk"; hide "behind pace" while hours are 0.
8. Fix the tour: "five things" or cut a step; add a visible Skip button; do not start it until the user is on the dashboard and has clicked once.
9. Make State auto-fill from the chosen city and hide the State field.
10. Rename the footer "Hour tracker" link or point signed-in users to `/hours`.
11. Reword the email-verification dialog: drop the 24-hour deletion warning, add a resend link the user clicks.
12. Give the Journal "Use" button a real label ("Insert prompt").
13. Add a sentence under "Most Meaningful (0 of 3)" explaining the 3 limit and 1,325 characters.
14. Empty state on Tracker ("Save a place from Find places, or use Add from ClinicalHours").
15. Hide empty Reviews and Nearby places headings.
16. Move the Premium line out of the Log hours dialog.
17. Show less than 1% instead of 0%.

## What this round did not test (so do not read silence as clear)

- Goal edit limits over time: whether the hours goal can be changed again right away, after hours, from a second tab, or after a reload. All testers changed it once and it persisted; none tried a second edit, an upper bound, or a cooldown. Add this to the next round.
- Whether editing the goal changes pace and deadline text the same way everywhere.
- Real keyboard, real mouse date entry (all runs were scripted).
- Real email verification and the actual flag the Save gate reads.
- Reminders and calendar downloads (viewed, never created).
- Mobile beyond Sam and Priya's dashboards.
- Tools, light theme and Settings were thin for Marcus and Kevin, who ran out of action budget. Kevin never reached Tracker, Map, Explore or Save.
