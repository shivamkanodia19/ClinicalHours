# Docs index

Summary:
1. Start with `HANDOFF.md`. It is the entry point and is kept current.
2. `briefs/` holds one self-contained brief per next task.
3. Current docs are marked **current**. Everything marked **historical** records a past decision or test and may be out of date.
4. Dates come from the file name or its own header. Add new docs here when you create them.
5. Doc folders: product, research, briefs, security, crawler, seo, mcp, directory.

## Entry points (current)

- `HANDOFF.md` (2026-12-02): state, architecture, owner to-do, how to start an agent session.
- `NEXT-AGENT.md` (2026-12-03): close-out steps for the December 2026 build session; historical once those steps are done.
- `../CLAUDE.md`: standing rules for agents in this repo.

## briefs/ (current, 2026-12-02)

- `briefs/aeo-investigation.md`: why AI assistants stopped citing us; light diagnosis and plan.
- `briefs/email-go-live.md`: Resend setup, test, announcement, schedules.
- `briefs/directory-coverage.md`: raise the share of listings with a true status.
- `briefs/retention-loop.md`: ideas to bring students back.
- `briefs/admin-and-analytics.md`: admin gaps and measurement fixes.
- `briefs/tech-debt-and-cleanup.md`: dormant code, branches, worktrees, dependencies.
- `briefs/security-follow-ups.md`: what remains after the security review.

## product/

- `product/2026-12-stickiness-decisions.md` (2026-12-02, current): strategy; seekers versus doers.
- `product/2026-12-account-wall.md` (2026-12, current): the intent-based sign-up gate and why not a hard wall.
- `product/2026-12-email-plan.md` (2026-12-01, current): email provider, DNS, consent, warm-up.
- `product/2026-12-email-status.md` (2026-12-06, current): what has been sent, delivery tracking, daily budget, owner steps.
- `product/2026-12-usage-analysis.md` (2026-12-02, current until refreshed): what students actually do.
- `product/2026-12-user-flows.md` (2026-12, draft): when to ask for verification and profile data.

## crawler/ and directory/

- `crawler/status-2026-12.md` (2026-12-02, current): crawler and MCP status, accuracy pass.
- `crawler/future-scope.md` (2026-12-02, current): ideas by horizon.
- `directory/taxonomy.md`, `read-api.md`, `classifier-eval.md`, `link-verification.md`, `expansion.md`, `mcp-usage-logs.md`, `security-and-load.md` (2026-12, current reference for the directory pipeline).

## security/

- `security/2026-12-security-review.md` (2026-12-02, current): findings and remediation table.
- `audit-auth-2026-03-06.md` (historical): older auth audit.

## seo/

- `seo/aeo-diagnosis-2026-12-02.md` (2026-12-02, current): AEO first pass. AI crawlers are not blocked, Bing has new pages, Brave has only the old apex home page.
- `seo/aeo-prompts.md` (2026-12-02, current): the 20-prompt weekly AEO tracking set.
- `seo/2026-12-acquisition-and-search-plan.md` (2026-12-06, current): where sign-ups come from (mostly direct and Bing), and the plan for broad searches like "shadowing hours" and AI Overviews.
- `seo/2026-12-seo-strategy.md` (2026-12-02, current): Google SEO strategy and on-page changes (#87). Owned with the outside SEO person.

## mcp/ and aeo

- `mcp/spec-2026-07-28-review.md` (2026-12-02, current): MCP spec review.
- `aeo.md` (2026-12, current): AEO runbook, IndexNow, registry, Bing and Brave.

## research/ (all historical: usability tests with AI personas)

- `research/2026-12-reliability-audit.md` (2026-12-02, current): six-lens reliability audit and its eight fix batches (#93 to #100).
- `research/2026-12-persona-usability.md` (round 1) and `...-round2.md` to `...-round6.md` (2026-12-01 to 12-02). Round 7 (`...-round7.md`) arrives with PR #90. It recommends stopping open-ended persona rounds.

## Older and background (historical)

- `handoff-2026-06-01.md`: previous agent handoff, superseded by `HANDOFF.md`.
- `clinicalhours-prd.md`: original product requirements.
- `email-templates.md`: older template catalog (the current email code is in `supabase/functions/_shared/email/`).
- `CALENDLY_SETUP.md`, `CRON_CLEANUP_UNVERIFIED_USERS.md`: setup notes for older features.
- `marketing/2026-12-campus-outreach-kit.md` (2026-12-06, current): club and community outreach templates, school priority list, UTM tag rules, send log.
- `marketing/tiktok-pages.md`: marketing pages note.
- `revamp/`: design system and tracking notes from the 2026-11-30 revamp (`design-system.md`, `ui-direction-paper-ledger.md`, `tracking.md`, `feature-ideas.md`, `media-credits.md`, and audit JSON files).
- `plans/` (2026-02 and 2026-03): hospital and partner-clinic designs. The partner model was dropped.
- `superpowers/` (plans and specs, 2026-03 to 2026-12): agent-written specs. `superpowers/specs/2026-12-01-student-revamp-design.md` is the student revamp design.
- `archive/`: old Lovable prompts and migration guides.
