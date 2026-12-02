# User flows: when we ask for verification and profile info

December 2026. Draft for discussion, not final.

## Where things stand

Numbers from production on 2026-12-01 (1,086 student accounts):

| Field | Accounts that filled it | Share |
|---|---|---|
| Resume uploaded | 233 | 21% |
| Graduation year | 199 | 18% |
| School | 193 | 18% |
| City | 168 | 15% |
| Saved at least one place | 473 saves total | n/a |
| Reviews written | 0 | 0% |

About 70% of accounts sign in with Google. Until this week, all of them were treated as unverified, which blocked saving, reviews and Q&A (fixed in PR 46).

Takeaway: most students skip profile fields because nothing visibly changes when they fill them in. The few fields people do fill (resume) are the ones tied to something concrete.

## Principle

**Ask for a piece of information only at the moment it changes what the student sees.** Never ask up front "to complete your profile". Everything stays optional unless an action truly needs it.

## Verification

| Action | Needs verified email? | Why |
|---|---|---|
| Search, map, listing pages | No (no account needed) | Public directory |
| Save a place, tracker, hours, journal, imports, exports, reminders on their calendar | **No** (changed in this PR) | Private to the student; nothing to abuse |
| Email reminders | Yes, at the moment they turn one on | We are about to email them, so the address must be real. Ask inline ("We'll send it to x@y. Confirm it's you."), not as a blocker elsewhere |
| Write a review or answer a Q&A | Yes, at the moment they post | Public content; stops throwaway spam accounts |
| Buy Premium | Yes, at checkout | Receipts and account recovery |
| Apply to a hospital position through us (if we bring this back) | Yes | The hospital will contact them |

Google sign-ins count as verified automatically.

Clean-up still owed:
- The sign-up toast and the check-email page still say "verify within 24 hours or we delete the account". Nothing deletes accounts, so that copy is false and scary; drop it.
- The `cleanup-unverified-users` edge function would delete every unverified account if anyone scheduled it. Delete the function or make it skip anyone who has signed in.

## Profile fields: what each one buys the student

| Field | Ask when | What the student gets back right away |
|---|---|---|
| City | First search, or "near me" on the dashboard | Results sorted by distance, a "Hospitals near you accepting volunteers" card, nearby status changes |
| Path (pre-med, pre-PA, pre-dental, pre-nursing, high school) | Onboarding, one tap | A goal default that fits (pre-PA 2,000, pre-med about 150), the right wording (CASPA vs AMCAS), and age-appropriate listings for high schoolers |
| Hours goal and application year | Onboarding, or the first time they open the hours card | Pace line ("about 3 hrs/wk gets you there by June 2028") |
| School | When they open the class benchmark, or a "see what students at your school do" card | Comparison with other students at the same school (only once there are enough of them), and opportunities popular with classmates |
| Graduation year | Together with school | Cohort benchmark |
| Major | Probably never; low value | Nothing today. Consider removing it |
| Resume | When they use the application kit, or apply through us | Prefilled AMCAS descriptions; a ready-to-send packet |
| How they heard about us | End of onboarding (live since PR 43), optional | Nothing; it is for us. Keep it to one optional box |

## Proposed flow for a new student

1. **Sign up** with Google or email. No other questions.
2. **Onboarding (about 30 seconds, every step skippable):**
   1. Path
   2. Hours goal, prefilled from the path
   3. City
   4. "How did you hear about us?" (optional)
3. **Dashboard** shows one next step at a time, chosen from what they have not done: save your first place, log your first hours, write your first journal entry.
4. **Later, when they need it:** school and graduation year when they open the benchmark; email verification when they post publicly or turn on email reminders; resume when they use the application kit.

## Ideas to make sharing info worth it

- **"Near you" digest:** a weekly or in-app list of places near their city that switched to accepting volunteers. This is the strongest reason to give a city, and the crawler already detects these status changes.
- **School pages:** "Where students at Cornell volunteer", built from saved places and logged hours (aggregated, shown only above a minimum count). It rewards entering a school and also works as an SEO page.
- **Goal by path:** fixes the pre-PA complaint from round 1 and gives the path question an obvious payoff.
- **Export readiness:** "Your AMCAS export is 80% ready: add a contact for 2 experiences." Ask for details at the point they improve the export.

## Open questions for the owner

1. Do we want school-level pages (privacy: only aggregate counts, a minimum threshold, and an opt-out)?
2. Do email reminders stay, and is it fine to verify at the moment someone turns one on?
3. Remove the Major field?
4. Delete the `cleanup-unverified-users` function?
