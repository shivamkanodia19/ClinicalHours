# SEO strategy, December 2026

For the owner and the SEO person. Written 2026-12-02. Everything here is measured from our own data or checked on the live site; where I could not measure something I say so (section 7).

## The short version

1. The site has about 1,476 URLs in the sitemap: 30 pages, 1,226 location hubs and 220 listings. The other 26,364 listings are `noindex`. That rule is correct and should stay. There is no thin-page problem to fix at the 26k scale, because those pages are already kept out of the index.
2. The limit on growth is data, not markup. Only 220 of 26,584 listings (0.8%) have a confirmed application status. Every other listing page is a federal-dataset record with a website link. Google has little reason to rank those, and a student has little reason to stay.
3. The best-performing organic landing page type today is the city hub (19% single-page visits, against 88% for listings). Hubs are the page type that answers "volunteering in [city]", so they are bet 1.
4. Real-user speed is mostly fine, so Core Web Vitals are not the main bet. One page (the search page on desktop) and one metric (mobile INP on listings) need a look.
5. Search is a small channel today: about 119 organic sessions in the 3 days with clean data, roughly 75 to 120 a week since September. Growth has to come from becoming the best answer for a few hundred "[thing] in [city]" queries, not from adding pages.

## What the evidence says

### Organic traffic (tracking_events, 2026-11-30 to 2026-12-02, bots, internal and duplicate events removed)

Only three days of data exist for feature events, and page views have a gap from 2026-10-30 to 2026-11-23. Treat this as a first look.

| Landing page type (organic search only) | Sessions | Single-page visits |
|---|---|---|
| Home | 50 | 12% |
| Listing | 25 | 88% |
| City hub | 16 | 19% |
| Guide | 10 | 100% |
| Search page (`/opportunities`) | 9 | 100% |
| State hub | 3 | 33% |
| Other | 6 | 50% |

- Organic sessions with a page view: 119. Referrers: google.com 64, bing.com 34, search.yahoo.com 14, ecosia.org 4, duckduckgo.com 3. AI assistants sent 1 session (gemini.google.com). Direct was 275 sessions.
- Bing plus Yahoo plus Ecosia plus DuckDuckGo is 55 of 119, or 46% of organic. Bing is nearly half of Google's volume. That matters because ChatGPT search and Copilot use the Bing index.
- Home is 42% of organic landings. Most of that is probably people searching the brand name; I cannot separate it.
- Listing landings are 88% single-page by definition: the page's job is to send the student to the hospital's site. There were 114 outbound apply clicks from 65 sessions in the same window, so single-page does not mean failed.
- Top organic landing paths after home: `/opportunities` (9), `/auth` (5), `/guides/what-counts-as-clinical-experience` (4), `/guides/clinical-gap-year` (3), `/clinical-volunteering/missouri/st-louis` (3), then one or two each for listings and other cities.
- Two listing pages that earned organic landings are `coral-gables-acupuncture` and `back-pain-treatment-orlando`. Neither is a place a pre-med can use. See "Data quality" below.
- Mobile: 29% of organic sessions are mobile (35 of 119), against 41% of non-organic. Single-page rate on mobile organic is 43%, on desktop organic 45%. I could not reproduce the 79% mobile bounce figure; it probably uses another definition.
- Sign-ups: `signup_landing_path` is filled for only 18 of the 353 profiles created since 2026-09-01 (16 home, 1 city hub, 1 verify-email). Sign-ups cannot be attributed to a landing type yet. Fixing that capture is a prerequisite for judging any SEO bet by sign-ups.
- Weekly organic sessions: 157 at the June peak, about 30 in July's low week, mostly 75 to 120 since late September (one week in late October reads 32 because of the tracking gap).

### What Google can see on the live site (raw HTML, no JavaScript)

Checked: home, 4 listings, 3 state hubs, 3 city hubs, 2 guides, `/volunteer-openings`, `/data`.

- Titles, descriptions, canonicals, one H1 and JSON-LD are present and valid on every prerendered page. JSON-LD parses on all of them (Organization, WebSite, Hospital, BreadcrumbList, ItemList, CollectionPage, FAQPage, Article, Dataset). No ratings are shown without real reviews.
- No images on these pages, so no alt-text problems.
- Duplication before this change: a confirmed listing had 210 to 231 words; an unknown-status listing had 79 to 101 words, and most of those were the nav, a type, a location and links. Three-word-shingle similarity between two unknown listings was 0.13 to 0.17, so they were distinct but thin. Two small-city hubs (Danbury, Mechanicsburg) shared 38% of their word triples and about 55% of the smaller page was shared text.
- About 11,800 listings have no prerendered HTML: 1,770 are skipped by the build policy and about 10,000 are dropped by the 150 MB output budget. They are all `noindex` candidates, so there is no index impact, but a crawler that does not run JavaScript gets the empty app shell for them, with no canonical or robots tag (see SEO-person items).
- The app shell still carried "9,500+" in its meta description and og:description (the directory has 26,584 listings). Fixed in this change.
- Several listings show "Hours: 4-8 hours/week" (3,839 of 26,584; the rest say "Varies"). I could not find where that value came from. If it is a default and not something a site published, it should not be shown as a fact.

### Speed (real users first, lab second)

Real users, p75, from `web_vitals` events (small samples, 2026-11-30 on):

| Page, device | LCP | CLS | INP |
|---|---|---|---|
| Home, mobile (n=29) | 1.36 s | | |
| Home, desktop (n=37) | 2.04 s | 0.002 | |
| Listing, mobile (n=13) | 1.74 s | | 244 ms (n=15) |
| Listing, desktop (n=18) | 2.69 s | 0.053 | 104 ms |
| Search page, desktop (n=13) | 4.54 s | 0.005 | |

Google's "good" thresholds are LCP 2.5 s, CLS 0.1, INP 200 ms. Almost everything passes. The exceptions: desktop search page LCP, and mobile listing INP (244 ms on 15 samples).

Lighthouse on the live site (default mobile profile, throttled; a lab number, not what users see): listing performance 0.76 (LCP 4.3 s, CLS 0.139 from the footer jumping as late sections load), home 0.64 (LCP 1.0 s, but total blocking time 7.4 s, which looks like a lab artifact and should be re-run), Birmingham city hub 0.70 (LCP 3.5 s). The listing CLS is real: one real-user CLS sample in the data was also 0.139.

### What ranks for the money queries

Checked with web search on: hospital volunteer opportunities near me, clinical volunteering for pre med in Houston, how to get clinical hours pre med, pre-PA patient care hours ideas, hospital volunteering high school students Chicago. The search tool does not return SERP features; see "What I could not measure" at the end.

- The hospitals' own volunteer pages (UVA Health, Penn Medicine, UCLA Health, Houston Methodist, UChicago Medicine, Lurie, Children's National, Cincinnati Children's) fill most results for "near me" and city queries. We cannot outrank a hospital for its own program, and should not try. We can win the query where the student does not know which hospital to pick.
- For "[city] pre-med" queries, university pre-health advising pages lead (University of Houston, UT Austin, Loyola Chicago, Northwestern, Johns Hopkins). They are lists of hospitals with no status information.
- For "how to get clinical hours" and "pre-PA hours", the results are advisor pages (Duke, AAPA, Wayne State, South Carolina) plus content brands (Blueprint, MedSchoolCoach, Shemmassian, PremedCatalyst). These are mostly lists of job types. Our guides already cover the same ground.
- What those pages do not have: a current open or closed status per hospital, with a check date, for the student's own city. That is the gap ClinicalHours can fill, and it is why bets 1 to 3 center on status.

## The bets, ranked by expected impact

### 1. Make state and city hubs the main landing pages, and make each one say something only we can say

Why: Hubs match "[thing] in [city]". City hubs have the best engagement of any organic landing type (19% single-page). The 1,226 hub pages are 83% of the indexed URLs. They were also the weakest in unique text: the intro was a count and a list.

What changed in this PR:
- The intro of every state and city hub now states what the data holds: counts by type, how many list a website, and an honest sentence on how many have a confirmed status ("has not confirmed the application status of any of them yet" where none do).
- Titles carry the real count ("Clinical Volunteering in Birmingham, AL: 36 Places"). Meta descriptions add the number with a confirmed open application, only when it is above zero.
- The answer-first "Volunteer application status in [place]" block (table, check dates, FAQ) existed only in the prerendered HTML. The React page did not show it. It now renders for users too, from the same data, so crawlers and students read the same words. 86 city hubs and 40 state hubs have it today.
- Confirmed listings now sort first on hub pages, so they sit inside the capped lists.
- Two unsupported claims were removed from the hub FAQs ("open to students 18 and older", "plan on 4 to 12 weeks"). Both read as facts and neither had a source.

How we will know: GSC clicks and impressions for `/clinical-volunteering/*` (Performance, filter by page). On our side: organic sessions by landing type from `tracking_events` (query in "How to measure", below). Target for 8 weeks: city-hub organic sessions above 16 in 3 days' equivalent, and the number of distinct hubs receiving an organic landing rising.

Not done: cities below 5 listings (6,130 of 7,301 cities) stay without a page. A page for a city with 1 to 4 places would be thin by construction. The right fix for them is the state page, which now lists confirmed places first.

### 2. Status coverage is the real moat. Spend crawler effort on the places students actually search

Why: 220 of 26,584 listings have a status. Rolling 170, opening soon 11, accepting 6 at last count (the live openings page). Every status adds a unique, current, checkable page, a row in a hub's answer block and a reason for the listing to be indexable. Nothing on-page can substitute for that.

What we change: a product and crawler decision, outside this PR. The cheapest high-value step is to prioritize hospitals (7,608) and children's hospitals and the 52 largest metro areas, with a website on file (15,791 listings have one). Re-check weekly, since a "checked date" that is old is worse than none.

What I changed on-page: listing pages now carry more of their own text, so the indexable set can be wider without being thin.
- Unknown-status listing pages grew from about 80 to 100 words to about 250 words: an "About" paragraph from fields we hold (type, address, whether a website and phone exist), a plain "not confirmed" sentence, a "How volunteering usually works at a [type]" block that differs for hospitals, clinics, hospices and EMT programs (hedged language, no numbers, one federal fact on hospices that is sourced: 42 CFR 418.78), and "Accepting volunteers in [city]" or "Also accepting volunteers in [state]" with up to three confirmed-open places and their check dates.
- The block is built from the same functions for the React page and the prerender (`src/lib/seo/listingCopy.ts`), and a small build-time file (`/seo-data/open-places.json`, 220 rows) feeds the client.
- A duplicate-content guard test fails the build if two unknown-status listings of different types or cities read too alike.

How we will know: the number of indexed listings in GSC (Pages report) and their clicks. Do not widen the `noindex` rule until a listing page earns it; see SEO-person items.

### 3. "Open now" as the freshness page type

Why: freshness is the one thing the hospitals' own pages and the advisor lists do not offer in one place. `/volunteer-openings` already lists everything with a status (6 accepting, 11 opening soon). Six is a thin answer for "hospitals accepting volunteers now", so the page is weak until coverage grows.

What we change: the hub answer blocks above are the by-state and by-city version of this page, with check dates shown. No new page types: a new "openings in [state]" URL for a state with 1 to 3 confirmed programs would be thin. Revisit when a state has about 10 confirmed programs; Texas has 17 today (10 rolling, 3 opening soon, 4 closed).

How we will know: clicks on `/volunteer-openings` and on hubs that have an answer block, compared with hubs that do not.

### 4. Guides for the questions students actually ask

Why: guides were 10 of 119 organic sessions, all single-page, so they bring visitors but not yet students into the directory. Two things to fix: more of the right questions, and a path from each guide into the directory.

Written in this PR (facts taken from each hospital's own page, December 2026, with links to them):
- `/guides/hospital-volunteer-requirements`: age, screening, orientation and time commitment, with UChicago Medicine and Houston Methodist as published examples.
- `/guides/summer-hospital-volunteer-programs`: application windows, ages and hours from Children's National, Lurie Children's and UChicago Medicine.
- Both link to the state pages and the tracker, and the existing high school and how-to guides link back.

Ten guides still missing, ranked by my judgment of search demand and fit (demand is not measured; check GSC queries after 4 weeks before writing more):
1. Medical scribe: how to become one, training, and whether it counts (high demand, needs sourced pay and training facts).
2. Pre-dental: shadowing and clinical hours for dental school (a separate audience with little coverage here).
3. CNA vs EMT vs phlebotomy for pre-PA hours: which certification is fastest (partly covered by the scribe/EMT/CNA guide; split by PA).
4. Letters of recommendation from a volunteer supervisor or shadowing physician.
5. Hospital volunteer interview: what they ask and how to answer.
6. How to describe clinical volunteering on AMCAS and CASPA (AMCAS is covered; add CASPA).
7. Pre-nursing: CNA before nursing school, by program type (partly covered).
8. Physical therapy aide and pre-PT observation hours.
9. Volunteering with no car or in a small town: free and community clinics, telehealth and virtual roles that count.
10. Clinical volunteering for community college and transfer students.

### 5. Internal linking and breadcrumbs

Current state: home links to 37 pages. State hubs list 60 places and up to 24 cities; city hubs list up to 100 places. 16,083 of 26,584 listings (60%) sit in a city that has a hub (5 or more listings); the other 10,501 are one click from a state page only when they are in its first 60. Every listing page links up to its state and city hub, and to up to four neighbors.

What I changed: confirmed listings now sort first on every hub list, so all 220 indexable listings are within two clicks of home (home to state to listing, or home to state to city to listing). Listing pages also link to up to three confirmed-open places.

Not done: a "same hospital system" block needs a system field we do not have. Adding a parent-organization column to the data would help (one system, many sites).

### 6. Structured data

Already in place and valid: Organization, WebSite, Hospital or MedicalClinic with address, geo and sameAs, BreadcrumbList, ItemList on hubs, CollectionPage, FAQPage where answers exist, Article on guides, Dataset on `/data`. No ratings without reviews.

Notes: no change in this PR. FAQPage rich results are restricted by Google to well-known government and health sites, so the FAQ markup helps AI answers and on-page structure more than it earns a rich result. Do not add `VolunteerAction` or `Event` markup: those types describe an action or a dated event, not an ongoing application window, so they do not fit what a listing is.

### 7. Titles and meta

Done: count in hub titles, open count in hub descriptions when above zero. Compare click-through rate before and after in GSC for `/clinical-volunteering/*` over 4 weeks (changes go live at the next deploy).

Not done: the SPA still uses the listing title pattern "[name], Clinical Volunteering & Shadowing in [city]". It is fine.

### 8. Core Web Vitals

Not a bet. Fix the two items under "Speed": listing CLS from late-loading sections above the footer (reserve their height), and desktop search-page LCP (4.5 s on 13 samples). Re-run Lighthouse on the home page, where the 7.4 s blocking time needs a second reading.

### 9. AI search

A layer on top. Bing is 46% of our organic search sessions, so being correct in the Bing index already covers ChatGPT search and Copilot. The connector at `/connect` and `llms.txt` are in place (both guides were added to `llms.txt`). The hub answer blocks are now identical in the React page and the prerender, which is what answer engines parse.

### 10. Off-site (owner actions, not done)

- Email pre-health advising offices at the universities that already rank for "[city] pre-med" and ask them to link the state or city page next to their hospital list. The advising pages listed above (University of Houston, UT Austin, Loyola Chicago, Northwestern) are the first targets.
- Ask 5 to 10 pre-med clubs to link `/guides/how-many-clinical-hours-for-medical-school` and the tracker.
- r/premed, r/PAcareers and Student Doctor Network: answer "where do I volunteer in [city]" threads with a plain answer first and a link only when it helps. State who runs ClinicalHours. Follow each community's self-promotion rules. See `docs/aeo.md` for the honesty rules.
- Submit to Bing Webmaster Tools and Brave (steps in `docs/aeo.md`), and the MCP registry.

## For the SEO person (not changed in this PR)

1. **noindex candidates by type.** Listings that are not a place a pre-med can use are earning clicks: `coral-gables-acupuncture`, `back-pain-treatment-orlando`, and city hubs list "DermaMode Spa" and "Eye Institute". Proposed: a classifier or an allow-list on `type` and name keywords (spa, acupuncture, chiropractic, med spa, cosmetic, weight loss) that sets `noindex` on those listing pages and removes them from hub lists. This needs a data decision from the owner too.
2. **Keep the thin-listing rule.** Do not widen `isIndexableListing`. Only 220 pass today. Review it again when status coverage passes about 1,000.
3. **Un-prerendered listings have no canonical or robots tag in raw HTML.** About 11,800 listings serve the app shell, which has the home title and no canonical until JavaScript runs. They should return a minimal `noindex` shell or be prerendered with `noindex`. This is a robots and canonical decision, so I left it.
4. **Sitemap lastmod is the build date on every page and hub.** Crawlers learn to ignore a lastmod that always changes. Use the real last change (hub: newest `checked_on` among its listings; guide: the guide's `updated` field, which the build already uses).
5. **`seo_requirement_slugs` is missing in production.** The build logs "HTTP 404 ... seo_requirement_slugs" and falls back to status-only indexing. The migration exists (`supabase/migrations/20261207000100_seo_requirement_slugs.sql`) but is not applied. Only 1 listing has requirements, so the effect today is nil.
6. **Hub H1 vs title.** The prerendered H1 is the title text ("Clinical Volunteering in Danbury, CT: 7 Places") and the React H1 is "Clinical opportunities in Danbury, CT". Pick one. I did not touch H1s.
7. **Bing.** Confirm Bing Webmaster Tools is set up and the sitemap index is submitted. Bing is 46% of organic search sessions in our data.
8. **Consider lastmod and `noindex` for `/opportunities` with query strings** (`?state=`, `&q=`) if they are crawlable; I did not check Search Console for them.

## Owner actions

- Decide the data question on non-clinical listings (spas, acupuncture) and on the "4-8 hours/week" value (3,839 rows).
- Prioritize crawler coverage of hospital volunteer pages (bet 2). This is the highest-impact item here.
- Fix `signup_landing_path` capture so sign-ups can be tied to a landing page.
- Run the off-site list under bet 10.
- Apply the pending `seo_requirement_slugs` migration when ready.
- After deploy: the sitemap does not change, so nothing needs re-submitting. Request indexing for 5 hubs in GSC to see the new titles sooner.

## How to measure

- GSC, Performance: filter pages containing `/clinical-volunteering/`, compare 28 days before and after the deploy. Same for `/guides/hospital-volunteer-requirements` and `/guides/summer-hospital-volunteer-programs`.
- GSC, Pages: count of indexed listings (should stay near 220, then rise as statuses are added).
- Tracking, organic sessions by landing type (session level, clean events):

```sql
with s as (
  select session_id, (array_agg(landing_path order by created_at))[1] lp,
         (array_agg(source_channel order by created_at))[1] ch,
         count(*) filter (where event_type = 'page_view') pv
  from tracking_events
  where created_at >= '2026-12-01' and not is_bot and not is_internal and not is_dup
  group by session_id)
select case when lp = '/' then 'home'
            when lp like '/opportunities/%' then 'listing'
            when lp like '/clinical-volunteering/%/%' then 'city_hub'
            when lp like '/clinical-volunteering/%' then 'state_hub'
            when lp like '/guides/%' then 'guide' else 'other' end ty,
       count(*) sessions, round(100.0 * count(*) filter (where pv <= 1) / count(*)) single_page_pct
from s where ch = 'organic_search' group by 1 order by 2 desc;
```

## What I could not measure

- Search demand, positions, impressions and click-through rate: no Search Console access.
- SERP features (AI Overviews, local pack, People Also Ask): the web search tool returns result lists, not the page Google renders.
- Whether Google indexes the 220 listings and 1,226 hubs: no index coverage data.
- A trend: tracking has three days of feature events and a gap from 2026-10-30 to 2026-11-23.
- Sign-up attribution by landing page (field mostly empty).
- Reviews: the build fetched 0 reviews, so the "student-reported signals" idea has no data yet.
- The 79% mobile bounce figure.
