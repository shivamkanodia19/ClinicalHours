# ClinicalHours persona usability report, round 2 (Dec 2026)

Source: the same 8 personas (Maya, Jordan, Priya, Marcus, Elena, Sam, Aisha, Kevin) re-testing the live site after round 1 fixes. Round 1 report: `docs/research/2026-12-persona-usability.md`. Desktop 1366x900 plus a 390x844 mobile check for most; Sam and Priya were phone-first. All were test accounts, mostly already onboarded and seeded with hours, so the true zero-hours and brand-new-user paths were again not tested.

## Read this first

- Big wins: the hero video plays for 8 of 8 on desktop and mobile, with no horizontal scroll at 390px. Changing the hours goal (including back to back and across reloads) works for 8 of 8. Log hours and Edit session now show clear errors for over 24 hours. Totals reconcile for everyone. Nobody found a math error.
- The save gate is only half fixed. Five accounts (Marcus, Elena, Sam, Aisha, Kevin) save with no dialog. Three accounts (Maya, Jordan, Priya) still get "Verify your email first", although their tokens say email_verified is true. Same site, different accounts, so the gate is reading something other than the verified flag. This is the top issue because it is the first action a new student takes.
- Newly visible problems: the dashboard shows the empty state ("Save a few places near you...") while data loads, for 1 to 15 seconds (3 of 8). Graduation year and the "When are you applying" chips silently set the application year, which drives a "behind pace" warning (4 of 8).
- The map is still down for all 8, with a stuck "Loading sites..." label under the fallback message.
- Profile and verification findings are in section 6. Short version: students will give city, state and application year, and they will not give phone, LinkedIn, GPA or resume unless told what it does. They accept email verification only when they ask for an email reminder, or want their data on another device.

## What I dropped or discounted as likely tester error

- Jordan: text landing in the Organization field and a "no focus cue" note. His own words say it was his automation. Dropped.
- Jordan and Priya: page went to about:blank after the tour or after the profile wizard Finish. Priya's session also signed out. Sessions from one-time links last about an hour (Maya, Jordan, Kevin, Aisha all hit expiry), and Kevin and Maya completed the tour and got a Done step. Treated as harness trouble, kept as one low item to verify. Jordan's "no end-of-tour message" is contradicted by Maya, Kevin and Marcus.
- Date typing into the Month/Day/Year segments failed in automation for Maya, Jordan, Priya, Elena, Sam and Kevin, while Marcus and Aisha typed dates fine. Native date inputs are hard to script. Kept as one "verify with a real keyboard" item, not a confirmed bug. The "Show date picker button is covered by the input" note is the same thing seen from the DOM.
- Maya, Elena, Aisha, Sam: browser tool mix-ups, a sign-in link printed in output, session drops. Tool trouble. Not listed.
- Jordan: goal reverted from 300 to 150 after a second sign-in. Not reproduced by anyone. The browser profile was reset between sign-ins and onboarding ran in between, so it may be onboarding resetting the goal to the default. Kept as an unconfirmed medium item.
- Kevin: hours over 24 only shows a native tooltip. Seven other testers saw the inline message "A single session can't be more than 24 hours." Treated as a one-off. Sam: blank Organization saves silently. Priya and Elena saw "Add the organization name." Same, treated as a one-off (Sam was on a phone, so verify there).
- Priya: mobile nav labels changing between sign-ins. Single sighting, probably viewport or session. Low, verify.
- Kevin: greeting says "Test" while profile name is "Kevin". Test data. Ignored.
- Elena and Priya: "Round 1: still broken" tags on listing raw labels. Elena checked three listings and found no `link_check` or "Helipad: Y". Counted as fixed.

## 0. Round 1 fixes: verified fixed / still broken / regressions

| Round 1 item | Status | Evidence |
|---|---|---|
| Hero video and mobile home (your request) | Fixed | Plays, muted, readyState 4 on desktop and 390px for all 8. No horizontal scroll on home, dashboard, hours, journal, tracker at 390. Small leftover: footage is dimmed on mobile (Sam, Aisha, Kevin), hero about 1,175px tall on phone (Marcus), mobile hero shows the "26,584" count and desktop does not (Maya). |
| 1. Save place blocked | Partly fixed, still broken for 3 of 8 | Works from list, search results and listing page for Marcus, Elena, Sam, Aisha, Kevin. Still "Verify your email first" for Maya, Jordan, Priya on both listing and search. Sam saw a listing-page Save that did not persist 3 times, then worked after a fresh load. Save button never turns to "Saved" for Sam. |
| 2. Stale setup checklist | Partly fixed | No more stale "0 of 4" or "Add your location" (Maya, Priya, Elena, Kevin). Now reads "3 of 4" without naming the steps (Maya, Marcus, Kevin), and vanishes with no done message after saving (Elena, Kevin, Marcus). Maya cannot reach 4 of 4 because Save is blocked. |
| 3. Map blank | Still broken | 8 of 8: "The map is unavailable right now" with "Loading sites..." still on screen. Graceful message is new. Counts differ: 26,580 on map vs 26,584 elsewhere (Marcus, Aisha, Kevin). Explore "List and map" toggle and the Tools card still advertise it (Priya). |
| 4. Date entry unreliable | Unverified | Same automation limits as round 1. Marcus and Aisha typed dates fine. Verify with a real keyboard and phone. |
| 5. Pace and deadline copy | Still broken | "Behind pace" at 0 hours with "Needed by June 2027" (Jordan). Priya: current pace 1.8/wk equals needed 1.8/wk yet "behind pace". Elena: 25.2 hrs/wk behind-pace warning built on an application year she never chose. "Class benchmark" still says "87 more to reach 100" regardless of goal (Elena). Pace at 0 hours was not testable by anyone. |
| 6. Year questions | Partly fixed, one regression | Fixed: graduation and application year lists no longer include past years (Maya, Jordan, Kevin, Elena). Still broken: two taxonomies (chips "This cycle / Next year / 2+ years" vs Settings "2027..2030 / Not sure yet"). Regression or new: "Next year" sets 2028 (Jordan, Priya), "This cycle" sets 2027 (Marcus), graduation year copied into application year (Elena). |
| 7. School, city, state pickers | Partly fixed | City then State now works and fills state (Elena, Jordan). Free-text school fallback now exists ("Use X as typed"). Still broken: School never suggests anything (Sam, Aisha, Kevin, Jordan, Marcus), and the "No match" hint reads like an error on a valid school. New: Major shows the School hint (Sam). |
| 8. Pre-med / MD assumptions | Still broken | Elena: AMCAS copy on tour, Premium, journal, export; cost calculator has no CASPA; goal and benchmark follow MD. Priya: no high school path. Pre-PA is now a career option in onboarding (Elena). |
| 9. Silent validation | Mostly fixed | Fixed: goal 0 and -5 show "Goal must be at least 1 hour." (8 of 8), over-24 hours and blank organization show messages (Maya, Jordan, Priya, Elena, Marcus). Still: goal below logged hours is accepted with "5 of 3 hour goal logged (100%)" (8 of 8); "abc" clears the field and shows the stale or wrong message (7 of 8); message duplicated in the DOM (Marcus, Elena). |
| 10. Directory data polish | Partly fixed | Fixed: `link_check` and raw "Helipad" labels gone (Elena); `/explore` no longer 404s. Still: "heart Hospice" lowercase first result (8 of 8); "@heart Hospice" still appears in the tracker (Marcus) and as the Log hours Where default (Kevin); "219 Health Network" duplicate (Kevin); "Varies" everywhere. `/explore?q=` redirects and drops the query (Elena). |
| Goal edit limits over time (untested in round 1) | Verified fixed | Back-to-back edits (150 to 200 to 250 to 300), reload, restore: persisted for Maya, Jordan, Priya, Marcus, Elena, Sam, Aisha, Kevin. No cooldown seen. Second-tab edit and the Jordan 300-to-150 reset are still untested. |
| Hours list note label ("· notes") | Fixed, polish left | Notes now show (Maya, Marcus, Aisha). Marcus: note is glued to the place name with a middle dot. |
| Tour (four vs five steps, blocks click) | Not re-reported | Works end to end for Maya, Marcus, Kevin, Sam. New: step 3 says Ctrl K on a phone (Priya). |
| Email-gate copy ("deleted in 24 hours") | Not re-reported | Dialog text now just asks for the emailed link. Gate behaviour is the open issue (item 1). |
| Premium upsell inside core flows | Improved, not gone | Named by 5 of 8 now (Jordan, Marcus, Elena, Aisha, Kevin), down from 8. Now mostly the dashboard top card and the Hours page. |

New problems seen this round (could not tell whether they are regressions): dashboard empty-state flash while loading, graduation year copied into application year, Settings taking about 10 seconds to render (Sam), journal 700-character limit not enforced (Elena), ZIP search returns nothing (Priya), Explore type filter stale (Priya), a wrong "< 1 mi" nearby distance (Sam).

## 1. Top 10 issues to fix

| # | Issue | Severity | Hit by | Page and repro |
|---|---|---|---|---|
| 1 | Save place still blocked by the verify dialog on 3 of 8 accounts; listing-page Save is flaky; no "Saved" state on the button | High | Maya, Jordan, Priya (blocked); Sam (flaky, no saved state); Aisha (silent unsave) | `/opportunities/<listing>` and `/opportunities` result Save buttons: dialog "Verify your email first". Tokens say email_verified true. Marcus, Elena, Sam, Aisha, Kevin save fine, so compare the account records of the two groups (email_confirmed_at, profile flag, how each was created). Sam: click Save place 3 times on a loaded page, tracker still unchanged. |
| 2 | Dashboard shows the empty state while loading, hiding a user's hours | High | Maya (mobile, several seconds), Jordan (8 to 15 seconds, desktop and mobile), Elena (1 to 2 seconds, 3 of 3 reloads) | `/dashboard` after reload: "Save a few places near you, then log each shift here" and a Find places button, then cards pop in. Hours page shows the data immediately. Needs a skeleton until data arrives. |
| 3 | Map unavailable, with "Loading sites..." stuck under the fallback | Medium-high (known) | All 8 | `/map`: "The map is unavailable right now." Also the Explore "List and map" toggle and the Tools card still promise it. Hide those while it is down. |
| 4 | Application year, cycle chips and graduation year are tangled and silently set each other | High | Jordan, Priya, Marcus, Elena, Maya (setup year), Kevin (explanatory note) | Onboarding or dashboard "When are you applying?": "Next year" sets 2028, "This cycle" sets 2027, graduation year 2028 alone becomes application year 2028 (Elena). The pace card then shows a behind-pace warning for a deadline the student never set. Settings uses a different option list. |
| 5 | Tracker Applied, Deadline and Follow-up dates do not persist, so Coming up stays empty | High (verify first) | Aisha (reproduced with fill, blur, typing, change events); Marcus (empty cells render as 0 / 0 / 0) | `/tracker`: set Follow-up 2026-12-08, Tab, reload: blank. Status and Notes persist. Only one tester, but it kills reminders. Reproduce by hand before fixing. |
| 6 | Goal editor wording and validation | Medium | All 8 (goal below logged shown as "8 of 5 hour goal logged (100%)"); Maya, Jordan, Priya, Marcus, Sam, Elena ("abc" shows stale or wrong message) | Dashboard > Edit goal: 3 with 4 logged, or type abc, Save. Expected: neutral wording ("Goal reached") or a min equal to logged hours, "Enter a number of hours" for non-numbers, message cleared on change. |
| 7 | Pace card says "behind pace" when the user is not, or when no pace exists | Medium | Jordan (0 hours), Priya (pace equals needed), Elena, Kevin (partly legitimate), Marcus (jargon) | Dashboard hours card at 0 recent hours, or when current rate equals needed rate. Show "behind" only when the recent rate is below the needed rate, and say what date it is based on. |
| 8 | Profile asks for fields with no stated payoff, and the School picker never helps | Medium | Maya, Jordan, Priya, Elena, Sam, Aisha, Kevin (7 of 8) | `/settings` Profile and Academic: Phone, LinkedIn, GPA, Resume sit beside city and school, with "What this unlocks" listed at the bottom and not covering resume, GPA, phone, LinkedIn. School shows "No match in our list" even for "University of Illinois Chicago" or "Ohio State". See section 6. |
| 9 | Explore search quality: not closest first, ZIP fails, filters go stale, slow | Medium | Maya, Marcus, Kevin, Priya, Elena, Sam | `/opportunities` default is A to Z with "heart Hospice" and "1 Care Hospice" first while the home page promises closest first. Priya: "08540" returns 0 places; changing Type from Hospital to Clinic leaves "Searching..." for 10 to 20 seconds then shows Hospital rows under a Clinic label. Marcus: "Houston" "Searching..." for 5 to 7 seconds. Elena: `/explore?q=Houston` drops the query. Sam: Houston Methodist "Nearby places" shows a Granbury, TX hospital as "< 1 mi". |
| 10 | Path fit for PA and high school students | Medium | Elena (PA), Priya (high school) | Elena: cost calculator has only AMCAS, AACOMAS, TMDSAS; goal defaults to 150 not 2000; benchmark says "87 more to reach 100"; no PCE vs HCE tags; AMCAS wording in Premium, tour, journal. Priya: wizard has no high school or pre-college option; no minimum-age info beyond "often 16 or 18". |

Close calls outside the top 10: raw directory names and "Varies" boilerplate (8 of 8 saw "heart Hospice"); journal 700-character limit not enforced (Elena); Premium card at the top of the dashboard (5 of 8); setup checklist shows a count without naming steps (Maya, Marcus, Kevin).

## 2. Bugs list (deduped, high first)

**High**
1. Save place verify gate fires for 3 of 8 verified-token accounts; the other 5 save fine. (Maya, Jordan, Priya)
2. Listing-page Save intermittently does nothing (toast but no tracker row), and the button never changes to "Saved". (Sam; Aisha saw silent unsave)
3. Dashboard empty-state flash for 1 to 15 seconds while data loads. (Maya, Jordan, Elena)
4. Graduation year (and chips) silently set the application year; the deadline and behind-pace warning follow. "Next year" maps to 2028, "This cycle" to 2027, with no explanation. (Elena, Jordan, Priya, Marcus)
5. Tracker date fields lose their value on reload; follow-ups never reach Coming up. (Aisha; Marcus saw 0 / 0 / 0 placeholders)
6. Map unavailable; "Loading sites..." never clears; counts 26,580 vs 26,584. (8)
7. ZIP search "08540" returns 0 places. (Priya)
8. Explore type filter shows a stale list (Hospital rows labeled Clinic) after changing type; reload fixes it. (Priya)

**Medium**
9. Goal below logged hours accepted; shows "5 of 3 hour goal logged (100%)". (8)
10. Goal "abc" clears the field and shows a stale or wrong message ("Goal must be at least 1 hour"); message duplicated in the DOM. (Maya, Jordan, Priya, Marcus, Sam, Elena)
11. Pace card: "behind pace" at 0 hours (Jordan) or when current pace equals needed pace (Priya); benchmark ignores the chosen goal ("87 more to reach 100" with a 2000 goal, Elena); "Next year" deadline unexplained.
12. Journal: 813 of 700 characters saves on a non-Most-Meaningful entry. (Elena)
13. Wrong nearby distance on a listing: Granbury, TX shown as "< 1 mi" from Houston. (Sam)
14. School picker never returns suggestions, and "No match in our list" shows on a valid saved value. Major shows the School hint. (Sam, Aisha, Kevin, Jordan, Marcus)
15. Settings takes about 10 seconds to render on first open ("Loading..."). (Sam; Maya and Priya noted slow loads elsewhere)
16. Explore default is A to Z, not closest first; "Searching..." 5 to 10 seconds; `/explore?q=` redirect drops the query. (Maya, Marcus, Kevin, Elena, Priya)
17. Setup checklist shows "3 of 4" without naming steps and disappears with no done state. (Maya, Marcus, Kevin, Elena)
18. Dashboard Settings counters disagree: "3 of 4 setup steps" vs "63% filled in (5 of 8)". (Priya)
19. Application year taxonomy differs between dashboard chips, the onboarding wizard and Settings. (Priya, Marcus, Jordan)
20. Jordan's goal reverted to 150 after a second sign-in and onboarding. Unconfirmed: check whether onboarding resets the goal.
21. Raw names: "@heart Hospice" in the tracker and the Log hours Where default; "heart Hospice" lowercase in lists; "_bluestone Health Center"; duplicate "219 Health Network". (Marcus, Kevin, Priya, 8 for the lowercase name)
22. Log hours Where listbox marks Acuity selected while the combobox reads "Somewhere else..." on open. (Jordan)
23. Tools page says reflections are Premium but a free-plan journal saves them with no paywall. (Marcus, Kevin)
24. Tracker import preview drops the year ("Jan 15"), hides Notes, Follow-up and Contact columns, and says "Import 1 rows?". (Marcus)
25. Tracker table at 1366 scrolls horizontally; Hours, Notes and Actions are off screen. (Elena)
26. Date entry in Log hours and Edit session: segments ignore typed input in automation and the picker button is covered. Needs a manual check on a real keyboard and phone. (Maya, Jordan, Priya, Elena, Sam, Kevin)
27. Journal import does not read "4 hours" from the note text into the Hrs column. (Kevin)
28. Tracker status vs dashboard label mismatch: "Saved" vs "Interested". (Marcus, Elena)

**Low**
29. Hours list glues the note to the place name with a middle dot. (Marcus, Aisha, Maya)
30. Product tour step 3 says "Press Ctrl K" on a phone. (Priya)
31. Remind Me shows a hard-coded "Your timezone: CST" (should be CDT in daylight time, or a named zone) and offers email and .ics with no explanation. (Maya, Marcus, Elena, Sam, Aisha)
32. Journal "Site" combobox gives no suggestions from the hours log. (Priya)
33. Import helper names "ChatGPT or Claude" on the button and "Gemini" inside; prompt is long and developer-styled; Tracker import has no equivalent helper. (Maya, Priya, Sam, Aisha, Kevin, Marcus)
34. Home hero: two search boxes on the first screen (Sam); redundant CTAs ("Take a tour", "Or browse the map") (Marcus); mobile hero copy differs from desktop (Maya); state tiles repeat three times in the DOM (Marcus, Priya).
35. Dim hero footage and light grey body text on mobile. (Sam, Aisha, Kevin)
36. Premium card at the top of the dashboard and again as the "Next step" tip. (Jordan, Marcus, Elena, Aisha, Kevin)
37. Tracker empty state is just column headers with Export CSV disabled and no reason. (Maya)
38. Reviews and questions section has no empty-state text. (Aisha, Marcus)
39. Settings Plan and account tabpanel is empty in the DOM. (Marcus, accessibility)
40. School and city prefilled silently for a new profile (Houston, Texas, University of Houston). (Jordan)
41. Kevin: Supervisor saved in Edit session never shows in the list. Edit session date past-only blocks planned shifts (design choice).
42. `/settings` Resume, GPA and phone have no explanation of use. (Elena, Jordan)
43. Unsave is silent with no toast or undo. (Aisha)
44. Mobile bottom bar has no Hours or Tools, and the "Show map" pill sits over list rows. (Elena)
45. Possible: session expires with no "session expired" message (Jordan, Kevin; probably token lifetime in the harness). Verify the redirect text only.
46. Possible: profile wizard Finish or tour end leaves a blank page (Priya, Jordan). Probably harness. Verify once by hand.

## 3. What students want MORE of, and LESS of

**More (count of 8)**
- A clear "what you get" next to every profile field before they fill it in: 7
- Real per-listing details instead of "Varies" and boilerplate requirements (age, background check, shadowing yes or no): 6
- Plain-language pace and deadline copy, with the application year asked explicitly: 5
- Saving that always works and shows a Saved state: 4
- A school picker that suggests, or free text that does not look like an error: 4
- Reminders and follow-up dates that stick, with a Coming up list: 3
- Closest-first search using the saved city, working ZIP search: 3
- A skeleton instead of an empty state while the dashboard loads: 3
- A preview of the AMCAS or CASPA export before they enter more info: 3
- A working map: 3 asked, 8 hit it
- Path-specific setup (pre-PA: 2000 goal, PCE vs HCE, CASPA; high school: minimum age): 2
- A definition of what counts as clinical, linked from listings and the tracker: 1
- One-click log-last-shift (ED scribe repeats): 1

**Less (count of 8)**
- Raw or odd directory names ("heart Hospice", "@" prefix, underscores): 8
- Goal wording like "8 of 5 hour goal logged (100%)": 8
- Profile fields with no stated benefit (phone, LinkedIn, GPA, resume): 7
- "Varies" and generic requirements on every listing: 6
- Premium upsell at the top of the dashboard and in the Hours summary: 5
- Long, developer-style import prompts: 4
- "Behind pace" and "Needed to hit it by June 2027" jargon: 3
- The "Verify your email first" dialog on save: 3
- Dim hero footage on mobile: 3
- AMCAS-only wording for non-MD students: 2
- Silent defaults (city, school, year) the user never typed: 2
- Duplicate home page search and CTAs: 2

## 4. Feature ideas worth building, ranked by value over effort

1. Move email verification out of Save and Log (only gate email reminders, export and cross-device sync): fixes the top blocker and matches your "no verification required" direction.
2. Skeleton loading for the dashboard cards: stops 3 of 8 testers from seeing a wrong state, small change.
3. One application-year field, asked explicitly, with graduation year separate and the deadline shown with its source: ends the tangled year questions behind most pace confusion.
4. Show a Saved state on the Save button, with Unsave and an undo toast: Sam and Aisha both felt the silence.
5. Profile payoff panel shown before the fields ("City unlocks openings near you, year unlocks your pace"): 7 of 8 liked the idea.
6. Closest-first results from the saved city or from a ZIP, with the state on every card: fixes ZIP failure and the home page promise.
7. Dashboard "Your first 3 steps" for zero-hours users (city, save one place, log one shift) with named steps: replaces the unnamed "3 of 4" counter.
8. School list with free-text fallback that reads as accepted, not as an error: 4 testers.
9. Path presets at onboarding: pre-PA (2000 goal, PCE and HCE tags, CASPA in the cost calculator), high school (age filter, teen note): Elena and Priya felt like second-class users.
10. Persistent follow-up dates and a Coming up strip with Add to calendar: Aisha and Marcus want it, but fix the date persistence first.
11. A plain "what counts as clinical" explainer linked from each listing and the hours form: first-timers asked for it.
12. AMCAS and CASPA export preview with the exact fields and character limits: 3 testers.
13. Duplicate-last-shift and log-from-saved-place with the organization prefilled: Marcus, Jordan.
14. Per-listing minimum age and "takes students this semester" status in plain words: replaces "Varies".

## 5. Quick wins (under an hour each)

1. Hide the Map link, the Explore "List and map" toggle and the Tools map card while the map is down, and clear the "Loading sites..." label.
2. Show a skeleton on the dashboard until the first data call returns; render the empty state only when places and hours are both zero.
3. Goal editor: show "Enter a number of hours" for non-numbers, clear the old error on change, show the message once, and reword over-goal to "Goal reached (5 of 3)" capped at 100%.
4. Show "behind pace" only when recent hours per week is below needed hours per week and at least one recent log exists.
5. Strip the "@" and fix casing in the tracker and the Log hours Where default (same display function as the list).
6. School field: show "Using 'Ohio State'" in neutral text, not "No match in our list". Stop copying the School hint into Major.
7. Keep graduation year out of application year; only set application year from the explicit chip or Settings field. Add a one-line note under chips: "This cycle = 2027".
8. Journal: block save over 700 characters unless Most Meaningful (1,325), or show an over-limit error.
9. Tour step 3: say "tap the search icon" on touch devices.
10. Remind Me: use the browser's real timezone label (for example "Central time"), and one line saying email vs calendar file.
11. Tracker empty state: "Save a place from Explore, or use Add from ClinicalHours" with the button, and a reason when Export is disabled.
12. Fix the mobile hero: same count copy on every width, a lighter scrim so footage reads, tighter hero height.
13. Name each of the four setup steps with check marks and show a one-line "All set" when done.
14. Say "1 row" vs "2 rows" in import preview, and show the year in the preview date.
15. Add an in-app message when the session expires ("Your session expired. Sign in again.") with a return link.
16. Reproduce the Save gate with one of the failing accounts: compare the auth record and the profile row against Elena's or Kevin's, then fix the check the gate reads.

## 6. Profile data and verification: what students would enter, what they want in return, when verification is acceptable

Caveat: all of this is agent-played personas, not real students. Treat it as a hypothesis to check with 5 to 10 real students.

### What students would enter

| Field | Would enter | Condition |
|---|---|---|
| City and state | Maya, Priya, Sam, Aisha, Kevin, Jordan, Elena (7 of 8; Marcus did not comment) | Wants "openings near me". Cheapest field with the clearest payoff. Autofill the state from the city. |
| Application year | Sam, Aisha, Kevin, Jordan | It drives the pace and deadline card. Ask explicitly, do not infer it from graduation year (Elena was warned about a deadline she never set). Offer "Not sure yet" as the default. |
| Graduation year | Aisha, Sam, Kevin | Only if the class benchmark is meaningful (they asked for a classmate count, "students from my school and year"). |
| School | Kevin, Sam, Aisha, Jordan | Only if the picker works and the benefit is real (benchmark, deadlines). Free text must not look like an error. |
| Major | Kevin | Only if it unlocks something (school list). Otherwise skip. |
| GPA | Kevin (3.7) | Only for a competitiveness view. Maya, Jordan, Priya, Elena, Sam, Aisha would not enter it. |
| Phone, LinkedIn | Nobody | No stated use. Maya, Priya, Sam, Aisha, Kevin, Elena each said they would skip it unless the site says what it does. |
| Resume upload | Nobody | Not in the "What this unlocks" list, so purpose unclear (Jordan, Elena, Maya). Kevin would only upload it if it auto-filled an AMCAS writer or application form. |
| Name | Everyone (already) | Greeting uses account metadata, not profile name (Kevin). |
| "How did you hear" | Optional, never reached by most | Fine as optional. |

### What they want in return

- City and state: openings near me this week, closest first.
- Application year: a pace to my deadline in one plain line ("Log 145 more hours by June 2027, about 5.6 a week") and deadline reminders.
- School and graduation year: a class benchmark that shows how many classmates it is built from.
- Name, school, grad year and hours: an application kit or export (PDF or CSV) that fills in for them, with a preview before they commit.
- Follow-up dates: a Coming up list on the dashboard that names the place and date.
- Pre-PA and high school students want the site to adapt (2000-hour goal, CASPA, age filter) before they enter anything.
- The existing "What this unlocks" panel in Settings was praised by Maya, Jordan, Sam, Aisha, Kevin. Move it above the fields and onto the first profile prompt, and extend it to cover every field or remove the fields it does not cover.

### When verification is acceptable

- Not at sign-up, not for browsing, searching, saving a place, or logging hours. Aisha, Kevin, Sam and Maya all said this. It also matches your stated direction.
- Acceptable at the first moment email is actually needed: setting an email reminder (Aisha, Sam, Kevin), exporting or emailing something, a shareable advisor link, a Premium receipt (Kevin), or wanting data on another device (Jordan, Aisha). Show the reason in one line in the dialog, offer a one-click magic link, and let them come back and finish.
- Maya's alternative: ask after the first saved place, with "so we can send follow-up reminders". Same idea, still not blocking the save.
- Recommendation: Save should never check email verification. Today it does for 3 of 8 accounts, and the dialog is a dead end for them.

### Proposed user flow (a starting point, not a decision)

1. Anonymous: search, open listings, use the map. No account. (Already true.)
2. Create account: email only. No profile, no verify.
3. Save one place, log one shift: no questions. Maybe one line, "Add your city to see places near you".
4. First time they look at the pace card: ask application year there (one question, with "Not sure yet" as the default).
5. First time they open the class benchmark: ask school and graduation year there.
6. First time they set an email reminder or an export: verify email, one line of why, magic link.
7. Everything else (phone, LinkedIn, GPA, resume, major): hide until a feature uses it, or label the payoff clearly.

All profile information stays optional, since nobody found anything mandatory worth entering up front. The real incentive is the feature that appears the moment a field is filled, not a percentage meter. The Settings "63% filled in" counter and the dashboard "3 of 4 setup steps" are two different meters (Priya) and should be merged or removed.

## What this round did not test (so do not read silence as clear)

- A true new user: every account was already onboarded and seeded with hours. The 0-hours pace card, the first-run onboarding dialog, the "how did you hear" prompt and a real unverified account were not exercised.
- Real keyboard and real phone date entry (all scripted).
- Goal edit from a second tab, and whether onboarding resets the goal (Jordan's unconfirmed 300 to 150).
- Reminders and calendar files: opened and viewed only, never created.
- Downloads (CSV, Markdown, Word, PDF, .ics): not run.
- Premium features, Send feedback and Suggest a correction forms: not exercised.
- Dark theme beyond a toggle.
