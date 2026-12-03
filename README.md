# ClinicalHours

Summary:
1. ClinicalHours is a free directory of US hospitals, clinics and hospices for clinical volunteering and shadowing, plus an hours tracker and journal for pre-health students.
2. Live site: https://www.clinicalhours.org. A read-only MCP connector is at `/mcp`.
3. Stack: Vite, React, TypeScript, Supabase, Vercel, a GitHub Actions crawler.
4. Agents and new developers: read `docs/HANDOFF.md` first, then `CLAUDE.md`.
5. The doc index is `docs/README.md`.

## Run it

```bash
npm install
npm run dev            # local app at http://localhost:5173
npx vitest run         # unit tests
npm run build          # production build plus SEO prerender
```

The app needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local` (see `.env.example`). Local sign-in does not work against production; verify signed-in flows on the live site with test accounts.

## Layout

- `src/`: the app (pages, components, `lib/`)
- `supabase/`: migrations (applied by hand, idempotent) and edge functions
- `crawler/`: deterministic volunteer-page crawler, run daily by `.github/workflows/crawl.yml`
- `mcp/directory-server/` and `api/mcp.ts`: the MCP connector
- `scripts/`: prerender, IndexNow, imports, security guards
- `docs/`: product decisions, research, briefs, security, crawler, MCP

## Checks

`npm run crawl:test`, `npm run mcp:test`, `npm run mcp:typecheck`, and `npx vitest run scripts/migrationPolicies.test.ts` run in CI.

## License

Proprietary and confidential. All rights reserved. See [LICENSE](LICENSE). © 2026 ClinicalHours.
