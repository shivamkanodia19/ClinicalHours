-- pgTAP tests for recurring shifts (migration 20261214000200): table shape, constraints, owner-only RLS.
-- Run against the live project once the migration is applied (everything is rolled back, nothing persists):
--   supabase db query --linked --project-ref txtzthvqbmcfciujrbpk -f supabase/tests/shift_schedules.test.sql
-- or locally: supabase test db
-- All rows are created inside the transaction and end in ROLLBACK. Two existing profiles are used as the two students.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT * FROM no_plan();
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ===================================================================== shape
SELECT has_table('public', 'shift_schedules', 'shift_schedules exists');
SELECT has_table('public', 'shift_skips', 'shift_skips exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.shift_schedules'::regclass), 'RLS is on for shift_schedules');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.shift_skips'::regclass), 'RLS is on for shift_skips');
SELECT is((SELECT confdeltype::text FROM pg_constraint WHERE conrelid = 'public.shift_schedules'::regclass AND confrelid = 'public.profiles'::regclass), 'c', 'deleting a profile deletes its schedules');
SELECT is((SELECT confdeltype::text FROM pg_constraint WHERE conrelid = 'public.shift_schedules'::regclass AND confrelid = 'public.opportunities'::regclass), 'n', 'deleting an opportunity keeps the schedule (opportunity_id set null)');
SELECT is((SELECT confdeltype::text FROM pg_constraint WHERE conrelid = 'public.shift_skips'::regclass AND confrelid = 'public.shift_schedules'::regclass), 'c', 'deleting a schedule deletes its skips');
SELECT col_is_pk('public', 'shift_skips', ARRAY['schedule_id', 'shift_date'], 'skips are keyed by schedule and date');
SELECT ok(NOT has_table_privilege('anon', 'public.shift_schedules', 'SELECT'), 'anon cannot read schedules');
SELECT ok(NOT has_table_privilege('anon', 'public.shift_skips', 'SELECT'), 'anon cannot read skips');

-- ===================================================================== fixtures
-- Rows touched by a write, counted as the calling role (so RLS applies). Data-modifying CTEs must be top level, hence EXECUTE.
CREATE FUNCTION pg_temp.rows_changed(q text) RETURNS int LANGUAGE plpgsql AS $f$
DECLARE n int;
BEGIN
  EXECUTE 'WITH x AS (' || q || ' RETURNING 1) SELECT count(*)::int FROM x' INTO n;
  RETURN n;
END $f$;
CREATE TEMP TABLE stu AS SELECT id, row_number() OVER (ORDER BY id) n FROM (SELECT id FROM public.profiles ORDER BY id LIMIT 2) p;
SELECT ok((SELECT count(*) FROM stu) = 2, 'fixtures: two profiles');
GRANT SELECT ON stu TO authenticated;

-- ===================================================================== student A (owner)
SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', (SELECT id FROM stu WHERE n = 1))::text, true);
SET LOCAL ROLE authenticated;

SELECT lives_ok($$INSERT INTO public.shift_schedules (user_id, organization_name, weekday, hours, starts_on)
                  VALUES ((SELECT id FROM stu WHERE n = 1), 'Mercy Hospital', 2, 4, '2026-12-01')$$, 'A creates a schedule');
SELECT is((SELECT count(*)::int FROM public.shift_schedules), 1, 'A sees one schedule');
SELECT is((SELECT paused FROM public.shift_schedules), false, 'paused defaults to false');
SELECT is((SELECT activity_type FROM public.shift_schedules), 'clinical_volunteering', 'activity_type has a default');
SELECT lives_ok($$UPDATE public.shift_schedules SET paused = true, care_level = 'pce', start_time = '16:00', ends_on = '2027-03-01'$$, 'A edits own schedule');

SELECT throws_ok($$INSERT INTO public.shift_schedules (user_id, organization_name, weekday, hours) VALUES ((SELECT id FROM stu WHERE n = 2), 'Elsewhere', 1, 2)$$, '42501', NULL, 'A cannot create a schedule for B');
SELECT throws_ok($$INSERT INTO public.shift_schedules (user_id, organization_name, weekday, hours) VALUES ((SELECT id FROM stu WHERE n = 1), 'X', 2, 0)$$, '23514', NULL, 'hours must be above 0');
SELECT throws_ok($$INSERT INTO public.shift_schedules (user_id, organization_name, weekday, hours) VALUES ((SELECT id FROM stu WHERE n = 1), 'X', 2, 24.5)$$, '23514', NULL, 'hours cannot exceed 24');
SELECT lives_ok($$INSERT INTO public.shift_schedules (user_id, organization_name, weekday, hours) VALUES ((SELECT id FROM stu WHERE n = 1), 'Day long', 6, 24)$$, '24 hours is allowed');
SELECT throws_ok($$INSERT INTO public.shift_schedules (user_id, organization_name, weekday, hours) VALUES ((SELECT id FROM stu WHERE n = 1), 'X', 7, 2)$$, '23514', NULL, 'weekday must be 0 to 6');
SELECT throws_ok($$INSERT INTO public.shift_schedules (user_id, organization_name, weekday, hours) VALUES ((SELECT id FROM stu WHERE n = 1), 'X', -1, 2)$$, '23514', NULL, 'weekday cannot be negative');
SELECT throws_ok($$INSERT INTO public.shift_schedules (user_id, organization_name, weekday, hours) VALUES ((SELECT id FROM stu WHERE n = 1), '   ', 2, 2)$$, '23514', NULL, 'place cannot be blank');
SELECT throws_ok($$INSERT INTO public.shift_schedules (user_id, organization_name, weekday, hours, care_level) VALUES ((SELECT id FROM stu WHERE n = 1), 'X', 2, 2, 'icu')$$, '23514', NULL, 'care_level must be pce or hce');
SELECT throws_ok($$INSERT INTO public.shift_schedules (user_id, organization_name, weekday, hours, starts_on, ends_on) VALUES ((SELECT id FROM stu WHERE n = 1), 'X', 2, 2, '2026-12-10', '2026-12-01')$$, '23514', NULL, 'ends_on cannot be before starts_on');

SELECT lives_ok($$INSERT INTO public.shift_skips (schedule_id, shift_date) SELECT id, '2026-12-08' FROM public.shift_schedules WHERE organization_name = 'Mercy Hospital'$$, 'A skips one date');
SELECT throws_ok($$INSERT INTO public.shift_skips (schedule_id, shift_date) SELECT id, '2026-12-08' FROM public.shift_schedules WHERE organization_name = 'Mercy Hospital'$$, '23505', NULL, 'the same skip twice is a duplicate');
SELECT is((SELECT count(*)::int FROM public.shift_skips), 1, 'A sees one skip');
RESET ROLE;

-- the ids student B will try to reach
CREATE TEMP TABLE a_rows AS SELECT id FROM public.shift_schedules WHERE organization_name = 'Mercy Hospital';
GRANT SELECT ON a_rows TO authenticated, anon;

-- ===================================================================== student B (someone else)
SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', (SELECT id FROM stu WHERE n = 2))::text, true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.shift_schedules), 0, 'B sees none of A''s schedules');
SELECT is((SELECT count(*)::int FROM public.shift_skips), 0, 'B sees none of A''s skips');
SELECT is(pg_temp.rows_changed($$UPDATE public.shift_schedules SET hours = 1 WHERE id IN (SELECT id FROM a_rows)$$), 0, 'B cannot edit A''s schedule');
SELECT is(pg_temp.rows_changed($$DELETE FROM public.shift_schedules WHERE id IN (SELECT id FROM a_rows)$$), 0, 'B cannot delete A''s schedule');
SELECT is(pg_temp.rows_changed($$DELETE FROM public.shift_skips$$), 0, 'B cannot delete A''s skips');
SELECT throws_ok($$INSERT INTO public.shift_skips (schedule_id, shift_date) SELECT id, '2026-12-15' FROM a_rows$$, '42501', NULL, 'B cannot skip a date on A''s schedule');
RESET ROLE;

-- ===================================================================== A again: nothing changed, then cleanup rules
SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', (SELECT id FROM stu WHERE n = 1))::text, true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT hours FROM public.shift_schedules WHERE organization_name = 'Mercy Hospital'), 4.00::numeric, 'A''s schedule is untouched');
SELECT is((SELECT count(*)::int FROM public.shift_skips), 1, 'A''s skip is untouched');
SELECT lives_ok($$DELETE FROM public.shift_skips$$, 'A can undo a skip');
RESET ROLE;

-- anon sees and writes nothing
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT count(*) FROM public.shift_schedules$$, '42501', NULL, 'anon is refused');
SELECT throws_ok($$INSERT INTO public.shift_skips (schedule_id, shift_date) SELECT id, '2026-12-22' FROM a_rows$$, '42501', NULL, 'anon cannot write skips');
RESET ROLE;

-- deleting a schedule takes its skips with it
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
INSERT INTO public.shift_skips (schedule_id, shift_date) SELECT id, '2026-12-29' FROM a_rows;
DELETE FROM public.shift_schedules WHERE id IN (SELECT id FROM a_rows);
SELECT is((SELECT count(*)::int FROM public.shift_skips WHERE schedule_id IN (SELECT id FROM a_rows)), 0, 'skips are deleted with their schedule');

SELECT * FROM finish();
ROLLBACK;
