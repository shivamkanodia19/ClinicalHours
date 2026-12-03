# Plan: let search engines and AI tools index more listing pages

Status: owner approved 2026-12-03. **Phase 1 shipped 2026-12-03** (migration `20261223000100` applied: 992 indexable listings, up from 522, on the next production build; every build now sends listing URLs to IndexNow). Phases 2 and 3 not started. `scripts/prerender-seo.ts`, sitemaps and noindex rules are SEO-owned: each phase below needs the owner (and the SEO person, if still involved) to say go before it ships.

## Where we are (measured 2026-12-03)

- 26,025 visible listings. The production build writes 14,340 listing pages and marks 13,818 of them `noindex, follow`. Only 522 are indexable and in the sitemap. The other 11,685 are not prerendered at all (size budget and a policy for new rows); the app still serves them.
- Rule today (`src/lib/seo/indexable.ts`): a listing is indexable when it has a confirmed application status, a student review, or requirements. The requirements half is dead in production: the RPC `seo_requirement_slugs` (migration `20261207000100`) was never applied, so the build logs a 404 and indexes by status only.
- What listings have: confirmed status 522; crawler requirements 676; status or requirements 805; plus a volunteer email 881. Website 15,276; phone 24,406; website, phone and map location together 13,889.
- Why the rule exists: most listing text comes from federal datasets and defaults, so 26k near-identical pages risk Google treating the site as thin or duplicate, which can pull down the good pages (city pages, the 522) too. That risk is real; the plan opens pages in stages, each gated on the page having something of its own.
- For AI assistants specifically: the connector (`/mcp`) already gives assistants all 26k listings with status, application link and citation, whether or not a page is indexed. Indexing matters for assistants that answer from web search (ChatGPT search uses Bing; Perplexity, Claude and others use their own or partner indexes).

## Phase 1: turn on what was already decided (done: 522 to 992)

1. Apply `20261207000100_seo_requirement_slugs.sql` (rolled-back test as anon first). Indexable goes from 522 to about 805 on the next build.
2. (Done in the same RPC, migration `20261223000100`, replacing the never-applied `20261207000100`.) Count a crawled volunteer email or a direct application link as "has its own data" in `isIndexableListing` (both are facts we read from the facility's own page). About 881.
3. Ship, then confirm in the build log (`opportunity pages: N written (M noindex)`), the sitemap count, and an IndexNow submission of the new URLs (`npx tsx scripts/indexnow.ts --all --force`).

## Phase 2: give the website-backed listings something of their own (up to about 13,900)

Pages for listings with a website, phone and location are not thin if each one carries facts no other page has. Add to the listing page and prerender, only from data we already hold:
- System-wide status: when the facility's health system has a confirmed volunteer status or volunteer page (`scope: system_wide`, `system_volunteer_page`), show it on every facility in that system and count it as confirmed. Measure how many listings this covers first.
- The nearest 3 to 5 places that are taking applications, with distance (from the open set), so a closed or unknown listing still answers "where can I apply near here".
- Facility facts already stored: type, address with map, phone, distance to the nearest colleges if available.
Then widen the rule in stages: listings with website + phone + location + one of the above. Open about 2,000 to 3,000 a week, highest-traffic cities first, never all at once.

## Phase 3: grow real data so the rule opens pages by itself

Only 5,436 listings are linked to a crawled page, so most can never get a status. Grow crawler discovery (more health systems and facility volunteer pages, see `docs/NEXT-AGENT.md` "Next for data coverage"). Every newly confirmed status or requirement makes a page indexable on the next build with no rule change.

## Guardrails for every phase

- Watch Google Search Console and Bing Webmaster Tools weekly: indexed count, "Crawled, currently not indexed", "Duplicate without user-selected canonical", impressions for city pages and the original 522. If indexed share of a new batch stays under about 50% after 4 weeks, or city-page impressions fall, stop widening and roll the last batch back (one line in `isIndexableListing`).
- Keep the 150 MB build output budget (106.8 MB used): flipping noindex costs nothing; prerendering the 11,685 unwritten pages does, so Phase 2 may need smaller pages or a higher budget.
- Never touch robots.txt or canonicals. Sitemap generation follows the rule automatically; no separate change.
- Vercel Hobby allows 100 deploys a day; batch changes.

## Owner to-do that unlocks measurement

A friend of the owner is setting up Google Search Console for www.clinicalhours.org. Then Bing Webmaster Tools can import it in one click ("Import from Google Search Console"), with no separate verification. Without those two, phases 2 and 3 run blind.
