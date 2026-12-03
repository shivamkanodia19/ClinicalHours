-- pgTAP tests for the admin student 360 RPCs (migration 20261217000100). Everything ends in ROLLBACK.
-- Run against the live project once the migration is applied:
--   supabase db query --linked --project-ref txtzthvqbmcfciujrbpk -f supabase/tests/admin_student_360.test.sql
-- To prove the migration compiles BEFORE applying it, concatenate "BEGIN;" + the migration + this file minus its first BEGIN
-- and run that (the migration is transactional, the tail ROLLBACKs).
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT * FROM no_plan();
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ===================================================================== privileges
SELECT ok(NOT has_function_privilege('anon', 'public.admin_student_profile(uuid,integer)', 'EXECUTE'), 'anon cannot run profile');
SELECT ok(NOT has_function_privilege('anon', 'public.admin_student_timeline(uuid,timestamptz,uuid,integer,text[])', 'EXECUTE'), 'anon cannot run timeline');
SELECT ok(NOT has_function_privilege('anon', 'public.admin_student_usage(uuid)', 'EXECUTE'), 'anon cannot run usage');
SELECT ok(NOT has_function_privilege('anon', 'public.admin_student_list(text,text,boolean,text,text,boolean,text,boolean,integer,integer)', 'EXECUTE'), 'anon cannot run list');
SELECT ok(NOT has_function_privilege('anon', 'public.admin_log_student_access(uuid,text)', 'EXECUTE'), 'anon cannot write the audit log');
SELECT ok(has_function_privilege('authenticated', 'public.admin_student_profile(uuid,integer)', 'EXECUTE'), 'authenticated may call (the admin guard decides)');

-- ===================================================================== fixtures
CREATE TEMP TABLE fx AS
SELECT (SELECT p.id FROM public.profiles p ORDER BY (SELECT count(*) FROM public.saved_opportunities s WHERE s.user_id = p.id) DESC, p.created_at DESC LIMIT 1) AS busy,
       (SELECT j.user_id FROM public.journal_entries j WHERE length(btrim(j.body)) > 30 LIMIT 1) AS journaler,
       (SELECT t.user_id FROM public.tracking_events t WHERE t.user_id IS NOT NULL GROUP BY t.user_id ORDER BY count(*) DESC LIMIT 1) AS chatty;
SELECT ok((SELECT busy IS NOT NULL FROM fx), 'fixture: a student exists');

-- ===================================================================== admin path
SELECT is((public.admin_student_profile((SELECT busy FROM fx))) -> 'header' ->> 'id', (SELECT busy::text FROM fx), 'profile: header id');
SELECT ok((public.admin_student_profile((SELECT busy FROM fx))) ? 'profile', 'profile: has the generic profile object');
SELECT ok(NOT ((public.admin_student_profile((SELECT busy FROM fx)))::text ~* '(encrypted_password|refresh_token|recovery_token|confirmation_token|raw_user_meta_data)'), 'profile: no auth secrets');
SELECT is(public.admin_student_profile('00000000-0000-4000-8000-00000000dead'::uuid), NULL, 'profile: unknown id -> null');
SELECT is(jsonb_typeof((public.admin_student_profile((SELECT busy FROM fx), 3)) -> 'saved'), 'array', 'profile: saved is an array');
SELECT ok(jsonb_array_length((public.admin_student_profile((SELECT busy FROM fx), 3)) -> 'saved') <= 3, 'profile: p_limit bounds the lists');

-- journal text never leaves the database
SELECT ok(
  (SELECT journaler IS NULL FROM fx) OR
  position(left((SELECT btrim(j.body) FROM public.journal_entries j WHERE j.user_id = (SELECT journaler FROM fx) AND length(btrim(j.body)) > 30 LIMIT 1), 30)
           IN (public.admin_student_profile((SELECT journaler FROM fx)))::text) = 0
  AND position(left((SELECT btrim(j.body) FROM public.journal_entries j WHERE j.user_id = (SELECT journaler FROM fx) AND length(btrim(j.body)) > 30 LIMIT 1), 30)
           IN (public.admin_student_timeline((SELECT journaler FROM fx), NULL, NULL, 200, NULL))::text) = 0,
  'journal body text is in neither the profile nor the timeline payload');
SELECT ok((SELECT journaler IS NULL FROM fx) OR NOT (public.admin_student_profile((SELECT journaler FROM fx)) -> 'journal' -> 0 ? 'body'), 'journal rows have no body key');

-- timeline: shape, paging without overlap, type filter
SELECT is(jsonb_typeof((public.admin_student_timeline((SELECT chatty FROM fx), NULL, NULL, 5, NULL)) -> 'items'), 'array', 'timeline: items array');
SELECT is(jsonb_array_length((public.admin_student_timeline((SELECT chatty FROM fx), NULL, NULL, 5, NULL)) -> 'items'), 5, 'timeline: limit honoured');
SELECT is((public.admin_student_timeline((SELECT chatty FROM fx), NULL, NULL, 5, NULL)) ->> 'has_more', 'true', 'timeline: has_more');
CREATE TEMP TABLE pg1 AS SELECT public.admin_student_timeline((SELECT chatty FROM fx), NULL, NULL, 5, NULL) AS j;
CREATE TEMP TABLE pg2 AS SELECT public.admin_student_timeline(
  (SELECT chatty FROM fx),
  ((SELECT j FROM pg1) -> 'items' -> 4 ->> 'at')::timestamptz,
  ((SELECT j FROM pg1) -> 'items' -> 4 ->> 'id')::uuid, 5, NULL) AS j;
SELECT is((SELECT count(*)::int FROM jsonb_array_elements((SELECT j FROM pg1) -> 'items') a
            JOIN jsonb_array_elements((SELECT j FROM pg2) -> 'items') b ON a ->> 'id' = b ->> 'id'), 0, 'timeline: page 2 does not repeat page 1');
SELECT ok((SELECT (j -> 'items' -> 0 ->> 'at')::timestamptz <= ((SELECT j FROM pg1) -> 'items' -> 4 ->> 'at')::timestamptz FROM pg2), 'timeline: page 2 is older');
SELECT ok((SELECT coalesce(bool_and(i ->> 'category' = 'feedback'), true)
             FROM jsonb_array_elements(public.admin_student_timeline((SELECT chatty FROM fx), NULL, NULL, 50, ARRAY['feedback']) -> 'items') i), 'timeline: type filter');
SELECT ok(NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.admin_student_timeline((SELECT chatty FROM fx), NULL, NULL, 200, NULL) -> 'items') i
                      WHERE i ->> 'category' = 'system'), 'timeline: web vitals / errors hidden by default');

-- usage
SELECT ok((public.admin_student_usage((SELECT chatty FROM fx))) ? 'funnel', 'usage: funnel present');
SELECT is(jsonb_array_length((public.admin_student_usage((SELECT chatty FROM fx))) -> 'weekly'), 26, 'usage: 26 weekly buckets');

-- list
SELECT ok((SELECT count(*) FROM public.admin_student_list(NULL, 'last_active', true, NULL, NULL, NULL, NULL, false, 5, 0)) = 5, 'list: five rows');
SELECT ok((SELECT total_count FROM public.admin_student_list(NULL, 'name', false, NULL, NULL, NULL, NULL, true, 1, 0)) >=
          (SELECT total_count FROM public.admin_student_list(NULL, 'name', false, NULL, NULL, NULL, NULL, false, 1, 0)), 'list: including internal accounts never shrinks the set');
SELECT throws_ok($$SELECT * FROM public.admin_student_list(NULL, 'name', false, 'bogus', NULL, NULL, NULL, false, 1, 0)$$, '22023', NULL, 'list: unknown segment is refused');
SELECT ok((SELECT count(*) FROM public.admin_student_list('%', 'name', false, NULL, NULL, NULL, NULL, true, 50, 0)) = 0
          OR (SELECT bool_and(full_name ILIKE '%\%%' OR email ILIKE '%\%%' OR university ILIKE '%\%%' OR city ILIKE '%\%%') FROM public.admin_student_list('%', 'name', false, NULL, NULL, NULL, NULL, true, 50, 0)), 'list: % in the search box is literal');

-- audit trail
CREATE TEMP TABLE audit0 AS SELECT count(*) AS n FROM public.admin_activity_log WHERE action_type LIKE 'student\_%';
SELECT lives_ok($$SELECT public.admin_log_student_access((SELECT busy FROM fx), 'view')$$, 'audit: admin can log a view');
SELECT is((SELECT count(*) FROM public.admin_activity_log WHERE action_type LIKE 'student\_%')::int, (SELECT n FROM audit0)::int + 1, 'audit: one row written');
SELECT throws_ok($$SELECT public.admin_log_student_access((SELECT busy FROM fx), 'delete_everything')$$, '22023', NULL, 'audit: unknown action refused');

-- ===================================================================== a signed-in non-admin is refused everywhere
SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '00000000-0000-4000-8000-00000000dead')::text, true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.admin_student_profile('00000000-0000-4000-8000-00000000dead'::uuid)$$, '42501', NULL, 'non-admin: profile refused');
SELECT throws_ok($$SELECT public.admin_student_timeline('00000000-0000-4000-8000-00000000dead'::uuid, NULL, NULL, 5, NULL)$$, '42501', NULL, 'non-admin: timeline refused');
SELECT throws_ok($$SELECT public.admin_student_usage('00000000-0000-4000-8000-00000000dead'::uuid)$$, '42501', NULL, 'non-admin: usage refused');
SELECT throws_ok($$SELECT * FROM public.admin_student_list(NULL, 'name', false, NULL, NULL, NULL, NULL, false, 1, 0)$$, '42501', NULL, 'non-admin: list refused');
SELECT throws_ok($$SELECT public.admin_log_student_access('00000000-0000-4000-8000-00000000dead'::uuid, 'view')$$, '42501', NULL, 'non-admin: audit log refused');
RESET ROLE;

-- anon is refused at the privilege level
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT public.admin_student_profile('00000000-0000-4000-8000-00000000dead'::uuid)$$, '42501', NULL, 'anon: profile refused');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
