-- pgTAP tests for migration 20261224000200 (a "taking volunteers" yes or no queues a crawler re-check; anonymous count on the listing).
-- Run against the live project once the migration is applied (everything is rolled back, nothing persists):
--   supabase db query --linked --project-ref txtzthvqbmcfciujrbpk -f supabase/tests/student_reports_count.test.sql
-- or locally: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT * FROM no_plan();
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ===================================================================== privileges
SELECT ok(has_function_privilege('anon', 'public.listing_student_reports(uuid)', 'EXECUTE'), 'anon can read the count');
SELECT ok(has_function_privilege('authenticated', 'public.listing_student_reports(uuid)', 'EXECUTE'), 'authenticated can read the count');
SELECT ok(NOT has_function_privilege(rl, 'public.listing_reports_queue_recheck()', 'EXECUTE'), rl || ' cannot call the queue trigger function')
FROM unnest(ARRAY['anon', 'authenticated']) rl;
SELECT ok(NOT has_table_privilege('anon', 'public.listing_reports', 'SELECT'), 'anon still cannot read listing_reports');

-- ===================================================================== fixtures
-- Three plain students and one test account (internal address), a listing with a stored page, a second one, and one with no site at all.
CREATE TEMP TABLE fx AS
SELECT (SELECT po.opportunity_id FROM crawl.page_opportunities po JOIN crawl.pages p ON p.id = po.page_id
         WHERE p.url ~ '^https://' AND p.tier IS NOT NULL AND po.coverage <> 'unverified' ORDER BY po.opportunity_id LIMIT 1) AS with_page,
       (SELECT po.opportunity_id FROM crawl.page_opportunities po JOIN crawl.pages p ON p.id = po.page_id
         WHERE p.url ~ '^https://' AND p.tier IS NOT NULL AND po.coverage <> 'unverified' ORDER BY po.opportunity_id DESC LIMIT 1) AS other_page,
       (SELECT o.id FROM public.opportunities o
         WHERE o.website IS NULL AND NOT EXISTS (SELECT 1 FROM crawl.page_opportunities x WHERE x.opportunity_id = o.id) ORDER BY o.id LIMIT 1) AS no_site,
       gen_random_uuid() AS a, gen_random_uuid() AS b, gen_random_uuid() AS c, gen_random_uuid() AS t;
GRANT SELECT ON fx TO anon, authenticated;
SELECT ok((SELECT with_page IS NOT NULL AND other_page IS NOT NULL AND with_page <> other_page AND no_site IS NOT NULL FROM fx), 'fixtures: listings found');
INSERT INTO auth.users (id, email, aud, role, instance_id)
SELECT u.id, u.email, 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'
FROM (SELECT a AS id, 'student.a@gmail.com' AS email FROM fx UNION ALL SELECT b, 'student.b@gmail.com' FROM fx
      UNION ALL SELECT c, 'student.c@gmail.com' FROM fx UNION ALL SELECT t, 'ch-persona-99@clinicalhours-test.example' FROM fx) u;
SELECT is((SELECT count(*)::int FROM auth.users WHERE id IN (SELECT a FROM fx UNION SELECT b FROM fx UNION SELECT c FROM fx UNION SELECT t FROM fx)), 4, 'fixtures: four users');

-- Answer as a student: the insert policy and column grants apply.
CREATE FUNCTION pg_temp.as_student(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', uid)::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
END $$;
CREATE FUNCTION pg_temp.back() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
END $$;
CREATE FUNCTION pg_temp.open_requests(uid uuid, opp uuid) RETURNS int LANGUAGE sql AS $$
  SELECT count(*)::int FROM public.status_check_requests r WHERE r.user_id = uid AND r.opportunity_id = opp AND r.handled_at IS NULL $$;

-- ===================================================================== queueing a re-check
SELECT pg_temp.as_student((SELECT a FROM fx));
INSERT INTO public.listing_reports (opportunity_id, question, answer) SELECT with_page, 'taking_volunteers', 'yes' FROM fx;
SELECT pg_temp.back();
SELECT is(pg_temp.open_requests((SELECT a FROM fx), (SELECT with_page FROM fx)), 1, 'a yes queues one crawler re-check for that place');
SELECT ok((SELECT opportunity_id FROM public.crawl_priority_requests(2000, 60) WHERE opportunity_id = (SELECT with_page FROM fx)) IS NOT NULL, 'the crawler sees it in crawl_priority_requests');

SELECT pg_temp.as_student((SELECT a FROM fx));
UPDATE public.listing_reports SET answer = 'no' WHERE opportunity_id = (SELECT with_page FROM fx) AND question = 'taking_volunteers';
SELECT pg_temp.back();
SELECT is(pg_temp.open_requests((SELECT a FROM fx), (SELECT with_page FROM fx)), 1, 'changing yes to no does not queue a second open request');

SELECT pg_temp.as_student((SELECT b FROM fx));
INSERT INTO public.listing_reports (opportunity_id, question, answer) SELECT with_page, 'taking_volunteers', 'not_sure' FROM fx;
INSERT INTO public.listing_reports (opportunity_id, question, answer) SELECT other_page, 'how_applied', 'school' FROM fx;
SELECT pg_temp.back();
SELECT is(pg_temp.open_requests((SELECT b FROM fx), (SELECT with_page FROM fx)), 0, 'not sure queues nothing');
SELECT is(pg_temp.open_requests((SELECT b FROM fx), (SELECT other_page FROM fx)), 0, 'how did you apply queues nothing');

SELECT pg_temp.as_student((SELECT b FROM fx));
INSERT INTO public.listing_reports (opportunity_id, question, answer) SELECT no_site, 'taking_volunteers', 'yes' FROM fx;
SELECT pg_temp.back();
SELECT is(pg_temp.open_requests((SELECT b FROM fx), (SELECT no_site FROM fx)), 0, 'a place with no website and no stored page queues nothing');
SELECT is((SELECT count(*)::int FROM public.listing_reports WHERE user_id = (SELECT b FROM fx) AND opportunity_id = (SELECT no_site FROM fx)), 1, '...but the answer is still saved');

-- per student cap: 20 requests in a day, the answer is saved anyway
INSERT INTO public.status_check_requests (opportunity_id, user_id, created_at)
SELECT (SELECT other_page FROM fx), (SELECT c FROM fx), now() - interval '1 hour' - (g || ' minutes')::interval FROM generate_series(1, 20) g;
UPDATE public.status_check_requests SET handled_at = now() WHERE user_id = (SELECT c FROM fx);
SELECT pg_temp.as_student((SELECT c FROM fx));
INSERT INTO public.listing_reports (opportunity_id, question, answer) SELECT with_page, 'taking_volunteers', 'yes' FROM fx;
SELECT pg_temp.back();
SELECT is(pg_temp.open_requests((SELECT c FROM fx), (SELECT with_page FROM fx)), 0, 'a student at the daily cap queues nothing more');
SELECT is((SELECT answer FROM public.listing_reports WHERE user_id = (SELECT c FROM fx) AND opportunity_id = (SELECT with_page FROM fx)), 'yes', '...and the answer is still saved');

-- ===================================================================== the anonymous count
-- Move the test account's answer in, and age one answer past 120 days (the validate trigger resets updated_at, so pause it).
INSERT INTO public.listing_reports (user_id, opportunity_id, question, answer) SELECT t, other_page, 'taking_volunteers', 'yes' FROM fx;
INSERT INTO public.listing_reports (user_id, opportunity_id, question, answer, note)
  SELECT a, other_page, 'taking_volunteers', 'yes', 'private note' FROM fx;
INSERT INTO public.listing_reports (user_id, opportunity_id, question, answer) SELECT b, other_page, 'taking_volunteers', 'no' FROM fx;
INSERT INTO public.listing_reports (user_id, opportunity_id, question, answer) SELECT c, other_page, 'taking_volunteers', 'yes' FROM fx;
INSERT INTO public.listing_reports (user_id, opportunity_id, question, answer) SELECT c, other_page, 'how_applied', 'email' FROM fx;
ALTER TABLE public.listing_reports DISABLE TRIGGER listing_reports_validate;
UPDATE public.listing_reports SET updated_at = now() - interval '130 days' WHERE user_id = (SELECT c FROM fx) AND opportunity_id = (SELECT other_page FROM fx);
ALTER TABLE public.listing_reports ENABLE TRIGGER listing_reports_validate;

SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
CREATE TEMP TABLE got AS SELECT public.listing_student_reports((SELECT other_page FROM fx)) AS j;
GRANT SELECT ON got TO anon;
SELECT is((SELECT (j ->> 'yes')::int FROM got), 1, 'yes counts one student: the test account and the 130 day old answer are left out');
SELECT is((SELECT (j ->> 'no')::int FROM got), 1, 'no counts one student');
SELECT is((SELECT j ->> 'yes_latest' FROM got), to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM'), 'the latest month is a year and month only');
SELECT is((SELECT array_agg(k ORDER BY k) FROM got, jsonb_object_keys(j) k), ARRAY['no', 'no_latest', 'yes', 'yes_latest'], 'only counts and months come back: no ids, names or notes');
SELECT ok((SELECT j::text !~ 'private note' FROM got), 'a note never appears');
SELECT is((public.listing_student_reports((SELECT no_site FROM fx)) ->> 'yes')::int, 1, 'a place with no website still counts the saved answer');
SELECT is(public.listing_student_reports(NULL) ->> 'yes', '0', 'a null id counts zero');
SELECT is((public.listing_student_reports((SELECT with_page FROM fx)) ->> 'yes')::int, 1, 'how_applied is never counted; one yes on the other place');
SELECT throws_ok($$SELECT count(*) FROM public.listing_reports$$, '42501', NULL, 'anon still cannot select listing_reports');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- a suppressed place shows nothing
INSERT INTO directory.suppressions (opportunity_id, reason) SELECT other_page, 'test' FROM fx;
SELECT set_config('request.jwt.claims', '{"role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is((public.listing_student_reports((SELECT other_page FROM fx)) ->> 'yes')::int, 0, 'a suppressed listing returns zeros');
SELECT is((public.listing_student_reports((SELECT other_page FROM fx)) ->> 'no')::int, 0, '...for both answers');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
