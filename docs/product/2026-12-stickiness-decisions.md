# Stickiness: product decisions (December 2026)

Based on `2026-12-usage-analysis.md`. Samples are small and recent; revisit in four weeks.

## What the data says about who we have

Two different students use the product, at different moments:

- **Seekers** arrive from search looking for a place that will take them. This is almost everyone today. They visit once (89.5% are seen on one day), 8% save a place, and they have no reason to come back unless something changes at a place they care about.
- **Doers** already volunteer somewhere. They have a weekly reason to open the app (log the shift, write it down) for one to three years. Today that is about 12 students.

A seeker becomes a doer when a place accepts them. We lose nearly everyone before that point.

## Decision 1: the directory is the front door, and it has to be trustworthy first

People come to find opportunities, so the first job is that the place they look at has a real, current answer. Today 83% of saved places and 95% of the directory have no usable status.

- Crawl what students search, view and save before anything else.
- When a status is unknown, give the student something to do: "Check this place for me" queues a priority check and tells them the result.
- Ask students who visited or applied: "Are they taking volunteers?" One tap. Student reports are the cheapest fresh data we can get and no competitor has them.
  - The survey is exactly two questions, asked one at a time, never blocking, and anonymous (only the student and the ClinicalHours team see who answered; question 1 shows on the listing only as an anonymous count of yes and no answers from the last 120 days, and a yes or no queues a crawler re-check for that place):
    1. "Are they taking volunteers right now?" Yes / No / Not sure.
    2. "How did you apply?" Online form / Email / Phone / In person / Through my school / Other.
  - Where they appear: question 1 on the listing page; question 2 first as a follow-up on a saved place marked Applied, Accepted or Rejected, and also after logging hours at a place. Students see their own answers and can change them, under the line "Answers appear only as an anonymous count, never with your name. Only the ClinicalHours team can see who answered. A yes or no also asks us to re-check their page."
  - The team reads them in the admin Tools tab ("Student reports": filter by place or question, "Disagrees with crawler", CSV) and per student under "Survey answers" on the student workspace.
- Never show a positive status we cannot stand behind. Unknown is better than wrong.
- Search must not dead-end: ZIP, city, misspellings, and a clear "nearest match is 40 miles away".

## Decision 2: the return loop is "we tell you when something changes", not "come back and check"

Seekers will not open the app on their own. The product has to reach them.

- "Tell me when this opens" on every listing (shipped in-app; email when sending is on).
- Let a visitor ask for that with just an email address, no account. The moment of intent is on the listing page, mostly on a phone, and sign-up is a wall there (mobile sessions: 79% leave after one page, zero sign-ups).
- A weekly "new near you" note for students with a city.
- This is why email is the single most valuable thing still switched off.

## Decision 3: the journal is the long-term product, but it is not the hook

The journal competes with Google Docs, which students already have open. We only win where a document cannot:

- **Logging takes no effort.** Set a recurring shift once ("Tuesdays 4 to 8 at Mercy"). Each week it appears as a draft; one tap confirms it, with an optional line about what happened. A document cannot do that.
- **It is ready at application time.** Hours by place, dates, contacts and written entries export in the shape AMCAS, CASPA and the others ask for. This is the payoff a student will switch for.
- **Bringing history in is one paste.** Import shipped; it stays at the top for anyone with no hours.

So: imports and recurring shifts get people in, the application export keeps them. We do not lead with "write a journal".

## Decision 4: stop spending attention on things with no usage

- Partner clinics and in-product applications: there is no partner anymore. Remove the admin "applications" surfaces and partner promotion from plans; keep the code dormant.
- Reviews and Q&A: zero reviews. Hide the empty sections until a listing has content; keep the ability to post.
- Premium: nobody has started a checkout since March. Keep one quiet line; do not design around it.

## What we measure

One number: **students who come back in their second week**. Supporting numbers: sign-up to first save, saves with a known status, alerts delivered and opened, students with a recurring shift, shifts confirmed per week.

## Build order

1. Listing page on phones: status, how to apply, and "tell me when this opens" (email only, no account) on the first screen.
2. "Check this place for me" and one-tap student status reports.
3. Recurring shifts with one-tap weekly confirm.
4. Crawl priority from searches, views, saves and check requests.
5. Email on (waiting on the Resend key), then alerts and the weekly note.
6. Application-ready export by path.
