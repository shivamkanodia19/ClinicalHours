# AEO diagnosis, first pass (2026-12-02)

Summary:
1. AI crawlers are not blocked. Every major AI user agent gets the same 200 page, byte for byte, as a browser.
2. Bing has the new `www` pages (home, /hours, /tools, /data, a guide). Brave has only the old apex home page with the pre-rebuild title, plus `/auth`.
3. That makes "the assistants' indexes are stale or thin after the 2026-11-30 host change" the leading hypothesis for Claude (Brave). ChatGPT (Bing) has fresher pages, but few listing pages.
4. No prompt-tracking baseline exists yet. `aeo-prompts.md` now holds the 20-prompt set. The first weekly run has not been done.
5. Nothing in robots, sitemaps, canonicals or noindex was changed. The actions below that touch them are proposals for the owner and the SEO person.

Hypothesis numbers refer to `docs/briefs/aeo-investigation.md`.

## Checks run on 2026-12-02 (evening, US Central)

### 1. AI user agents get the same page as a browser (hypothesis 7: rejected)

Fetched with `curl` using each crawler's published user-agent string, from a residential connection:

| Path | Browser | GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-User, PerplexityBot, bingbot, Bravebot |
| --- | --- | --- |
| `/` | 200, 15,324 bytes | all 200, 15,324 bytes |
| `/opportunities/glens-falls-hospital` | 200, 8,644 bytes | all 200, 8,644 bytes |
| `/volunteer-openings` | 200, 10,936 bytes | all 200, 10,936 bytes |
| `/llms.txt` | 200, 9,958 bytes | all 200, 9,958 bytes |

Limit: this checks user-agent handling, not IP-based bot protection. Real crawler IPs could still be challenged. Vercel firewall logs (owner access) would settle that.

### 2. Bing index (hypothesis 2: partly supported)

- `site:clinicalhours.org` on Bing returned unrelated forum pages, and `site:www.clinicalhours.org` returned nothing. Bing's `site:` operator is unreliable, so this alone proves nothing.
- `"clinicalhours.org"` returned `www.clinicalhours.org`, `/hours`, `/guides/how-to-get-clinical-hours`, `/tools`, `/data`, `/clinical-hours-tracker`, plus a LinkedIn page.
- `ClinicalHours clinical volunteering directory` returned our home page and `/clinical-volunteering`, then hospitalvolunteer.net, clinichours.org, uh.edu, claremont.edu, prometheanmed.org, myclinicalhours.com.
- No listing (`/opportunities/...`) or city hub page appeared in these queries. Whether Bing has them needs Bing Webmaster Tools (owner sign-in).

### 3. Brave index (hypotheses 1 and 2: supported)

`clinicalhours.org` on Brave returned two results, both on the old apex host:

- `https://clinicalhours.org`, title "ClinicalHours — Find Clinical Volunteering Opportunities" (the pre-rebuild title)
- `https://clinicalhours.org/auth`

Then a LinkedIn post from January 2026. No `www` page, no listing, hub or guide. Claude's web search uses Brave, so Claude has almost nothing current to cite.

### 4. Bot tracking (hypothesis 5)

`tracking_events` bot rows by week: 18 in the week of 2026-11-23, 9,424 in the week of 2026-11-30 (mostly GoogleOther, per the brief). The `track` function has dropped bot rows since 2026-12-01. As the brief says, AI crawlers never ran our JavaScript beacon, so this table never could show them. Turning bot tracking off did not hide an AEO signal.

## What this points to

1. **Stale and thin indexes after the host change** is the best-supported cause for Claude (Brave). For ChatGPT, Bing has current pages but few or none of the pages that answer "where can I volunteer in X".
2. **Fewer citable pages** (hypothesis 3) compounds it: 220 listing URLs in the sitemap and 165 confirmed positive statuses.
3. ChatGPT referrals were already falling in June 2026, before the rebuild. So part of the loss predates anything changed in November.

## Next actions

Owner (needs sign-in):

1. Add the site to Bing Webmaster Tools (import from Google Search Console), submit `https://www.clinicalhours.org/sitemap.xml`, and record indexed page counts in this file.
2. Submit the site to Brave (search.brave.com/help/webmaster). Ask for a recrawl of `https://www.clinicalhours.org/`.
3. Share Vercel firewall or request logs filtered by AI user agents for one week.

Agent (no sign-in needed):

4. Run the 20 prompts in `aeo-prompts.md` and record the first snapshot. Repeat weekly for four weeks before concluding anything about time lag.
5. Compare static listing HTML with the live database on five listings (prerender lag, see the brief).
6. Check that IndexNow submissions succeed on production builds. Bing and Yandex consume IndexNow, and production deploys were rate-limited on 2026-12-02.

SEO person (proposal, not done):

7. Decide whether more city hubs and confirmed listing pages should be indexable. Migration `20261207000100_seo_requirement_slugs` is not applied in production, so listings are indexed by status only.
