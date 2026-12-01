# Golden set: facility volunteer and student-program pages

250 real pages, each labelled by reading the saved page text. This is the test fixture for the rule classifier (spec 2.2).

## Files

| Path | Committed | What it is |
|---|---|---|
| `labels.jsonl` | yes | One JSON object per page (schema below). |
| `README.md` | yes | This file. |
| `pages/<opportunity_id>.html.gz` | no (gitignored) | Raw HTML as fetched, gzip. Student-program pages for the same facility are `<opportunity_id>~student.html.gz`. Third-party HTML is never committed. |

`crawler/scripts/build-golden.ts` builds the set. Inputs live in `.data-src/golden/` (gitignored): the candidate sample from `public.opportunities`, the fetch log and the working label draft.

```
CH_BOT_CONTACT=<bot contact email> npx tsx crawler/scripts/build-golden.ts fetch [target]
npx tsx crawler/scripts/build-golden.ts student [target]   # second pass: student/teen/summer/shadow page of the same site
npx tsx crawler/scripts/build-golden.ts todo [n]           # print unlabeled pages
npx tsx crawler/scripts/build-golden.ts ctx <idprefix> <regex> [width]
npx tsx crawler/scripts/build-golden.ts build              # validate and write labels.jsonl
```

`build` fails if an evidence quote is not found verbatim in the saved page (whitespace and quote style normalised), if `accepting`, `opening_soon` or `closed` has no evidence, if `opening_soon` has no `opens_on`, or if a date is not `YYYY-MM-DD`.

## Label schema

```
id                8-char key (suffix "s" = student-page sibling of the same facility)
opportunity_id    public.opportunities.id
url, fetched_at   final URL and UTC fetch time. fetched_at is the reference date for every relative judgement below.
program_kind      general | student | teen | summer | shadowing | portal | other
status            accepting | opening_soon | rolling | closed | unknown
opens_on, closes_on, min_age, apply_url, platform
evidence          <= 200 chars, verbatim quote from the page
label_notes       why, including the hard-case type
needs_owner_check true for the 50 pages to spot-check
blocked           true if the saved body is a bot-block page
state_code, stratum
```

## Labelling rules used

- `accepting`: the page says applications are open or being accepted now. A bare "Apply Now" is not enough. A window that opens on or before `fetched_at` counts.
- `opening_soon`: a stated future opening date. Month-only dates ("February 2027") use day 1 and say so in `label_notes`. Year-less dates ("opens February 15") resolve to the next occurrence after `fetched_at`.
- `closed`: the page says not accepting, on hold, filled, or the stated window has passed. A promise to reopen with no date stays `closed`.
- `rolling`: a form or platform application with no window (Volgistics, VSys, Better Impact, Samaritan, Workday, iCIMS, Microsoft or Google Forms, a PDF application) or "year-round" wording.
- `unknown`: nothing parseable, mixed or ambiguous signals, off-target page, or bot-blocked.
- `min_age`: set only when one age applies. Several ages (16 for teens, 18 for adults) leave it null and are explained in the notes.
- Dates attached to scholarships or advisory councils are not program windows.

## Distribution (this build)

- 250 pages, 44 states plus DC, 250 distinct URLs, 19 of them bot-block pages.
- Status: rolling 120, unknown 89, closed 19, opening_soon 14, accepting 8.
- Kind: general 144, other 37, student 19, teen 17, summer 14, shadowing 13, portal 6.
- Strata: large systems 68, community hospitals 50, academic 44, specialty and children's 36, community or neighbourhood health centers 31, clinics 19, hospices 2.
- Hard cases on purpose: closed programs, future windows, teen and summer cohorts, stale season text, windows already passed, scholarship dates next to a volunteer form, "will accept again, no timeline", paused until a date, waitlist-like wording, portal-only pages, bot-blocked pages.

## Known gaps

- EMS and free clinics: none. The sampled facilities either had no volunteer page or blocked the bot.
- Hospices: 2.
- These labels are one agent pass. The 50 pages with `needs_owner_check` are the ones to review. Precision should be reported on that subset first (Decisions table, item 4).
