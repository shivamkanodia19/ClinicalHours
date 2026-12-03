# Brief: answer engine optimization (AEO) investigation

Summary:
1. Owner says AI assistants used to cite or recommend ClinicalHours and now do not. Cause unknown: time lag or a regression.
2. A light diagnosis was done on 2026-12-02 (evidence below). Nothing was changed.
3. Best-supported leads: a big drop in indexable listing URLs, a host and structure change on 2026-11-30, and no presence in Bing or Brave tools.
4. We have almost no measurement. There is no prompt-tracking baseline and AI crawlers never appeared in our own logs.
5. Your job: build the baseline, test the leads in order, fix what the evidence supports. Do not edit robots.txt, sitemaps or canonicals.

## Goal

Get ClinicalHours cited and recommended again when students ask an AI assistant where to volunteer in a hospital, and know within a few weeks whether it worked.

## Why now

The site was rebuilt and relaunched on 2026-11-30. The MCP connector and `llms.txt` exist. AI assistants are a possible second acquisition channel next to Google. The outside SEO person is working on Google, so this is the gap.

## What we know (light diagnosis, fetched 2026-12-03 02:40 UTC)

Facts about the live site:

- `https://www.clinicalhours.org/robots.txt`: 200, 2,031 bytes, last-modified 2026-12-03 02:03 GMT. It has a `User-agent: *` group with `Allow: /` plus private-route disallows. A second group names OAI-SearchBot, ChatGPT-User, GPTBot, PerplexityBot, Perplexity-User, ClaudeBot, Claude-SearchBot, Claude-User, Applebot, Applebot-Extended, Google-Extended, Googlebot, Bingbot and DuckDuckBot with `Allow: /` and the same private-route disallows. Nothing blocks an AI crawler. SEO tools (AhrefsBot, SemrushBot and others) get `Crawl-delay: 10`. `Bytespider` is disallowed. Brave has no named group and falls under `*` (allowed). One sitemap line: `https://www.clinicalhours.org/sitemap.xml`.
- `/llms.txt`: 200, 9,340 bytes. `/llms-full.txt`: 200, 38,637 bytes. Both text/plain, last-modified 2026-12-03 (regenerated at build).
- `/sitemap.xml`: 200, 463 bytes, a sitemap index of three files (last-modified 2026-12-03): pages (30 URLs), locations (1,226 URLs), opportunities (220 URLs).
- Apex `http://clinicalhours.org` goes 308 to `https://clinicalhours.org/`, then 308 to `https://www.clinicalhours.org/` (200). No `x-robots-tag` header on the home page or two listing pages.
- Home page HTML (15 KB, before JavaScript): title, description with "26,584", canonical `https://www.clinicalhours.org/`, `index, follow`, an H1, an answer-first "What is ClinicalHours?" block, and JSON-LD for Organization, WebSite/SearchAction and FAQPage (10 questions).
- Listing pages checked (West Chester Medical Center, WhidbeyHealth Medical Center): 200, canonical to self, `index, follow`, status text with "Last checked" date, apply link, Hospital or MedicalClinic JSON-LD, FAQPage (3 questions), BreadcrumbList. A city hub (Birmingham, AL) has an "As of December 2, 2026 ..." answer block and FAQPage. `/volunteer-openings` is 200 with FAQPage and ItemList.
- Caution: the two listing pages show "rolling" statuses and apply links in static HTML. The prerender is rebuilt only on deploy and Mondays, so static HTML can lag the database after the 2026-12-02 accuracy pass. Compare these pages with the live database before trusting them.

What our own logs show (`tracking_events`, non-bot rows, from 2026-03 to 2026-12-03; browser JavaScript beacons only):

| Source | Weeks with any events | Notes |
| --- | --- | --- |
| chatgpt.com referrer or `utm_source=chatgpt.com` | 2026-04-13 to 2026-07-13 | By `utm_source`, distinct visitors per month: Apr 2, May 19, Jun 3, Jul 3, Oct 3, Nov 0, Dec 0 |
| copilot | 5 weeks Apr to Jun | a handful of visitors a month |
| perplexity, claude.ai | never | zero events in the whole history |
| gemini | week of 2026-11-30 | 14 events |
| brave | weeks of 06-08 and 10-19 | 19 and 5 events |
| bing (search) | every active week | 24 to 416 events a week |

- The peak of ChatGPT referrals was May 2026 (19 visitors). The fall began in June, long before the rebuild. The totals are tiny, so treat any trend as weak.
- The tracking history has a gap from 2026-10-30 to 2026-11-23, so Nov numbers are missing.
- Bot rows: GPTBot, OAI-SearchBot, ChatGPT-User and ClaudeBot appear zero times in all history. They do not run our JavaScript beacon, so `tracking_events` never could show them. Bingbot and Googlebot appear weekly until October. Since 2026-12-01 the `track` function drops bot rows (`supabase/functions/track/index.ts`, commit 4062ec9), though bot rows still reached the table until 2026-12-02 18:11 UTC (9,424 bot rows in the week of 11-30, mostly GoogleOther). Bot logging was therefore never a valid AEO signal. Real crawler visibility needs Vercel request logs or Bing/Brave tools.

Facts from the repo:

- Before 2026-11-30, `public/robots.txt` was last changed 2026-05-21 and its sitemap line pointed at `clinicalhours.lovable.app` (commit e39b9f2). On 2026-11-30 the site was rebuilt and the canonical host became `www` (commit 5292707). Old URL history and host are therefore different from today's.
- 2026-12-01 (PR #38): listing pages became `noindex` unless they have a confirmed status, a review or real requirements, and left the sitemap (`src/lib/seo/indexable.ts`). The same PR notes about 19k listing URLs were previously submitted. The sitemap now has 220 listing URLs.
- 2026-12-02: the crawler accuracy pass cut shown positive statuses from 1,329 to 165 (`docs/crawler/status-2026-12.md`). That shrinks the indexable listing set further. Session notes say 86% of crawled pages read "unknown".
- The landing page was rebuilt three times in two days (PRs #45, #69 and others).
- MCP connector live at `/mcp`; `server.json` ready; registry not published; `OPENAI_APPS_CHALLENGE_TOKEN` unset (`docs/aeo.md`).
- Bing Webmaster Tools and Brave submission: an open owner item, never done (session notes; not verifiable here).

## Hypotheses, ranked

1. **Time lag after the rebuild and the host and URL changes.** For: new canonical host and sitemap on 2026-11-30, a long data gap, site was down earlier. Lost citations commonly return over weeks. Against: ChatGPT referrals were already gone by mid-July. Test: re-measure weekly for four weeks.
2. **Not in the indexes the assistants use** (ChatGPT uses Bing, Claude uses Brave, Perplexity uses its own plus Google). For: no Webmaster Tools or Brave submission was ever done; Bing search referrals exist but are modest. Against: Bingbot visited weekly until October. Test: `site:` checks, Bing Webmaster Tools coverage, Brave search for the brand.
3. **Fewer concrete, citable facts.** For: confirmed statuses fell from 1,329 to 165, listing pages went noindex, 220 listing URLs in the sitemap. Assistants quote specifics. Against: state and city hubs still carry answer blocks. Test: compare cited pages in competitor answers; count which of our pages are indexable.
4. **Content and answer-block changes across redesigns.** For: landing rebuilt three times in two days. Against: the home HTML today has a good answer block and FAQ. Test: diff the old landing HTML in git history against today's for the facts assistants quote.
5. **Measurement loss, not real loss.** For: no baseline, tracking gap Oct 30 to Nov 24, bot writes dropped, crawlers never ran our beacon, ChatGPT referrals are only visible when the user clicks. Against: referral counts fell too. Test: build the prompt-tracking set below.
6. **MCP connector and registry not published.** For: registry listing and the OpenAI challenge token are missing. Against: citations come from web search, not connectors. Likely a gain, not a cause.
7. **Bot protection blocking AI fetchers.** For: Vercel WAF and bot protection may challenge unknown user agents; a WAF rule on `/mcp` is pending. Against: robots allows them and nothing was seen. Test: fetch pages with GPTBot, OAI-SearchBot, ClaudeBot and PerplexityBot user agents from outside and compare status codes and bodies; read Vercel firewall logs (needs owner access).
8. **No third-party presence** (Reddit, advisor pages, directories). For: `docs/aeo.md` lists this as never built. Assistants cite what others link to. Against: none. Slow lever.

## First steps

1. Build a tracking set of 20 buyer-style prompts students type, for example "how do I find hospital volunteering near Denver as a pre-med", "is Mayo Clinic accepting volunteers", "how many clinical hours for medical school". Put them in `docs/seo/aeo-prompts.md`.
2. Run them by hand weekly in ChatGPT (search on), Perplexity, Claude (web search on) and Google AI Overviews. Record in a table: date, engine, did it cite us, which URL, who was cited instead. Save results in `docs/seo/aeo-tracking-YYYY-MM-DD.md`. Never fabricate a row.
3. Verify index presence: add the site to Bing Webmaster Tools (import from Search Console) and submit the sitemap; submit to Brave at search.brave.com/help/webmaster; run `site:clinicalhours.org` in Bing and Brave. The owner must sign in.
4. Fetch the home page and three listing pages with each AI user agent string and compare to a normal browser fetch.
5. Compare static HTML statuses against the database on five listings (see caution above).
6. Ask the owner for Vercel request logs or analytics filtered by AI user agents to get true crawler counts.
7. Fix what the evidence supports. Candidate fixes: more confirmed, dated facts on hubs; a plain answer block on every indexable page; the registry publish. Coordinate any change that touches robots, sitemap or canonical with the outside SEO person.

## Files and tables to read

- `docs/aeo.md` (runbook), `docs/HANDOFF.md`, `docs/crawler/status-2026-12.md`
- `public/robots.txt`, `public/llms.txt`, `scripts/prerender-seo.ts`, `src/lib/seo/indexable.ts`, `src/lib/seo/`
- `supabase/functions/track/index.ts`, `supabase/functions/_shared/botUa.ts`
- `tracking_events` (columns `referrer_url`, `utm_source`, `first_referrer_host`, `user_agent`, `is_bot`)
- Branch `feat/seo-strategy` and `docs/seo/2026-12-seo-strategy.md` once merged
- Skill: `ai-seo`

## Definition of done

- A written diagnosis with evidence for or against each hypothesis, dated.
- The 20-prompt set and at least two weekly tracking snapshots (or a clear note that only one was possible).
- Bing and Brave status recorded (indexed or not, how many pages).
- A short list of fixes, each tied to evidence, with owner or SEO-person actions marked.
- `docs/HANDOFF.md` updated.

## Constraints

- Do not change `public/robots.txt`, sitemaps, canonicals or noindex rules. Propose changes to the owner.
- Only cheap read-only SQL. Free-tier database.
- State only what you checked and when. Say who runs ClinicalHours; no fake reviews, no sock-puppet posts (see `docs/aeo.md`).

## What NOT to do

- Do not buy tools or mentions.
- Do not rebuild the landing page again.
- Do not treat a small referral count as a trend without noting the sample size.
- Do not conclude "time lag" without four weekly measurements.
