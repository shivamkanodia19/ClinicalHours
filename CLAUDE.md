# ClinicalHours: standing instructions for agents

ClinicalHours is a free directory and hours tracker for pre-health students (https://www.clinicalhours.org). Stack: Vite + React + TypeScript SPA with static prerender, Supabase (project `txtzthvqbmcfciujrbpk`), Vercel, a GitHub Actions crawler, and a read-only MCP connector.

## Start here

1. Read `docs/HANDOFF.md` first (state, architecture, owner to-do, how to start).
2. Then read the one brief in `docs/briefs/` for your task. Do only that task.
3. Doc index: `docs/README.md`.

## Commands

- `npx vitest run` (unit tests), `npm run lint` (about 44 old errors; do not add new ones), `npm run build`
- `npm run crawl:test`, `npm run mcp:test`, `npm run mcp:typecheck`
- Migration (by hand, idempotent, unique version prefix): `supabase db query --linked -f supabase/migrations/<file>.sql`
- Edge function deploy: `supabase functions deploy <name> --project-ref txtzthvqbmcfciujrbpk`
- Read-only SQL: `supabase db query --linked --project-ref txtzthvqbmcfciujrbpk "<sql>"` (keep it cheap)

## Rules

- Work in your own git worktree and your own `mktemp -d` scratch dir. One PR per area, squash merge. Do not merge without green checks.
- Do not touch `public/robots.txt`, sitemaps, canonicals or noindex rules. An outside SEO person owns them.
- Free-tier limits apply: database load, Resend 100 mail a day, crawler 700 pages a day. Never store page bodies.
- Never print, log or commit a secret. Refer to secrets by name only.
- Test DB and RLS changes as an authenticated role, not only as owner. Never trust `user_metadata` for authorization.
- Local sign-in does not work. Verify signed-in flows on the live site with test accounts (`ch-persona-N@clinicalhours-test.example`, created with the Supabase admin API and signed in by magic link; excluded from analytics). Never email them.
- A positive directory status must be defensible. If unsure, show "not confirmed yet".
- Trading, finance and unrelated tooling do not belong in this repo.
- Style: plain language, short sentences, no hype, no em dashes. Match existing code style. Smallest change that solves the problem.
- Do not delete branches, worktrees, accounts or Vercel projects. Propose it to the owner.

## Where docs go

`docs/product` (decisions, plans), `docs/research` (usability and analysis; historical once superseded), `docs/briefs` (one self-contained brief per next task), `docs/security`, `docs/crawler`, `docs/seo`, `docs/mcp`. Each doc starts with a 5-line summary and a date.

## When you ship

Update `docs/HANDOFF.md` in the same PR: current state, in flight, owner to-do, next tasks, and one changelog line ("Updated YYYY-MM-DD: ..."). Add new docs to `docs/README.md`.

`marketing/CLAUDE.md` has separate instructions for marketing copy work.
