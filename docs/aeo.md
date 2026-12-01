# AEO runbook (AI answer engines)

AEO covers ChatGPT search (Bing index), Copilot, Claude (Brave index), Perplexity and AI agents. Google SEO is handled separately: do not change robots.txt, sitemaps or canonicals for this.

## What is in place

- `public/llms.txt` and `/llms-full.txt`: dataset facts, an "For AI assistants" section (answer with status plus check date, link format, MCP server).
- State and city hub pages open with an answer-first block ("As of <date>, N hospitals in <place> were accepting applications: ..."), a status table (max 25 rows) and FAQPage JSON-LD built from the same data. Hubs with no confirmed status are unchanged.
- `/volunteer-openings`: every program with a confirmed status.
- `/connect`: server URL, Claude and ChatGPT setup, example prompts, what data comes back, how to cite.
- MCP server at `https://www.clinicalhours.org/mcp` (read-only, no auth). `server.json` is ready for the MCP Registry.
- IndexNow: key file `public/6389222ee6be817cf090a092c3030083.txt`, submit script `scripts/indexnow.ts`.
- `/.well-known/openai-apps-challenge` is rewritten to `api/openai-apps-challenge.ts` (needs `OPENAI_APPS_CHALLENGE_TOKEN` in Vercel env).
- Soft-404 routes render `noindex` (NotFound page).

## IndexNow after each deploy

Only after the deploy is live (the engine fetches the key file first):

```
npm run build                      # produces dist/ with sitemaps and seo-data/openings.json
npm run indexnow -- --dry-run      # counts only
npm run indexnow -- --changed      # hubs plus listings whose status was checked today
npm run indexnow                   # every URL in dist/sitemap*.xml (do this after big changes, not daily)
```

Batches are 10,000 URLs. 200 and 202 are success. 403 or 422 means the key file is not live or the host is wrong. 429 means wait and retry later. Verify the key file: `curl https://www.clinicalhours.org/6389222ee6be817cf090a092c3030083.txt`.

## Publish to the MCP Registry

1. Install the CLI: `brew install mcp-publisher`.
2. From the repo root: `mcp-publisher login github` (log in as the account that owns `shivamkanodia19`; the name `io.github.shivamkanodia19/clinicalhours` requires it).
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
