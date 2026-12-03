# Crawler and MCP: future scope

A brainstorm, written 2026-12-02 without owner input, so every call below is a default the owner can overrule. Effort: S is under a day, M is a few days, L is a week or more. Each idea says why it matters and the first concrete step. Numbers refer to `status-2026-12.md`.

The ordering rule: first make what exists true and safe (accuracy of what a student sees, alerting), then make it cover more, then make it richer. Anything that adds database writes waits for a free-tier check.

## Now (next two to four weeks)

| Idea | Effort | Why it matters | First step | Unlocks |
|---|---|---|---|---|
| **Location-aware fan-out** | M | 5,434 listings take their status from a system-wide page, 24 from a page about their own site. A student in Waco can be shown a Wisconsin apply link. Trust is the product. | Add `applies_to` (`facility` or `system`) to the RPC output and MCP schema; cap `confidence` at low for system scope. Then list the 20 largest systems and fan out by location only when the page URL or title names the city or state. | Students: right apply link. MCP: honest per-result scope. |
| **Heartbeat and absent-run alert** | S | A failed run now opens an issue, but a run that never starts alerts nobody (the 12-02 07:17 run is missing). | Free healthchecks.io style check pinged by the last workflow step, expected daily, grace 12 h, emails the owner. | Confidence that "no news" means healthy. |
| **First real Actions run, then watch a week** | S | Only dry runs and laptop runs exist. | Dispatch with limit 50, dry_run false; then read `crawl.runs` after each scheduled run for a week. | Retire the laptop path. |
| **Delete orphan edge functions, add `/mcp` rate limit** | S | `mcp-server` and `mcp-server-selftest` are deployed outside the repo; the in-memory limiter is per instance. | Owner deletes the two functions; adds a Vercel WAF rule on `/mcp` (about 60 per minute per IP). | Smaller attack surface; protects the free tier. |
| **Honest empty results in MCP** | S | "Shadowing in Dallas" returns `{"results":[]}` because only 5 of 85 shadowing pages have a status. A model reading that tells the student nothing exists. | When a filtered search is empty, return a short plain-data note (`reason: no_checked_matches`, count of unchecked facilities in the area) and the nearest general-volunteer results. | Fewer wrong "no opportunities" answers in Claude and ChatGPT. |
| **Stale-wording rules** | S | A pandemic-era "roles suspended" notice produces a high-confidence closed. | Query the 126 closed pages' evidence, list the ones mentioning pandemic or "team members and patients", add a rule plus golden cases, bump `CLASSIFIER_VERSION`. | Fewer false closed. |
| **Review the 49 conflicts and the 126 closed pages once** | S | They are the cases the classifier already doubts. | Export to a sheet, resolve by hand with `manual_lock` where the page is clear. | Training data for later (golden set grows by about 175 labelled pages). |
| **Crawl what students ask about (`crawl_priority_requests()` hook)** | S | "Ask us to check" (live, 2026-12) checks the listing the student is looking at, but listings with no stored page, requests the live caps turned away, and checks the pause switch queued all land in `status_check_requests`. Nothing reads that queue yet, so those students wait for the normal schedule. | In the crawler, call `select * from public.crawl_priority_requests(50, 60)` (service role; returns `opportunity_id, slug, requests, last_requested_at`, most requested first, only unhandled requests from the last 60 days) before choosing due pages: crawl those listings' stored pages first, and run discovery for the ones with no page. After a listing is checked or discovery finds nothing, call `public.crawl_requests_mark_handled(array_of_opportunity_ids)`. The admin Tools tab already lists the top requested places. | Student-driven crawl order; "Requested. We'll check their site in the next few days" becomes true. |
| **Weekly health digest** | S | One place to see freshness, errors, blocked hosts, review queue size. | A scheduled SQL query that posts to the issue or emails the owner (counters only). | Early warning before users notice. |

## Next (one to three months)

| Idea | Effort | Why it matters | First step | Unlocks |
|---|---|---|---|---|
| **Change detection and cheaper rechecks** | S to M | ETag and Last-Modified are already sent; the content hash already skips reclassifying. The remaining win is skipping fetches for pages that never change. | Count how many pages returned 304 or the same hash twice in a row (data exists in `page_checks` and `pages`); move those to tier 4 automatically. | More pages per run inside the same budget. |
| **Freshness tiers by student interest** | M | Today tiers depend on status and page kind. A place three students saved should be checked more often than a rural hospice nobody viewed. | Add `crawl.page_priority` (page_id, score) fed weekly from saved places and views near active students (aggregate counts only); `duePages` orders by tier then score. | Students see fresher answers where it matters; MCP "near me" is sharper. |
| **Structured extraction** | M to L | A status alone is thin. Students ask: minimum age, hours per week, required commitment, TB test, background check, deadline, next opening, contact. Some exist already (`requirements`, `min_age`). | Take the 250 golden pages, label four fields (commitment, deadline, contact email, orientation date), extend `classify/requirements.ts` with rules, report precision per field in the eval. Ship a field only when precision is at least 95%. | Filters in MCP (age, commitment, type); richer listing pages; accurate calendar entries. |
| **Confidence and "last seen accepting"** | S to M | A listing that said accepting three weeks ago and now says unknown is different from one that never said anything. | Add `last_accepting_on` to `crawl.pages` (set when a check yields accepting), expose in the RPC; MCP says "last seen accepting on DATE". | Honest freshness language; better alerts. |
| **Deadline and opening alerts for the notification emails** | M | The email system exists; alerts are its most useful payload. | Define events: opening within 7 days, deadline within 7 days, status changed to accepting on a saved place. Read from `directory.status_history_v` once a day; send through the existing sender with preferences and unsubscribe. | Students act in time. Needs only reads and email rows, little database load. |
| **Student-reported corrections feeding the classifier** | M | Students will find wrong statuses first. | A "this is wrong" button writing to a small `crawl.corrections` table (page, claimed status, optional note, user hash). Corrections queue for review; confirmed ones become golden-set rows and, if verified, a `manual_lock`. | A growing labelled set from real mistakes; trust signal. |
| **Coverage growth: find pages for listings without a URL** | M | 10,925 listings have no website; 2,215 systems found no volunteer page; 2,671 are blocked. | Start with listings that have a website but no page: try the `/volunteer`-style probes against each listing's own host (currently only the system's main host). For listings with no website, use the one-time lookup from the existing `find-missing-links` function, offline, results reviewed before import. | Directly raises the 19% checked figure. |
| **Handle robots-blocked systems respectfully** | S | 2,671 systems are blocked. Do not work around it. | Keep the block; for the top 50 by member count, email the facility's volunteer coordinator asking to allow `ClinicalHoursBot` or to share a status feed; list them as "status from the facility" if they reply. | Partner hospitals instead of scraping gray areas. |
| **Dedupe and merge signals** | S to M | Duplicate listings split students' saved places and statuses. The merge tooling exists (`directory.suppressions`). | Weekly report of listings sharing a phone or normalized address within 0.3 miles and similar names; a human confirms. | Cleaner counts in MCP stats. |
| **Shadowing-specific sources** | M | Shadowing is a top student need and has the thinnest data (85 pages, 5 known). Programs often sit on department or physician-group pages, not the volunteer page. | Add probe paths (`/shadowing`, `/observership`, `/premed`, `/pre-health`), search sitemaps for those words, add 30 labelled shadowing pages to the golden set. | A real answer to "shadowing near me". |
| **MCP additions: filters** | S to M | Models ask for age, program type and time commitment. `max_min_age` and `programs` exist; commitment does not. | After structured extraction, add `max_hours_per_week` and `requires` filters to `mcp_search_opportunities`; update `contract.test.ts` and fixtures in the same pull request. | Better ranked answers; fewer follow-up questions. |
| **MCP: "what changed near me this week"** | S | Cheap, high-value, uses data we already store (`status_history_v`). | New read-only tool `list_recent_changes(state or zip, days)`; one RPC, cached 10 min. | A reason to come back; feeds the alert emails. |
| **MCP: per-result citations and checked dates** | S | Already carries `checked_on`, `source_url` per program and evidence quote. Make the citation uniform. | Add a `citation` object (`url`, `checked_on`, `quote`) to every result; keep `evidence` as is. | Assistants can cite the facility's own page. |
| **MCP usage analytics** | S | `onCall` hook and log lines exist, but nothing aggregates them. Know which queries return nothing. | Count calls by tool, state, empty-result rate from Vercel logs weekly (no user identifiers, query text capped at 80 chars already). | Prioritizes coverage by demand. |
| **Evals growth** | M | The golden set is 250 pages, recall is low for rolling (36%). | Add 100 pages per quarter, stratified by system and by errors seen in production; track precision and recall per status in CI as a printed table, gate precision at 0.95 where fixtures exist. | Safe classifier changes; a number to show hospitals. |

## Later (three months and beyond)

| Idea | Effort | Why it matters | First step | Unlocks |
|---|---|---|---|---|
| **Saved-places MCP tools with auth** | L | The connector could say "your three saved hospitals changed". Needs sign-in. | Spec OAuth for the connector (read-only scope, per-user token), then `list_saved_places` and `list_my_alerts` over the existing tables with row-level security. | Personalized answers in Claude and ChatGPT. |
| **Rendered pages (JavaScript sites)** | L | Some volunteer pages load their content with scripts; the crawler reads raw HTML only and sees "no signal". | Measure: sample 100 unknown pages, count how many have almost no text. Only if over 15%, add a headless fetch for those hosts on a separate runner, still obeying robots and delay. | Coverage on larger systems. |
| **Hospital-owned status (partner feed)** | M to L | A hospital telling us its status beats any classifier. The `hospital_partner` source and tier exist. | A simple signed-link page where a coordinator sets status and dates; shows as `verified_partner`. | Highest-trust data; a reason for hospitals to engage. |
| **Optional language-model classifier for hard cases** | L | Only after the rules plateau. No LLM today by design. | Run an offline comparison on the golden set; use only for pages the rules mark unknown with volunteer cues, and keep the output behind the same quote check and review queue. | Recall on prose-heavy pages. Cost and injection risk need a deliberate decision. |
| **Registry publication and discoverability** | S | `server.json` is ready. | Publish to the MCP registry when the contract is stable and the rate limit is in place. | Distribution. |
| **Public status page for data freshness** | S to M | Hospitals and students can see how fresh the data is. | A page rendering `get_directory_stats` plus last crawl date. | Trust; fewer support questions. |

## Cost and limits plan

- Today: free tier, database about 232 MB of 500 MB, crawl tables about 11 MB, `entries_mv` 25 MB. The crawler's steady-state writes are small (a check row only on change). The main load risk is traffic to the MCP and search, not the crawler.
- Keep on the free tier while: database under 400 MB, the MCP has a WAF rate limit, the crawl stays at 700 pages a day or less, and pg_cron refresh stays at 4 to 6 s.
- Move to Pro when any of these happens: database above 400 MB (raw page storage, history, or an events table would do it); more than a few thousand MCP calls a day; the need for daily backups or point-in-time recovery for student data; a second heavy scheduled job. Pro also removes inactivity pausing.
- Never store page bodies in the database. If bodies are needed for evals, keep a small private bucket of the labelled pages only.
- Every new write path gets a daily row estimate and a retention rule before it ships.

## Monitoring and alerting

1. Failure issue (done) and heartbeat (Now).
2. Weekly digest: runs, errors, blocked hosts, checked share, review queue, database size.
3. Alert thresholds worth setting: no finished run for 36 h; errors over 25% of due pages; checked-in-30-days share dropping by 5 points; database over 400 MB; refresh job failing twice.
4. Keep `MCP_KILL_SWITCH` as the first response to any overload; test it quarterly.

## Legal and politeness posture

- Keep: a User-Agent that names the bot and a contact; robots.txt and crawl-delay honored at every hop; one request in flight per host with a gap; a 30-day block after repeated 403, 429 or 5xx; no browser spoofing, no WAF evasion.
- Publish a short `/bot` page (the User-Agent already links to it) saying what is collected (one public page per hospital system), why, how often, and how to opt out; reply to opt-outs within two business days and add the host to a block list.
- Store only what the product needs: status, dates, a quote of at most 200 characters from the page, the page URL. Not page bodies, not personal data. Quotes are short and attributed through the source link.
- Treat hospital page text as untrusted: the injection guard and plain-data MCP output stay, and any new field added to MCP output goes through the same allowlist and a test.
- Terms of use of individual sites are not reviewed one by one; the robots rule is the operating line. If a hospital asks to be removed, remove it.
- Use a role address for the contact (not a personal email) before the crawler grows.
