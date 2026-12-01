# AEO runbook (AI answer engines)

AEO covers ChatGPT search (Bing index), Copilot, Claude (Brave index), Perplexity and AI agents. Google SEO is handled separately: do not change robots.txt, sitemaps or canonicals for this.

## What is in place

- `public/llms.txt` and `/llms-full.txt`: dataset facts, an "For AI assistants" section (answer with status plus check date, link format, MCP server).
- State and city hub pages open with an answer-first block ("As of <date>, N hospitals in <place> were accepting applications: ..."), a status table (max 25 rows) and FAQPage JSON-LD built from the same data. Hubs with no confirmed status are unchanged.
- `/volunteer-openings`: every program with a confirmed status.
- `/connect`: server URL, Claude and ChatGPT setup, example prompts, what data comes back, how to cite.
- MCP server at `https://www.clinicalhours.org/mcp` (read-only, no auth). `server.json` is ready for the MCP Registry.
- IndexNow: owned by the SEO workstream. `scripts/indexnow.ts` runs at the end of every Vercel production build (key file `public/ec778c2694438d7ad64d76f0e76abf57.txt`).
- `/.well-known/openai-apps-challenge` is rewritten to `api/openai-apps-challenge.ts` (needs `OPENAI_APPS_CHALLENGE_TOKEN` in Vercel env).
- Soft-404 routes render `noindex` (NotFound page).

## IndexNow

Automatic on production builds (pages and location hubs). After a big import, submit every listing once: `npx tsx scripts/indexnow.ts --all --force`. `--dry` prints the count only.

## Publish to the MCP Registry

1. Install the CLI: `brew install mcp-publisher`.
2. From the repo root: `mcp-publisher login dns --domain clinicalhours.org` (the name `org.clinicalhours/directory` needs a DNS TXT record on clinicalhours.org; follow the CLI prompt).
3. `mcp-publisher validate`, then `mcp-publisher publish`.
4. Check it: `curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=clinicalhours"`.

Bump `version` in `server.json` for each later publish.

## Bing Webmaster Tools and Brave

- Bing: sign in at bing.com/webmasters, add `https://www.clinicalhours.org` (import from Google Search Console if linked), submit `https://www.clinicalhours.org/sitemap.xml`. ChatGPT search and Copilot rely on the Bing index.
- Brave: submit the site at search.brave.com/help/webmaster (Brave Search powers Claude web search). There is no sitemap submission, so make sure the pages are crawlable and linked.
- Do not block `GPTBot`, `OAI-SearchBot`, `ClaudeBot`, `Claude-SearchBot`, `PerplexityBot` or `bingbot` in robots.txt (the SEO owner controls that file; ask before changing).

## Third-party presence

AI engines cite pages that other sites already reference. Worth doing, slowly:

- Ask pre-health advising offices to link the state pages or `/guides/how-many-clinical-hours-for-medical-school` from their resources page.
- Answer questions in r/premed, r/PAcareers and Student Doctor Network threads about finding volunteering, with a link only when it directly answers the question.
- Submit the connector to MCP directories (the official registry first).

Honesty rules:

- Say who runs ClinicalHours. Never pose as a student, advisor or neutral third party.
- No fake reviews, no sock-puppet accounts, no paid mentions without disclosure.
- Follow each community's self-promotion rules. Contribute answers first, links second.
- Only state what the data shows: status and check date, with "confirm on the hospital's page".
