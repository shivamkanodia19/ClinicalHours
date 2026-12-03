# Brief: retention loop (ideas not yet built)

Summary:
1. Most students are seen on one day only. About 12 are weekly doers.
2. The measure that matters is students who come back in their second week.
3. This brief lists ideas that were discussed and not built, in rough order of value over effort.
4. Several need email (see `email-go-live.md`).
5. All usability evidence so far comes from AI personas. Real students are the missing input.

## Goal

Give a seeker a reason to return, and give a doer a reason to stay through application season.

## Why now

The product is mostly built. What is missing is a reason to return. Usage analysis (`docs/product/2026-12-usage-analysis.md`): 824 of 921 signed-in students were active on one calendar day ever; the 73 sign-ups of 2026-11-25 to 11-28 had 0 returns by 12-02; 88 of 1,066 ever saved a place; 12 ever logged hours.

## What we know

- Strategy: `docs/product/2026-12-stickiness-decisions.md` (seekers versus doers; return loop is "we tell you", journal is long-term).
- Shipped: in-app saved-place alerts, recurring weekly shifts with one-tap confirm, CSV import and export, application summary by system, feedback box.
- Not seen with real data: the "Changes at your saved places" card (`src/components/dashboard/SavedChangesCard.tsx`).
- Earlier data: the only strong return driver was an in-product application to a partner clinic (56% returned), and there is no partner now. Sample was 25 students.
- Round 7 testers all asked for a real weekly email and for ranked openings near them (`docs/research/2026-12-persona-usability-round7.md`, section 5).

## Ideas (value over effort)

1. **Weekly progress nudge** (email): "You logged X hours; Y to your goal." Needs email, `email_preferences`, hours data. Opt-in.
2. **"New openings near you"** (email): uses `saved_status_events` or `get_opportunities_by_distance` and a city on the profile. Fires rarely until coverage improves.
3. **"Log last week" prompt**: on Monday, if a recurring shift has no confirmation, show one card on the dashboard. Cheap, no email.
4. **Hours per week bar against the goal** on the dashboard: a weekly reason to open.
5. **Recurring-shift adoption**: how many students who log hours set a weekly shift? Measure, then add a prompt after the second logged shift at the same place.
6. **Application-ready export polish per system**: AMCAS category names in the summary were never verified against AAMC. Check AMCAS, AACOMAS, CASPA, NursingCAS and fix names and character limits. Hide AMCAS wording before a path is chosen (also in `fix/r7`).
7. **School pages** ("where students at X volunteer"): useful for search and sharing. Privacy: only show a place when at least 5 students from that school logged hours there; show counts, never names. Needs the school field, which only 18% fill.
8. **Real-student interviews**: 5 to 10 short calls with students who signed up in the last 60 days. Ask what they did after the first visit. This is the highest-value item on the list and costs no code.
9. **Measure week-2 return** on the Growth page as a first-class card (it may exist as a cohort view; confirm in `src/pages/analytics/GrowthPage.tsx` and `RetentionPage.tsx`).

## First steps

1. Interview scheduling (owner): invite a few recent sign-ups by email once email works, or by in-app feedback box.
2. Check which of ideas 3, 4 and 9 are small enough to ship in one PR each.
3. Seed one changed saved place on a test account so the Changes card is finally seen.
4. Verify the AMCAS category names with the AAMC's own published guide before changing code.

## Files and tables to read

`src/pages/Dashboard.tsx`, `src/components/dashboard/`, `src/lib/shiftSchedules.ts`, `src/lib/applicationSummary.ts`, `src/lib/savedAlerts.ts`, `saved_status_events`, `shift_schedules`, `experience_entries`, `profiles`, `get_retention_cohorts`.

## Definition of done (per idea)

A shipped change, a test, a check on the live site with a test account, and a before and after number on the Growth page after two weeks. Update `docs/HANDOFF.md`.

## Constraints

No hype copy. Email only to people who opted in or the one-time service notice. Do not show other students' data below the privacy threshold. Test accounts only; no real student data in screenshots.

## What NOT to do

Do not lead with "write a journal". Do not build gamification or streak pressure. Do not design around Premium. Do not run more open-ended persona rounds: round 7 recommends stopping after one narrow recheck.
