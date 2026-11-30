# ClinicalHours — features that would make it more valuable for students

Grounded in the live data (Nov 2026): ~1,000 visitors/month, 1,071 accounts, 9,516 listings.
Engagement drops steeply after signup: only 94 students have saved anything, 13 have logged
hours, there are 0 reviews, and guest→signup conversion was never measured. So the
highest-value work is turning a one-time search into a habit, and filling the
"is this place actually good / still accepting?" gap.

## Tier 1 — biggest impact, buildable on what exists

1. **Verified "accepting volunteers" status + freshness date per listing.**
   Students' #1 pain is emailing 30 places that stopped taking volunteers. Show "Last verified
   <date>", let students report "closed / waitlist / accepting", and auto-age stale listings.
   This also makes listings more citable for SEO/AEO.
2. **Reviews that actually get written.** 0 reviews today. Prompt for a 30-second structured
   review (hours/week, patient contact level 1–5, how hard to get in, would recommend) when a
   student marks a saved opportunity "accepted" or after they log 10+ hours there.
   Unlocks AggregateRating rich results on 9.5k pages.
3. **Outreach tracker with email templates.** Saved → contacted → follow-up due → interview →
   accepted, with one-click templated emails (we already have the shadowing template in the
   guides) and follow-up reminders. Converts the save list into a workflow students return to.
4. **Hour tracker → AMCAS / AACOMAS / CASPA-ready export + supervisor verification.**
   Send a signed verification link to the supervisor; export entries in each application's
   experience format. Strong reason to log hours here instead of a spreadsheet.
5. **Weekly digest email.** New listings near you, follow-ups due, hours this week vs goal.
   The cheapest retention lever available; uses data already collected.

## Tier 2 — differentiation

6. **"Clinical readiness" score / gap analysis.** Compare a student's logged hours by
   category (clinical, shadowing, non-clinical service, research) against targets for their
   path (MD, DO, PA, nursing) and application year; suggest specific listings to close gaps.
7. **Paid clinical jobs board** (scribe, EMT, CNA, MA, patient care tech) — the guides show this
   is a top query; partner feeds (ScribeAmerica, PhysAssist, hospital career pages) are easy wins.
8. **Shadowing directory.** Physicians/practices that accept shadowers, with request form —
   distinct from hospital volunteering and heavily searched.
9. **School-specific requirements.** "How many hours does <school> expect?" pages built from
   MSAR-style public data; link each to nearby opportunities. Huge long-tail SEO.
10. **Peer cohorts by school.** "Pre-meds at UT Austin volunteer at…" — anonymized aggregates of
    where students from the same university got accepted.

## Tier 3 — growth & platform

11. **Advisor / pre-health office dashboard.** Advisors see their students' hours (with consent)
    and share curated lists. Each office that adopts it is a referring domain (top AEO factor)
    and a distribution channel.
12. **Mobile app (Capacitor is already set up)** with quick hour logging, location-based
    reminders ("you're at St. Luke's — log your shift?").
13. **Referral loop.** Invite a friend → both unlock a premium tool for a month.
14. **Open data page + API** (counts by state/type, refreshed nightly) — citable by journalists,
    advisors and AI assistants.

## Analytics features (now possible with tracking v2)

- Zero-result search report → tells you which cities/types to add listings for.
- AI-assistant referral trend (ChatGPT, Perplexity, Copilot, Gemini, Claude) to measure AEO.
- Activation metric: % of new students who save or log hours within 7 days — make this the
  north-star number on the admin overview.
