# Student revamp: journal, tracker, frictionless profile, admin visibility

Approved by owner 2026-12-01.

## Why
Applying through ClinicalHours is gone (the directory MCP work now owns "where can I apply"). Students need a reason to return weekly and to give us their profile. Today: 1,074 accounts, 86 hour entries ever, 185 with school, 233 with resume. The record a student builds from freshman year to AMCAS is the thing nobody else owns; make ClinicalHours that record.

## Goals
1. Remove BCS-specific promotion and the in-site apply flow from the student UI.
2. Google sign-in drops the student straight on the dashboard. Name + email from Google is all that's required. One optional, dismissible "When are you applying?" chip on the dashboard (never a gate).
3. Profile fields edit inline and autosave (school autocomplete, grad-year chips, application cycle, resume drag-drop). Value exchange shown next to each ask:
   - School/city: "Openings near you" (live status from the directory RPC `mcp_search_opportunities`).
   - Grad year: class-year hours benchmark (`student_hours_benchmark()`; hidden when cohort < 10).
   - Everything: "Application kit", a printable one-page summary of hours, experiences, supervisor contacts and Most Meaningful journal entries.
4. Journal as a top-level page and nav item: write with prompts, link to a site, tags, AMCAS counters (700 / 1325), Most Meaningful flag (max 3). Import: paste (split by date headers), .txt/.md, .docx, .csv. Export: CSV, Markdown, .docx, AMCAS plain text (copy), print/PDF.
5. Tracker replaces /my-applications: editable spreadsheet grid. Rows = saved ClinicalHours sites (`saved_opportunities`) + the student's own clinics (`tracker_items`). Columns: site, role, status, applied, deadline, follow-up, contact, hours, notes, and live "applications" status for directory sites. Add row, inline edit, sort, filter, CSV import/export.
6. Admin: student detail shows journal, tracker, profile completeness and feature activity, plus a read-only "View as student" dashboard clone (`admin_get_student_workspace`). New Email page: audience filters, preview, test send to self, send, history (`admin_email_sends`), unsubscribe link in every email (`email_unsubscribe` + `/unsubscribe` page).
7. Every new student action is tracked via `trackFeature(feature, action, props)` (sent as `tool_used`).

## Non-goals
- Hospital-side code, the BCS Gmail autoresponder function and BCS DB rows stay (hospital dashboard; deleting them is a separate decision).
- No OAuth integrations (Google Drive/Notion API). Plain files only.
- No resume parsing in this pass.
- No production deploy or edge-function deploy without owner approval.

## Anti-goals
- Empty space: no large empty cards; empty states are one compact line with an action.
- Gating: never block the dashboard behind profile questions.
- Tracking free text: never send journal/notes text in analytics events.

## Constraints
- DB changes additive only (applied: migration `20261206000100_student_revamp.sql`).
- Existing stack only: React 18, Vite, Tailwind, shadcn/ui, Supabase, papaparse. New deps allowed: `mammoth` (docx import, lazy), `docx` (docx export, lazy).
- Mass email default audience: `email_opt_in = true`. "All students" option exists for account notices; every email carries an unsubscribe link.

## Approaches considered
- Journal on `experience_entries.moment` (reuse) vs new `journal_entries` table. Picked the new table: entries need title, tags, Most Meaningful, import source and can exist without hours. Existing moments are shown read-only in the journal list as "From your hours log".
- Tracker as one new table holding everything vs `saved_opportunities` + `tracker_items`. Picked the latter: existing saves keep working everywhere (dashboard kanban, opportunity dialog).
- Admin view: rebuild every widget vs clone. Doing both: data sections on the detail page + a read-only clone rendering the same student components from the workspace RPC.
