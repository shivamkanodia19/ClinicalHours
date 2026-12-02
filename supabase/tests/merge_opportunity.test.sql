-- pgTAP tests for merge_opportunity() and the BEFORE DELETE student-data trigger (migration 20261212000100).
-- Run against the live project once the migration is applied (everything is rolled back, nothing persists):
--   supabase db query --linked --project-ref txtzthvqbmcfciujrbpk -f supabase/tests/merge_opportunity.test.sql
-- or locally: supabase test db
-- Uses two existing auth users as owners of throwaway rows; all changes end in ROLLBACK.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT * FROM no_plan();

-- fixed ids so the privilege checks below can use literals after switching role
INSERT INTO public.opportunities (id, name, location, type, hours_required, acceptance_likelihood) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'ZZ Merge Keep',   'Testville, TX', 'hospital', 'Varies', 'medium'),
  ('00000000-0000-4000-8000-0000000000b2', 'ZZ Merge Remove', 'Testville, TX', 'hospital', 'Varies', 'medium'),
  ('00000000-0000-4000-8000-0000000000c3', 'ZZ Plain Delete', 'Testville, TX', 'hospital', 'Varies', 'medium');

CREATE TEMP TABLE u AS SELECT id, row_number() OVER (ORDER BY created_at) n FROM auth.users ORDER BY created_at LIMIT 2;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- u1 saved both A and B; u2 saved only B and C
INSERT INTO public.saved_opportunities (user_id, opportunity_id, notes, status, applied, applied_on, deadline)
SELECT (SELECT id FROM u WHERE n = 1), '00000000-0000-4000-8000-0000000000a1', 'note-a', 'Saved', false, NULL, NULL;
INSERT INTO public.saved_opportunities (user_id, opportunity_id, notes, status, applied, applied_on, deadline)
SELECT (SELECT id FROM u WHERE n = 1), '00000000-0000-4000-8000-0000000000b2', 'note-b', 'Applied', true, DATE '2026-05-01', DATE '2026-06-01';
INSERT INTO public.saved_opportunities (user_id, opportunity_id, notes, status)
SELECT (SELECT id FROM u WHERE n = 2), '00000000-0000-4000-8000-0000000000b2', 'note-x', 'Saved';
INSERT INTO public.saved_opportunities (user_id, opportunity_id, notes, status, contact_name, contact_email)
SELECT (SELECT id FROM u WHERE n = 2), '00000000-0000-4000-8000-0000000000c3', 'note-c', 'Interview', 'Pat', 'pat@example.org';
INSERT INTO public.experience_entries (user_id, opportunity_id, hours, entry_date)
SELECT (SELECT id FROM u WHERE n = 1), '00000000-0000-4000-8000-0000000000b2', 3, CURRENT_DATE;
INSERT INTO public.experience_entries (user_id, opportunity_id, hours, entry_date)
SELECT (SELECT id FROM u WHERE n = 2), '00000000-0000-4000-8000-0000000000c3', 2, CURRENT_DATE;

-- ===================================================================== privileges
SELECT ok(NOT has_function_privilege('anon', 'public.merge_opportunity(uuid,uuid)', 'EXECUTE'), 'anon cannot EXECUTE merge_opportunity');
SELECT ok(NOT has_function_privilege('authenticated', 'public.merge_opportunity(uuid,uuid)', 'EXECUTE'), 'authenticated cannot EXECUTE merge_opportunity');
SELECT ok(has_function_privilege('service_role', 'public.merge_opportunity(uuid,uuid)', 'EXECUTE'), 'service_role can EXECUTE merge_opportunity');
SELECT ok(NOT has_function_privilege('anon', 'public.admin_opportunity_student_impact(uuid[])', 'EXECUTE'), 'anon cannot EXECUTE impact count');

-- ===================================================================== impact count
SELECT is(public.admin_opportunity_student_impact(ARRAY['00000000-0000-4000-8000-0000000000b2']::uuid[]),
          '{"saved_places": 2, "hour_entries": 1, "students": 2}'::jsonb, 'impact count for B: 2 saved, 1 hour entry, 2 students');

-- ===================================================================== merge B into A
CREATE TEMP TABLE res AS SELECT public.merge_opportunity('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b2') j;
SELECT is((SELECT (j->>'saved_places')::int FROM res), 2, 'merge reports 2 saved places moved/merged');
SELECT is((SELECT (j->>'hour_entries')::int FROM res), 1, 'merge reports 1 hour entry moved');
SELECT is((SELECT count(*)::int FROM public.saved_opportunities WHERE opportunity_id = '00000000-0000-4000-8000-0000000000b2'), 0, 'no saved rows left on B');
SELECT is((SELECT count(*)::int FROM public.saved_opportunities WHERE opportunity_id = '00000000-0000-4000-8000-0000000000a1'), 2, 'A has one saved row per student');
SELECT is((SELECT status FROM public.saved_opportunities WHERE opportunity_id = '00000000-0000-4000-8000-0000000000a1' AND user_id = (SELECT id FROM u WHERE n = 1)),
          'Applied', 'u1 duplicate: more advanced status wins');
SELECT is((SELECT notes FROM public.saved_opportunities WHERE opportunity_id = '00000000-0000-4000-8000-0000000000a1' AND user_id = (SELECT id FROM u WHERE n = 1)),
          E'note-a\n\nnote-b', 'u1 duplicate: notes appended');
SELECT ok((SELECT applied AND applied_on = DATE '2026-05-01' AND deadline = DATE '2026-06-01' FROM public.saved_opportunities
            WHERE opportunity_id = '00000000-0000-4000-8000-0000000000a1' AND user_id = (SELECT id FROM u WHERE n = 1)), 'u1 duplicate: flags and dates carried over');
SELECT is((SELECT notes FROM public.saved_opportunities WHERE opportunity_id = '00000000-0000-4000-8000-0000000000a1' AND user_id = (SELECT id FROM u WHERE n = 2)),
          'note-x', 'u2 row simply repointed');
SELECT is((SELECT opportunity_id FROM public.experience_entries WHERE user_id = (SELECT id FROM u WHERE n = 1) AND hours = 3 ORDER BY created_at DESC LIMIT 1),
          '00000000-0000-4000-8000-0000000000a1'::uuid, 'hour entry repointed to A');

DELETE FROM public.opportunities WHERE id = '00000000-0000-4000-8000-0000000000b2';
SELECT is((SELECT count(*)::int FROM public.tracker_items WHERE notes LIKE '%ZZ Merge%' OR organization_name = 'ZZ Merge Remove'), 0, 'deleting an already-merged listing creates no tracker rows');
SELECT is((SELECT count(*)::int FROM public.saved_opportunities WHERE opportunity_id = '00000000-0000-4000-8000-0000000000a1'), 2, 'merged saved rows survive deleting B');

-- ===================================================================== plain delete of C (no merge): trigger preserves data
DELETE FROM public.opportunities WHERE id = '00000000-0000-4000-8000-0000000000c3';
SELECT is((SELECT count(*)::int FROM public.tracker_items WHERE user_id = (SELECT id FROM u WHERE n = 2) AND organization_name = 'ZZ Plain Delete'), 1,
          'saved place became a tracker item');
SELECT ok((SELECT status = 'Interview' AND location = 'Testville, TX' AND contact_name = 'Pat' AND contact_email = 'pat@example.org' AND notes LIKE 'note-c%'
             FROM public.tracker_items WHERE user_id = (SELECT id FROM u WHERE n = 2) AND organization_name = 'ZZ Plain Delete'),
          'tracker item carries status, location, contact fields, notes');
SELECT is((SELECT count(*)::int FROM public.saved_opportunities WHERE opportunity_id = '00000000-0000-4000-8000-0000000000c3'), 0, 'saved row is gone after the delete');
SELECT is((SELECT custom_organization_name FROM public.experience_entries WHERE user_id = (SELECT id FROM u WHERE n = 2) AND hours = 2 ORDER BY created_at DESC LIMIT 1),
          'ZZ Plain Delete', 'hour entry survives with the organization name');
SELECT ok((SELECT opportunity_id IS NULL FROM public.experience_entries WHERE user_id = (SELECT id FROM u WHERE n = 2) AND hours = 2 AND custom_organization_name = 'ZZ Plain Delete' LIMIT 1),
          'hour entry opportunity_id is nulled, not cascaded');

-- ===================================================================== a non-admin caller is rejected
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000dead"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.merge_opportunity('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b2')$$, '42501', NULL, 'authenticated cannot call merge_opportunity');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
