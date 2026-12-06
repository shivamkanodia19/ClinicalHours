# Acquisition trends and broad-search plan (2026-12-06)

Summary:
1. Almost all sign-ups come from people who already know the name. 809 of 1,075 sign-ups since March show up as "direct" (typed URL, app link, or a shared link with no referrer), and organic search mostly lands on the home page.
2. Bing and Yahoo bring far more sign-ups than Google: 121 against 18 since March. Bing is also the index behind ChatGPT search and Copilot, so it matters twice.
3. We do not yet show up for broad searches like "shadowing hours" or "premed hours". University advising pages, the AMA, Princeton Review and even a Chase bank article hold those results.
4. Plan: (a) a dedicated "how many shadowing hours" page plus a premed-hours hub, (b) get into the Bing, Brave and Google AI indexes properly, (c) repeat the two link-share bursts and the Texas A&M campus channel, with tagged links, (d) measure with UTM tags (attribution already works since December 3).
5. Nothing in robots, sitemaps, canonicals or noindex is changed or proposed to change here. Those stay with the outside SEO person.

Data: `profiles` and `tracking_events` in Supabase, bots and internal traffic removed, test accounts removed, March 1 to December 6, 2026. Read-only queries; numbers are counts, not samples.

## 1. Where sign-ups came from

### Sign-ups by month

| Month | Sign-ups |
| --- | --- |
| Mar | 55 |
| Apr | 87 |
| May | 190 |
| Jun | 191 |
| Jul | 146 |
| Aug | 19 |
| Sep | 53 |
| Oct | 193 |
| Nov | 74 |
| Dec (1 to 6) | 29 |

Two peaks: May to July, and the first three weeks of October (weeks of Sep 28: 50, Oct 5: 75, Oct 12: 50, then 31 and 21).

### First channel seen for each student (matched through the anonymous visitor id, before sign-up)

| First channel | Sign-ups |
| --- | --- |
| Direct (no referrer) | 809 |
| No tracking events | 109 |
| Bing | 102 |
| Google | 18 |
| Yahoo (Bing-powered) | 19 |
| DuckDuckGo, Ecosia, Startpage | 7 |
| LinkedIn, Instagram | 8 |
| ChatGPT, Copilot | 3 |

How sure: medium. "Direct" includes links opened from apps that strip the referrer (Instagram and GroupMe in-app browsers, iMessage, Discord), so it is word of mouth more than typing.

### Two spikes from a shared sign-up link (October 1 to 21, November 25 to 28)

| | Oct 1 to 21 | Nov 25 to 28 |
| --- | --- | --- |
| Sign-ups | about 175 | 74 |
| First tracked session started on `/auth` | 203 of 209 (whole month) | 73 of 73 |
| Time zones | New York 101, Los Angeles 49, Chicago 36 | New York 29, Chicago 18, Los Angeles 17 |
| Device | two thirds desktop | about half desktop |
| UTM tag or referrer | none | none |
| School concentration | none | none (a few .edu emails: Cornell, Michigan, UCLA, Minnesota, Swarthmore, Gonzaga) |

Both look like one link straight to the sign-up page, shared somewhere national: a newsletter, Discord server, Reddit post or class email. How sure: medium. A session that starts on `/auth` could also be a returning visitor, but 100% of a 4-day burst is not.

**Owner question: what went out around October 1 to 5 and November 24 to 25?** These two bursts are about 23% of all sign-ups since March. They are the best channel we have measured. Repeat them with a tagged link (section 5C).

### The summer peak and Texas A&M

72 Texas A&M students signed up from January to July, most in June and July. They return within 28 days at 39%, against 4% for students with no school filled (`docs/product/2026-12-usage-analysis.md` section 6.3). They came through a partner clinic near campus (BCS Free Health Clinic) that took applications in the product. It stopped after July.

## 2. What search does today

Organic search landings since September 1:

| Landing page | Bing, Yahoo and others | Google |
| --- | --- | --- |
| Home `/` | 340 | 141 |
| Search page `/opportunities` | 62 | 43 |
| Sign-in `/auth` | 41 | 31 |
| City and state hubs | 21 | 50 |
| Listing pages | 16 | 23 |
| Guides (all) | under 5 each | 15 (what-counts), 5, 4 |

How to read it:

- Bing landings are mostly the home page and `/auth`. These are people searching our name, likely from Edge or Windows defaults. It is navigation, not discovery.
- Google sends a little real discovery traffic, through city hubs and the what-counts guide.
- Search Console (Dec 1 to 3) showed 3,088 impressions and 86 clicks, average position 8.5 (`docs/seo/keyword-map.md`). Brand searches were 24 of those clicks.
- AI assistants sent 10 sessions in December and 23 from ChatGPT since March. Small, but ChatGPT and Copilot already put UTM tags on the links, so we can count them.

## 3. Who our students are (for targeting)

From the 17% of profiles that filled these fields:

- Pre-med is most of them (66 of 75 with the new track field; pre-PA 5, pre-dental 3).
- Graduation years 2027 to 2030 (sophomores and juniors now).
- Texas is about 40% of filled states (70 of about 180), then California (25), Ohio, New Jersey, Pennsylvania, Florida, Illinois.
- One school with real numbers (Texas A&M, 72). The next largest have 2 or 3.

What it means: the student who signs up is a pre-med sophomore or junior who just heard about us from someone. They are not finding us by searching a topic. So we can grow in two ways: more "someone told me" moments (campus channels, shared links), and becoming the answer for topic searches we are not in yet.

## 4. Broad searches: "shadowing hours", "premed hours"

Checked on 2026-12-06 with web search (not a live Google page, so no AI Overview check; see section 6).

| Search | Who holds it | Do we appear? |
| --- | --- | --- |
| shadowing hours pre med | University advising pages (Michigan, Iowa, BYU, Claremont), AMA, Princeton Review, Chase bank article | No |
| premed hours / clinical shadowing how to get | Johns Hopkins, UConn, WashU, AMA, Kaplan, MedSchoolCoach | No |

Why we are not there:

- We have no page whose main subject is shadowing hours. "How many shadowing hours" is only a FAQ inside `how-to-find-physician-shadowing`.
- We have no page that covers "premed hours" as one topic: clinical, shadowing, volunteering, research, and how many of each.
- A Chase bank article ranking for "how many shadowing hours" says the competition is weak. A focused, sourced page can compete.

Google says AI Overviews use the same ranking systems as normal search, and there is no special markup or file for them (Google's AI features guide). So "show up in the Gemini summary" means: rank on page one for the question, and state the answer plainly near the top with sources.

## 5. The plan, in order

### A. New pages for broad searches (agent work, no SEO-person sign-off needed)

Status 2026-12-06: done in the same PR as this doc. Both pages cite primary sources only (school, advising office, AAMC, AACOM pages), checked on 2026-12-06.

1. **`/guides/how-many-shadowing-hours-for-medical-school`**. Opens with a 2 to 3 sentence direct answer (range and common target), then a sourced table of named schools' published shadowing guidance, MD vs DO, how to log them, and FAQs. Every number links to the school's own page and carries a "checked" date. Owns "how many shadowing hours", "shadowing hours for med school", "shadowing hours pre med".
2. **`/guides/premed-hours`** (a hub). One table: each hour type (clinical, shadowing, non-clinical volunteering, research, leadership), typical ranges, what counts, and a link to the guide that owns it. Owns "premed hours", "pre med hours needed", "what hours do I need for med school". It answers the parent question so Google's AI "fan-out" questions all land on our pages.
3. Retitle the shadowing FAQ in `how-to-find-physician-shadowing` to link to page 1 instead of competing with it. Add both pages to `docs/seo/keyword-map.md`.
4. Each page links to the tracker ("log your shadowing hours") and the directory. The tracker is the reason to sign up.

Do not mass-produce near-identical pages. Google treats that as scaled content abuse.

### B. Be in the indexes the assistants read (owner, sign-in needed)

These are already in the owner to-do in `docs/HANDOFF.md`, item 9. They matter more now, given section 1:

1. Bing Webmaster Tools: import from Google Search Console and submit the sitemap. Bing already sends most of our search sign-ups and feeds ChatGPT and Copilot.
2. Brave: submit the site. Brave still holds only the old home page, and Claude's web search uses Brave.
3. Google Search Console: check the new "Generative AI performance" report for AI Overview and AI Mode impressions.

### C. Repeat what worked (owner and marketing)

1. **Find the October and late-November links** and repeat them with a UTM tag (`?utm_source=<place>&utm_medium=<type>`).
2. **Campus channel, Texas A&M style.** Pick 3 to 5 schools where we already have 2 or more students (UC San Diego, Nova Southeastern, Michigan, Emory, Rutgers, UT Austin) and reach out to their pre-health societies (AMSA, APAMSA, MAPS, pre-PA clubs). Offer a free group hours-tracker setup at a chapter meeting. Shadowing and clinical hours are what these clubs track for members.
3. **Ask a happy student.** The returning Texas A&M students are the most likely to share. A "send this to a friend" link in the hours export, with a UTM tag, costs little.
4. Instagram already works a little (109 tagged sessions from `utm_source=ig`). Keep tagging every post link.
5. Templates, school list and link tags: `docs/marketing/2026-12-campus-outreach-kit.md`.

Do not buy ads yet. With 17% profile fill and no channel data on most sign-ups, there is no way to tell whether paid traffic sticks.

### D. Measure (agent work)

1. Sign-up attribution already works: since December 3, every sign-up (16 of 16) has its first landing page, referrer and any UTM tags on the profile (`src/lib/firstTouch.ts`, `record_signup_context`). The gaps above are from before it shipped on December 2. Nothing to build; the work is to put a UTM tag on every link we share, so "direct" stops hiding the source.
2. "How did you hear about us" was answered by 4 of 103 recent sign-ups. Show it once after the first save, with options that include "a friend or classmate", "a club or advisor", "Instagram", "Google", "Bing", "ChatGPT or another AI".
3. Run the 20 AEO prompts in `docs/seo/aeo-prompts.md` monthly (3 runs each, record the rate). Add "how many shadowing hours do I need for med school" and "what hours do pre-meds need".

## 6. What I could not check

- Live Google results and AI Overviews (no signed-out Google session from this machine). The weekly prompt run covers it.
- Search Console data after December 3, and search volumes (no Keyword Planner or Ahrefs access).
- Where the October and November links were shared.

## 7. Skills used and found

- Used: `ai-seo` (installed, from coreyhaines31/marketingskills), and the parked `seo-audit` skill in `~/.claude/spares/skills`.
- Worth adding from the same repository: `schema`, `programmatic-seo` and `content-strategy`. They are not installed. Install only after the owner reviews them (third-party code).

Sources for section 4: [Michigan LSA job shadowing](https://prod.lsa.umich.edu/prehealth/prepare/work-activities-and-experiences/job-shadowing.html), [AMA premed shadowing](https://www.ama-assn.org/medical-students/preparing-medical-school/how-get-most-out-your-premed-shadowing), [Chase shadowing hours article](https://chase.com/personal/banking/education/student/shadowing-hours-needed-for-medical-school), [BYU pre-professional advising](https://ppa.byu.edu/shadowing), [Johns Hopkins pre-health shadowing](https://studentaffairs.jhu.edu/preprofadvising/pre-medhealth/relevant-experience/shadowing), [Google AI features guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide).
