# Plan: ClinicalHours Directory MCP (V1)

Spec: spec/SPEC-directory-mcp.md (decisions recorded 2026-12-01). Branch: feat/directory-mcp.
Contact on all listings/packages: shivamkanodia77@gmail.com.

## Build order and checkpoints
1. directory-taxonomy (2.1): enums + additive columns, federal imports (CMS hospitals, CMS hospices, HRSA sites, VA facilities), deterministic category/state normalization, `effective_status()`.
   - Checkpoint: category counts reconcile; 200-row random sample hand-checked >= 95% correct category; state_code coverage >= 98%.
2. In parallel after 1:
   - golden set (2.2): 250 real pages saved as fixtures, agent pre-labeled with evidence; owner spot-checks 50.
   - crawler core (2.2): fetch/robots/conditional GET/extract/discover/classify/fanout + crawl schema; vitest.
   - public-directory-api (2.3): `directory` schema materialized view + 4 capped SECURITY DEFINER RPCs; SQL tests.
   - Checkpoint: RPC contract tests green; crawler unit tests green.
3. In parallel after 2:
   - directory-mcp-server (2.4): /mcp on Vercel, 4 read-only tools, zod schemas, cache, rate limit, kill switch.
   - classifier tuning: precision on golden set >= 0.95 for `accepting`/`opening_soon`/`closed`, else those cases fall to `unknown`.
4. mcp-observability (2.5) + .github/workflows/crawl.yml + bootstrap crawl on a capped sample, then full run.
5. Hard test: MCP contract tests, eval prompt bank (40 student questions), load test, stale-data guards, security review.
6. store-submission (2.6): /connect page, privacy/terms updates, icon, listing copy, private beta via custom connector.

## Guardrails
- DB changes: additive only (new schemas/tables/columns/functions), one transaction per migration, recorded in supabase_migrations; no drops, no edits to existing policies, no deletes of existing rows.
- No service-role key in the MCP path. No LLM or paid API calls in the crawler or request path.
- Nothing merges to main or deploys to production without owner approval; preview deploys only.
