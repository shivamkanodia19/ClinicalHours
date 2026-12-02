-- pgTAP tests for migration 20261214000100 (live check claim + limits + kill switch, check queue, private survey).
-- Run against the live project once the migration is applied (everything is rolled back, nothing persists):
--   supabase db query --linked --project-ref txtzthvqbmcfciujrbpk -f supabase/tests/listing_stickiness.test.sql
-- or locally: supabase test db
-- All changes end in ROLLBACK. Time is moved by editing created_at on rows the test itself inserted.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT * FROM no_plan();
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
-- Requesters are 'u:<auth user id>' (a uuid). pg_temp.u('alice') makes a stable fake one.
CREATE FUNCTION pg_temp.u(text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT 'u:' || md5($1)::uuid::text $$;

-- ===================================================================== privileges
SELECT ok(NOT has_function_privilege(rl, 'public.check_listing_save_host(text,text,timestamptz,int,boolean,boolean)', 'EXECUTE'), rl || ' cannot write host rows')
FROM unnest(ARRAY['anon', 'authenticated']) rl;
SELECT ok(NOT has_function_privilege(rl, 'public.check_listing_queue(uuid,uuid)', 'EXECUTE'), rl || ' cannot queue on behalf of a user')
FROM unnest(ARRAY['anon', 'authenticated']) rl;
SELECT ok(NOT has_function_privilege(rl, 'public.claim_listing_check(uuid,text)', 'EXECUTE'), rl || ' cannot claim a live check')
FROM unnest(ARRAY['anon', 'authenticated']) rl;
SELECT ok(NOT has_function_privilege(rl, 'public.check_listing_save(bigint,jsonb,jsonb,jsonb,text)', 'EXECUTE'), rl || ' cannot write crawl rows')
FROM unnest(ARRAY['anon', 'authenticated']) rl;
SELECT ok(has_function_privilege('service_role', 'public.claim_listing_check(uuid,text)', 'EXECUTE'), 'service_role can claim');
SELECT ok(has_function_privilege('anon', 'public.request_status_check(uuid)', 'EXECUTE'), 'anon can queue a check request');
SELECT ok(NOT has_function_privilege('anon', 'public.admin_listing_reports(int)', 'EXECUTE'), 'anon cannot read survey answers');
SELECT ok(NOT has_function_privilege('anon', 'public.crawl_priority_requests(int,int)', 'EXECUTE'), 'anon cannot read the crawler queue');
SELECT ok(NOT has_table_privilege(rl, 'public.check_listing_log', 'SELECT'), rl || ' cannot read the check log')
FROM unnest(ARRAY['anon', 'authenticated']) rl;
SELECT ok(NOT has_table_privilege('anon', 'public.listing_reports', 'SELECT'), 'anon cannot read listing_reports');
SELECT ok(NOT has_table_privilege('authenticated', 'public.listing_reports', 'DELETE'), 'students cannot delete reports');
SELECT ok(NOT has_function_privilege('anon', p.oid, 'EXECUTE'), 'anon cannot run ' || p.proname)
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('status_report_summary', 'listing_report_summary');   -- no public aggregate exists at all
SELECT is((SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname ~ '(report|survey).*(summary|aggregate)'), 0, 'no aggregate function over survey answers exists');

-- ===================================================================== fixtures
-- A listing with a stored https page, a second listing with none, an unknown id.
CREATE TEMP TABLE fx AS
SELECT (SELECT po.opportunity_id FROM crawl.page_opportunities po JOIN crawl.pages p ON p.id = po.page_id
         WHERE p.url ~ '^https://' AND p.tier IS NOT NULL AND po.coverage <> 'unverified' ORDER BY po.opportunity_id LIMIT 1) AS with_page,
       (SELECT po.opportunity_id FROM crawl.page_opportunities po JOIN crawl.pages p ON p.id = po.page_id
         WHERE p.url ~ '^https://' AND p.tier IS NOT NULL AND po.coverage <> 'unverified'
           AND po.opportunity_id <> (SELECT po2.opportunity_id FROM crawl.page_opportunities po2 JOIN crawl.pages p2 ON p2.id = po2.page_id
                                      WHERE p2.url ~ '^https://' AND p2.tier IS NOT NULL AND po2.coverage <> 'unverified' ORDER BY po2.opportunity_id LIMIT 1)
           AND p.host <> (SELECT p3.host FROM crawl.page_opportunities po3 JOIN crawl.pages p3 ON p3.id = po3.page_id
                           WHERE p3.url ~ '^https://' AND p3.tier IS NOT NULL AND po3.coverage <> 'unverified' ORDER BY po3.opportunity_id LIMIT 1)
         ORDER BY po.opportunity_id LIMIT 1) AS other_page,
       (SELECT o.id FROM public.opportunities o WHERE NOT EXISTS (SELECT 1 FROM crawl.page_opportunities x WHERE x.opportunity_id = o.id) ORDER BY o.id LIMIT 1) AS no_page;
SELECT ok((SELECT with_page IS NOT NULL AND other_page IS NOT NULL AND no_page IS NOT NULL FROM fx), 'fixtures: found listings with and without a stored page');

-- Pretend the crawler read these pages long ago so the "recently checked" rule does not mask the other rules.
UPDATE crawl.pages SET checked_at = now() - interval '10 days'
 WHERE id IN (SELECT page_id FROM crawl.page_opportunities WHERE opportunity_id IN ((SELECT with_page FROM fx), (SELECT other_page FROM fx)));
DELETE FROM public.check_listing_log;

-- ===================================================================== decisions
SELECT is(public.claim_listing_check(NULL, pg_temp.u('t')) ->> 'reason', 'unknown_listing', 'null listing is denied');
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), '') ->> 'reason', 'error', 'an empty requester fails closed');
SELECT is(public.claim_listing_check((SELECT no_page FROM fx), pg_temp.u('t')) ->> 'reason', 'no_page', 'no stored page: deny (the page queues a request instead)');
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), 'ip:' || md5('x')) ->> 'reason', 'error', 'an IP-style requester is refused: only signed-in users can claim');
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), 'u:not-a-uuid') ->> 'reason', 'error', 'a malformed user key is refused');
SELECT is((SELECT count(*)::int FROM public.check_listing_log), 0, 'denials write nothing');

-- the kill switch fails closed: no settings row means paused (MEDIUM 3)
CREATE TEMP TABLE sw AS SELECT enabled FROM public.listing_check_settings;
DELETE FROM public.listing_check_settings;
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('sw')) ->> 'reason', 'paused', 'a missing settings row means paused (fails closed)');
INSERT INTO public.listing_check_settings (id, enabled) SELECT true, coalesce((SELECT enabled FROM sw), true);

CREATE TEMP TABLE c1 AS SELECT public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('alice')) AS j;
SELECT is((SELECT j ->> 'reason' FROM c1), 'ok', 'first check is allowed');
SELECT ok((SELECT jsonb_array_length(j -> 'pages') BETWEEN 1 AND 2 FROM c1), 'at most 2 stored pages come back');
SELECT ok((SELECT bool_and(pg ->> 'url' ~ '^https://') FROM c1, jsonb_array_elements(j -> 'pages') pg), 'every page url is https');
SELECT ok((SELECT j ? 'before' AND j -> 'listing' ? 'slug' FROM c1), 'allow returns the current result and the listing');
SELECT is((SELECT count(*)::int FROM public.check_listing_log WHERE outcome = 'started'), 1, 'allow writes exactly one started row');

SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('bob')) ->> 'reason', 'listing_busy', 'same listing while one is running is busy');
SELECT public.finish_listing_check((SELECT (j ->> 'log_id')::bigint FROM c1), 'ok', 1500);
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('bob')) ->> 'reason', 'cached', 'same listing within 24 h returns the cached result');
SELECT ok(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('bob')) -> 'result' ? 'status', 'cached denial carries the result');

-- failed outcomes count toward the per-listing limit for 6 hours (HIGH 2): a broken site cannot be hammered
DELETE FROM public.check_listing_log;
INSERT INTO public.check_listing_log (opportunity_id, requester, hosts, outcome, created_at)
VALUES ((SELECT with_page FROM fx), pg_temp.u('x1'), ARRAY['x.example'], 'unreachable', now() - interval '2 hours');
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('x2')) ->> 'reason', 'recent_attempt', 'an unreachable outcome 2 h ago blocks a retry');
UPDATE public.check_listing_log SET outcome = 'robots';
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('x2')) ->> 'reason', 'recent_attempt', 'a robots outcome blocks a retry too');
UPDATE public.check_listing_log SET outcome = 'timeout';
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('x2')) ->> 'reason', 'recent_attempt', 'a timeout outcome blocks a retry too');
UPDATE public.check_listing_log SET created_at = now() - interval '7 hours';
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('x2')) ->> 'reason', 'ok', 'after 6 hours a failed listing may be tried again');
SELECT public.finish_listing_check((SELECT max(id) FROM public.check_listing_log), 'ok', 1);
DELETE FROM public.check_listing_log;

-- host gap: a fetch on the same host 3 s ago (for another listing) blocks this one; 11 s ago does not
DELETE FROM public.check_listing_log;
INSERT INTO public.check_listing_log (opportunity_id, requester, hosts, outcome, created_at)
SELECT (SELECT other_page FROM fx), pg_temp.u('other'), c.hosts, 'ok', now() - interval '3 seconds'
  FROM (SELECT array_agg(DISTINCT p.host) hosts FROM crawl.page_opportunities po JOIN crawl.pages p ON p.id = po.page_id
         WHERE po.opportunity_id = (SELECT with_page FROM fx) AND p.url ~ '^https://') c;
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('carol')) ->> 'reason', 'host_busy', 'same host within 10 s is busy');
UPDATE public.check_listing_log SET created_at = now() - interval '11 seconds';
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('carol')) ->> 'reason', 'ok', 'after 10 s the host is free again');

-- requester limits (5 / hour, 20 / day): spread rows over other listings' ids is not needed; insert log rows directly
DELETE FROM public.check_listing_log;
INSERT INTO public.check_listing_log (opportunity_id, requester, hosts, outcome, created_at)
SELECT (SELECT other_page FROM fx), pg_temp.u('dave'), ARRAY['x.example'], 'ok', now() - (g || ' minutes')::interval FROM generate_series(15, 19) g;
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('dave')) ->> 'reason', 'requester_hour', '5 in an hour is the requester cap');
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('erin')) ->> 'reason', 'ok', 'another requester is not affected');
DELETE FROM public.check_listing_log;
INSERT INTO public.check_listing_log (opportunity_id, requester, hosts, outcome, created_at)
SELECT (SELECT other_page FROM fx), pg_temp.u('frank'), ARRAY['x.example'], 'ok', now() - (g || ' hours')::interval FROM generate_series(2, 21) g;
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('frank')) ->> 'reason', 'requester_day', '20 in a day is the requester cap');

-- global caps
DELETE FROM public.check_listing_log;
INSERT INTO public.check_listing_log (opportunity_id, requester, hosts, outcome, created_at)
SELECT (SELECT other_page FROM fx), pg_temp.u('g' || g), ARRAY['x.example'], 'ok', now() - interval '5 minutes' FROM generate_series(1, 30) g;
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('zed')) ->> 'reason', 'global_hour', '30 an hour is the global cap');
DELETE FROM public.check_listing_log;
INSERT INTO public.check_listing_log (opportunity_id, requester, hosts, outcome, created_at)
SELECT (SELECT other_page FROM fx), pg_temp.u('g' || g), ARRAY['x.example'], 'ok', now() - interval '3 hours' FROM generate_series(1, 200) g;
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('zed')) ->> 'reason', 'global_day', '200 a day is the global cap');
DELETE FROM public.check_listing_log;

-- kill switch
UPDATE public.listing_check_settings SET enabled = false;
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('zed')) ->> 'reason', 'paused', 'the kill switch denies everything');
SELECT is((SELECT count(*)::int FROM public.check_listing_log), 0, 'paused writes nothing');
UPDATE public.listing_check_settings SET enabled = true;
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('zed')) ->> 'reason', 'ok', 'switch back on: allowed');

-- a crawl in the last 24 h counts as a recent check
DELETE FROM public.check_listing_log;
UPDATE crawl.pages SET checked_at = now() - interval '1 hour'
 WHERE id IN (SELECT page_id FROM crawl.page_opportunities WHERE opportunity_id = (SELECT with_page FROM fx));
SELECT is(public.claim_listing_check((SELECT with_page FROM fx), pg_temp.u('zed')) ->> 'reason', 'cached', 'a page the crawler read an hour ago is cached');

-- ===================================================================== write path
-- A manual_lock page never gets status columns written; an ordinary page does, and coverage is written for its members.
CREATE TEMP TABLE pg1 AS
SELECT p.id, p.raw_status::text AS before_status, p.manual_lock
  FROM crawl.page_opportunities po JOIN crawl.pages p ON p.id = po.page_id
 WHERE po.opportunity_id = (SELECT with_page FROM fx) ORDER BY p.id LIMIT 1;
UPDATE crawl.pages SET manual_lock = true WHERE id = (SELECT id FROM pg1);
SELECT public.check_listing_save((SELECT id FROM pg1), '{"raw_status":"closed","confidence":"high","evidence":"x","http_status":200}'::jsonb, NULL, NULL, NULL);
SELECT is((SELECT raw_status::text FROM crawl.pages WHERE id = (SELECT id FROM pg1)), (SELECT before_status FROM pg1), 'manual_lock: status is not overwritten');
UPDATE crawl.pages SET manual_lock = false WHERE id = (SELECT id FROM pg1);
SELECT public.check_listing_save((SELECT id FROM pg1), '{"raw_status":"closed","confidence":"high","evidence":"We are not accepting volunteers.","http_status":200,"checked_at":"2026-12-02T10:00:00Z"}'::jsonb,
  '{"http_status":200,"content_hash":"abc","prev_status":"unknown","new_status":"closed","error":null,"duration_ms":10}'::jsonb, NULL, 'conflict');
SELECT is((SELECT raw_status::text FROM crawl.pages WHERE id = (SELECT id FROM pg1)), 'closed', 'an unlocked page takes the new status');
SELECT is((SELECT count(*)::int FROM crawl.page_checks WHERE page_id = (SELECT id FROM pg1) AND content_hash = 'abc'), 1, 'a check row is written');
SELECT ok(EXISTS (SELECT 1 FROM crawl.review_queue WHERE page_id = (SELECT id FROM pg1) AND reason = 'conflict'), 'review queue entry written');
SELECT public.check_listing_save((SELECT id FROM pg1), '{"http_status":200}'::jsonb, NULL,
  jsonb_build_array(jsonb_build_object('opportunity_id', (SELECT with_page FROM fx), 'coverage', 'unverified')), NULL);
SELECT is((SELECT coverage::text FROM crawl.page_opportunities WHERE page_id = (SELECT id FROM pg1) AND opportunity_id = (SELECT with_page FROM fx)), 'unverified', 'coverage is written for the member');
SELECT is(public.check_listing_result((SELECT with_page FROM fx)) ->> 'status', 'unknown', 'an unverified listing reads unknown in the live result');
SELECT ok(public.check_listing_result((SELECT with_page FROM fx)) ->> 'apply_url' IS NULL, 'an unverified listing has no apply link');
SELECT throws_ok($$SELECT public.check_listing_save(1, '"x"'::jsonb, NULL, NULL, NULL)$$, 'bad patch', 'a non-object patch is refused');

-- MEDIUM 6: provenance, and older rules never overwrite newer ones
SELECT is((SELECT source FROM crawl.page_checks WHERE page_id = (SELECT id FROM pg1) AND content_hash = 'abc'), 'on_demand', 'a live check row is marked on_demand');
UPDATE crawl.pages SET classifier_version = '2099-01-01.1' WHERE id = (SELECT id FROM pg1);
SELECT public.check_listing_save((SELECT id FROM pg1), '{"raw_status":"accepting","confidence":"high","evidence":"older rules","classifier_version":"2026-01-01.1"}'::jsonb,
  '{"http_status":200,"content_hash":"older","prev_status":"closed","new_status":"accepting"}'::jsonb, NULL, NULL);
SELECT is((SELECT raw_status::text FROM crawl.pages WHERE id = (SELECT id FROM pg1)), 'closed', 'a page stored with newer rules is not overwritten by older rules');
SELECT is((SELECT count(*)::int FROM crawl.page_checks WHERE page_id = (SELECT id FROM pg1) AND content_hash = 'older'), 0, 'and no check row is written for the refused save');

-- HIGH 2: the function can never write failure counters or blocked_until to crawl.hosts
CREATE TEMP TABLE hst AS SELECT h.host FROM crawl.hosts h JOIN crawl.pages p ON p.host = h.host
 WHERE p.id = (SELECT id FROM pg1) LIMIT 1;
SELECT ok((SELECT count(*) = 1 FROM hst), 'fixtures: the page has a host row');
UPDATE crawl.hosts SET consecutive_failures = 4, blocked_until = NULL, block_reason = NULL WHERE host = (SELECT host FROM hst);
SELECT public.check_listing_save_host((SELECT host FROM hst), NULL, NULL, NULL, false, false);
SELECT is((SELECT consecutive_failures::int FROM crawl.hosts WHERE host = (SELECT host FROM hst)), 4, 'a failed outcome (no robots snapshot, no reset) changes nothing on the host');
SELECT is((SELECT blocked_until FROM crawl.hosts WHERE host = (SELECT host FROM hst)), NULL, 'blocked_until is never set');
SELECT public.check_listing_save_host((SELECT host FROM hst), 'User-agent: *' || E'\n' || 'Disallow: /private', now(), 5, false, false);
SELECT is((SELECT crawl_delay_s::int FROM crawl.hosts WHERE host = (SELECT host FROM hst)), 5, 'a successful robots snapshot is stored');
SELECT is((SELECT consecutive_failures::int FROM crawl.hosts WHERE host = (SELECT host FROM hst)), 4, 'and still does not touch the failure count');
SELECT public.check_listing_save_host((SELECT host FROM hst), NULL, NULL, NULL, false, true);
SELECT is((SELECT consecutive_failures::int FROM crawl.hosts WHERE host = (SELECT host FROM hst)), 0, 'a successful page read resets the failure count to 0');
SELECT public.check_listing_save_host('no-such-host.invalid', 'x', now(), 1, true, true);
SELECT is((SELECT count(*)::int FROM crawl.hosts WHERE host = 'no-such-host.invalid'), 0, 'a host row is never created');
SELECT is((SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'check_listing_save_host' AND pg_get_function_arguments(p.oid) ~* '(blocked|p_failures|consecutive)'), 0,
          'the host-save signature has no parameter that could set blocked_until or raise failures (reset flag only)');

-- check_listing_queue: once per place per user per 14 days
SELECT public.check_listing_queue((SELECT with_page FROM fx), (SELECT id FROM public.profiles ORDER BY id LIMIT 1));
SELECT public.check_listing_queue((SELECT with_page FROM fx), (SELECT id FROM public.profiles ORDER BY id LIMIT 1));
SELECT is((SELECT count(*)::int FROM public.status_check_requests WHERE opportunity_id = (SELECT with_page FROM fx) AND user_id = (SELECT id FROM public.profiles ORDER BY id LIMIT 1)), 1, 'queueing on behalf of a user is deduplicated');
DELETE FROM public.status_check_requests WHERE opportunity_id = (SELECT with_page FROM fx);

-- ===================================================================== check queue
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT is(public.request_status_check((SELECT no_page FROM fx)) ->> 'already', 'false', 'anon request is stored');
SELECT is((SELECT count(*)::int FROM public.status_check_requests WHERE opportunity_id = (SELECT no_page FROM fx) AND user_id IS NULL), 1, 'one anonymous row');
SELECT throws_ok($$SELECT public.request_status_check('00000000-0000-0000-0000-000000000000')$$, '22023', NULL, 'unknown listing is refused');
-- anonymous caps: 3 per place per day (a repeat answers "already"), 60 per hour overall
SELECT public.request_status_check((SELECT no_page FROM fx));
SELECT public.request_status_check((SELECT no_page FROM fx));
SELECT is(public.request_status_check((SELECT no_page FROM fx)) ->> 'already', 'true', 'the 4th anonymous request for one place in a day is "already"');
SELECT is((SELECT count(*)::int FROM public.status_check_requests WHERE opportunity_id = (SELECT no_page FROM fx) AND user_id IS NULL), 3, 'and stores nothing more (3 per place per day)');
INSERT INTO public.status_check_requests (opportunity_id, user_id, created_at)
SELECT (SELECT with_page FROM fx), NULL, now() - interval '10 minutes' FROM generate_series(1, 60);
SELECT throws_ok($$SELECT public.request_status_check((SELECT other_page FROM fx))$$, 'P0001', NULL, 'the 61st anonymous request in an hour is refused (global cap)');
DELETE FROM public.status_check_requests WHERE opportunity_id = (SELECT with_page FROM fx);
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SELECT is((SELECT requests FROM public.crawl_priority_requests(10, 60) WHERE opportunity_id = (SELECT no_page FROM fx)), 3, 'crawler queue lists it');
SELECT is(public.crawl_requests_mark_handled(ARRAY[(SELECT no_page FROM fx)]), 3, 'marking handled counts');
SELECT is((SELECT count(*)::int FROM public.crawl_priority_requests(10, 60) WHERE opportunity_id = (SELECT no_page FROM fx)), 0, 'handled requests drop out');

-- ===================================================================== survey (private, two questions)
CREATE TEMP TABLE stu AS SELECT id FROM public.profiles ORDER BY id LIMIT 2;
SELECT ok((SELECT count(*) = 2 FROM stu), 'fixtures: two students');
INSERT INTO public.listing_reports (user_id, opportunity_id, question, answer, note)
VALUES ((SELECT id FROM stu ORDER BY id LIMIT 1), (SELECT with_page FROM fx), 'taking_volunteers', 'yes', '<b>hi</b>'),
       ((SELECT id FROM stu ORDER BY id LIMIT 1), (SELECT with_page FROM fx), 'how_applied', 'school', NULL);
SELECT is((SELECT note FROM public.listing_reports WHERE question = 'taking_volunteers' LIMIT 1), 'bhi/b', 'angle brackets are stripped from a note');
SELECT throws_ok(format($$INSERT INTO public.listing_reports (user_id, opportunity_id, question, answer) VALUES (%L, %L, 'taking_volunteers', 'maybe')$$,
  (SELECT id FROM stu ORDER BY id LIMIT 1), (SELECT with_page FROM fx)), '23514', NULL, 'an answer outside the list is refused');
SELECT throws_ok(format($$INSERT INTO public.listing_reports (user_id, opportunity_id, question, answer) VALUES (%L, %L, 'heard_back', 'never')$$,
  (SELECT id FROM stu ORDER BY id LIMIT 1), (SELECT with_page FROM fx)), '23514', NULL, 'only the two survey questions exist');
SELECT throws_ok(format($$INSERT INTO public.listing_reports (user_id, opportunity_id, question, answer) VALUES (%L, %L, 'how_applied', 'school')$$,
  (SELECT id FROM stu ORDER BY id LIMIT 1), (SELECT with_page FROM fx)), '23505', NULL, 'one row per student, place and question');
INSERT INTO public.listing_reports (user_id, opportunity_id, question, answer)
VALUES ((SELECT id FROM stu ORDER BY id LIMIT 1), (SELECT with_page FROM fx), 'how_applied', 'other')
ON CONFLICT (user_id, opportunity_id, question) DO UPDATE SET answer = EXCLUDED.answer;
SELECT is((SELECT answer FROM public.listing_reports WHERE question = 'how_applied'), 'other', 'a student can change an answer (upsert)');

-- RLS: a student sees only their own rows; anon sees none
SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', (SELECT id FROM stu ORDER BY id DESC LIMIT 1))::text, true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.listing_reports), 0, 'another student sees none of those rows');
RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', (SELECT id FROM stu ORDER BY id LIMIT 1))::text, true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.listing_reports), 2, 'the owner sees their own rows');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT count(*) FROM public.listing_reports$$, '42501', NULL, 'anon cannot select listing_reports');
RESET ROLE;

-- admin reads are guarded
SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', (SELECT id FROM stu ORDER BY id DESC LIMIT 1))::text, true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.admin_listing_reports(10)$$, '42501', NULL, 'a student cannot call the admin reports list');
SELECT throws_ok($$SELECT public.admin_student_survey(gen_random_uuid())$$, '42501', NULL, 'a student cannot call the admin student survey');
SELECT throws_ok($$SELECT public.admin_set_live_checks(false)$$, '42501', NULL, 'a student cannot flip the kill switch');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SELECT ok(jsonb_array_length(public.admin_listing_reports(10)) >= 2, 'service role (admin context) reads the reports with the stored status');
SELECT is(jsonb_array_length(public.admin_student_survey((SELECT id FROM stu ORDER BY id LIMIT 1))), 2, 'admin student survey returns that student''s two answers');
SELECT ok(public.admin_listing_checks_usage() ? 'day_cap', 'usage numbers are available to admins');

-- retention keeps 30 days of the check log
INSERT INTO public.check_listing_log (opportunity_id, requester, outcome, created_at)
VALUES ((SELECT with_page FROM fx), pg_temp.u('old'), 'ok', now() - interval '31 days'), ((SELECT with_page FROM fx), pg_temp.u('new'), 'ok', now() - interval '2 days');
SELECT public.run_retention();
SELECT is((SELECT count(*)::int FROM public.check_listing_log WHERE requester IN (pg_temp.u('old'))), 0, 'retention removes check log rows older than 30 days');
SELECT is((SELECT count(*)::int FROM public.check_listing_log WHERE requester = pg_temp.u('new')), 1, 'retention keeps recent rows');

-- handled queue rows older than 90 days go; open rows and survey answers stay
INSERT INTO public.status_check_requests (opportunity_id, user_id, created_at, handled_at)
VALUES ((SELECT no_page FROM fx), NULL, now() - interval '200 days', now() - interval '100 days'),
       ((SELECT no_page FROM fx), NULL, now() - interval '200 days', NULL),
       ((SELECT no_page FROM fx), NULL, now() - interval '20 days', now() - interval '10 days');
UPDATE public.status_check_requests SET handled_at = now() - interval '5 days' WHERE opportunity_id = (SELECT no_page FROM fx) AND created_at > now() - interval '1 day';
UPDATE public.listing_reports SET created_at = now() - interval '400 days';
SELECT public.run_retention();
SELECT is((SELECT count(*)::int FROM public.status_check_requests WHERE handled_at < now() - interval '90 days'), 0, 'retention removes queue rows handled more than 90 days ago');
SELECT is((SELECT count(*)::int FROM public.status_check_requests WHERE opportunity_id = (SELECT no_page FROM fx) AND handled_at IS NULL AND created_at < now() - interval '150 days'), 1, 'retention keeps open queue rows');
SELECT is((SELECT count(*)::int FROM public.status_check_requests WHERE opportunity_id = (SELECT no_page FROM fx) AND handled_at > now() - interval '30 days'), 4, 'retention keeps recently handled queue rows');
SELECT is((SELECT count(*)::int FROM public.listing_reports WHERE user_id = (SELECT id FROM stu ORDER BY id LIMIT 1)), 2, 'retention never deletes survey answers (listing_reports are kept on purpose)');

SELECT * FROM finish();
ROLLBACK;
