-- pgTAP tests for migration 20261218000100 (live check result visible to every reader, request lifecycle).
-- Run against the live project once the migration is applied (everything is rolled back, nothing persists):
--   supabase db query --linked --project-ref txtzthvqbmcfciujrbpk -f supabase/tests/r7_live_status.test.sql
-- or locally: supabase test db
-- Reads run AS the real roles (SET LOCAL ROLE anon / authenticated + request.jwt.claims), because an earlier policy bug passed
-- tests that never ran as a student.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT * FROM no_plan();
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ===================================================================== fixtures
-- F1: a listing a covered page speaks for, with a slug in the directory, whose page is not manual_lock.
-- F2: a listing that only an UNVERIFIED system page mentions (coverage 'unverified').
-- F3: a listing with no website and no stored page.  S: a real student account (read, never written outside this rollback).
CREATE TEMP TABLE fx AS
SELECT f1.opportunity_id AS f1_opp, f1.page_id AS f1_page, f1.slug AS f1_slug,
       f2.opportunity_id AS f2_opp, f2.page_id AS f2_page, f2.slug AS f2_slug,
       (SELECT o.id FROM public.opportunities o
         WHERE (o.website IS NULL OR o.website !~* '^https?://') AND o.slug IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM crawl.page_opportunities x WHERE x.opportunity_id = o.id) ORDER BY o.id LIMIT 1) AS f3_opp,
       (SELECT u.id FROM auth.users u JOIN public.profiles pr ON pr.id = u.id ORDER BY u.id LIMIT 1) AS stu
  FROM (SELECT po.opportunity_id, p.id AS page_id, o.slug
          FROM crawl.page_opportunities po JOIN crawl.pages p ON p.id = po.page_id JOIN public.opportunities o ON o.id = po.opportunity_id
         WHERE po.coverage <> 'unverified' AND p.page_kind IS NOT NULL AND p.manual_lock IS NOT TRUE AND p.url ~ '^https://' AND p.tier IS NOT NULL
           AND o.slug IS NOT NULL AND NOT EXISTS (SELECT 1 FROM directory.suppressions s WHERE s.opportunity_id = o.id)
           AND (SELECT count(*) FROM crawl.page_opportunities m WHERE m.page_id = p.id) = 1
         ORDER BY po.opportunity_id LIMIT 1) f1,
       (SELECT po.opportunity_id, p.id AS page_id, o.slug
          FROM crawl.page_opportunities po JOIN crawl.pages p ON p.id = po.page_id JOIN public.opportunities o ON o.id = po.opportunity_id
         WHERE po.coverage = 'unverified' AND p.page_kind IS NOT NULL AND p.manual_lock IS NOT TRUE AND p.source NOT IN ('hospital_partner', 'manual_review')
           AND o.slug IS NOT NULL AND NOT EXISTS (SELECT 1 FROM directory.suppressions s WHERE s.opportunity_id = o.id)
           AND NOT EXISTS (SELECT 1 FROM crawl.page_opportunities m WHERE m.opportunity_id = po.opportunity_id AND m.coverage <> 'unverified')
         ORDER BY po.opportunity_id LIMIT 1) f2;
SELECT ok((SELECT f1_opp IS NOT NULL AND f2_opp IS NOT NULL AND f3_opp IS NOT NULL AND stu IS NOT NULL FROM fx), 'fixtures found');

-- Grants a test role can write results through (pgTAP's result table is owned by the session user).
GRANT ALL ON ALL TABLES IN SCHEMA pg_temp TO PUBLIC;
GRANT ALL ON ALL SEQUENCES IN SCHEMA pg_temp TO PUBLIC;

-- ===================================================================== structure
SELECT ok((SELECT relkind = 'v' FROM pg_class WHERE oid = 'directory.entries_mv'::regclass), 'directory.entries_mv is the overlay view');
SELECT ok((SELECT relkind = 'm' FROM pg_class WHERE oid = 'directory.entries_base_mv'::regclass), 'directory.entries_base_mv is the materialized view');
SELECT ok(NOT has_table_privilege(rl, 'directory.entries_mv', 'SELECT'), rl || ' cannot read the overlay view') FROM unnest(ARRAY['anon', 'authenticated']) rl;
SELECT ok(NOT has_table_privilege(rl, 'directory.entries_dirty', 'SELECT'), rl || ' cannot read the dirty list') FROM unnest(ARRAY['anon', 'authenticated']) rl;
SELECT ok(NOT has_function_privilege(rl, 'public.status_requests_mark_covered(uuid[])', 'EXECUTE'), rl || ' cannot settle requests') FROM unnest(ARRAY['anon', 'authenticated']) rl;
SELECT ok(NOT has_function_privilege(rl, 'directory.mark_entries_dirty(uuid[])', 'EXECUTE'), rl || ' cannot mark listings dirty') FROM unnest(ARRAY['anon', 'authenticated']) rl;
SELECT ok(NOT has_function_privilege(rl, 'public.listing_has_site(uuid)', 'EXECUTE'), rl || ' cannot call listing_has_site') FROM unnest(ARRAY['anon', 'authenticated']) rl;

-- With nothing dirty, the overlay returns exactly what the base returns (same count, same row for a sample).
SELECT is((SELECT count(*)::int FROM directory.entries_mv), (SELECT count(*)::int FROM directory.entries_base_mv), 'overlay == base when nothing is dirty (count)');
-- The live definition and the materialized one agree right after a refresh (nothing in entries_src_v drifted from the view's SELECT).
SELECT directory.refresh_entries();
SELECT is((SELECT count(*)::int FROM (SELECT * FROM directory.entries_src_v EXCEPT SELECT * FROM directory.entries_base_mv) d), 0, 'entries_src_v == freshly refreshed base (rows only in src)');
SELECT is((SELECT count(*)::int FROM (SELECT * FROM directory.entries_base_mv EXCEPT SELECT * FROM directory.entries_src_v) d), 0, 'entries_src_v == freshly refreshed base (rows only in base)');

-- ===================================================================== 1. a live result reaches every reader at once
-- Make F1's page look unknown and old, refresh so the base agrees, then "run a live check" that finds a rolling status.
UPDATE crawl.pages SET raw_status = 'unknown', checked_at = now() - interval '10 days', evidence = NULL WHERE id = (SELECT f1_page FROM fx);
SELECT directory.refresh_entries();
SELECT is(public.mcp_get_opportunity((SELECT f1_slug FROM fx)) -> 'opportunity' -> 'application' ->> 'status', 'unknown', 'before the check: unknown');

SELECT public.check_listing_save((SELECT f1_page FROM fx),
  jsonb_build_object('raw_status', 'rolling', 'checked_at', now(), 'evidence', 'Taking applications on a rolling basis', 'confidence', 'high'),
  NULL, NULL, NULL);
SELECT is((SELECT count(*)::int FROM directory.entries_dirty WHERE opportunity_id = (SELECT f1_opp FROM fx)), 1, 'the live save marked the listing dirty');
SELECT is((SELECT raw_status::text FROM directory.entries_base_mv WHERE id = (SELECT f1_opp FROM fx)), 'unknown', 'the 6 hourly base is still stale (this is the old bug)');

CREATE TEMP TABLE live_json AS
SELECT public.mcp_get_opportunity((SELECT f1_slug FROM fx)) -> 'opportunity' AS j;
SELECT is((SELECT j -> 'application' ->> 'status' FROM live_json), 'rolling', 'mcp_get_opportunity returns the live result right away');
SELECT ok((SELECT (j -> 'application' ->> 'checked_at')::timestamptz > now() - interval '1 minute' FROM live_json), 'and the instant it was checked (checked_at), for local-time dates');
SELECT is((SELECT j -> 'application' ->> 'evidence' FROM live_json), 'Taking applications on a rolling basis', 'with its evidence');
SELECT is(public.tracker_directory_status(ARRAY[(SELECT f1_slug FROM fx)]) -> (SELECT f1_slug FROM fx) -> 'opportunity' -> 'application' ->> 'status', 'rolling', 'tracker_directory_status agrees');
SELECT is((SELECT x -> 'application' ->> 'status' FROM jsonb_array_elements(public.mcp_search_opportunities(p_query => (SELECT name FROM public.opportunities WHERE id = (SELECT f1_opp FROM fx)), p_limit => 25) -> 'results') x
            WHERE x ->> 'slug' = (SELECT f1_slug FROM fx)), 'rolling', 'mcp_search_opportunities agrees');

-- the same readers AS real roles
SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', (SELECT stu FROM fx))::text, true);
SET LOCAL ROLE authenticated;
SELECT is(public.mcp_get_opportunity((SELECT f1_slug FROM fx)) -> 'opportunity' -> 'application' ->> 'status', 'rolling', 'as authenticated: listing reader returns the live result');
SELECT is(public.tracker_directory_status(ARRAY[(SELECT f1_slug FROM fx)]) -> (SELECT f1_slug FROM fx) -> 'opportunity' -> 'application' ->> 'status', 'rolling', 'as authenticated: tracker/dashboard reader returns it');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
SELECT is(public.mcp_get_opportunity((SELECT f1_slug FROM fx)) -> 'opportunity' -> 'application' ->> 'status', 'rolling', 'as anon: listing reader returns the live result');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- after the refresh absorbs it, readers return the same thing and the dirty row is gone
UPDATE directory.entries_dirty SET marked_at = now() - interval '10 minutes';
SELECT directory.refresh_entries();
SELECT is((SELECT count(*)::int FROM directory.entries_dirty), 0, 'refresh absorbed the dirty list');
SELECT is((SELECT raw_status::text FROM directory.entries_base_mv WHERE id = (SELECT f1_opp FROM fx)), 'rolling', 'the base now holds the live result');
SELECT is((public.mcp_get_opportunity((SELECT f1_slug FROM fx)) -> 'opportunity' -> 'application') - 'checked_at' - 'checked_on',
          (SELECT (j -> 'application') - 'checked_at' - 'checked_on' FROM live_json), 'after refresh the reader returns the same answer as before it');

-- ===================================================================== an unverified page can never turn a place positive
UPDATE crawl.pages SET raw_status = 'unknown', checked_at = now() - interval '10 days', evidence = NULL WHERE id = (SELECT f2_page FROM fx);
SELECT directory.refresh_entries();
SELECT public.check_listing_save((SELECT f2_page FROM fx),
  jsonb_build_object('raw_status', 'accepting', 'checked_at', now(), 'evidence', 'We are accepting volunteers at all locations', 'confidence', 'high'),
  NULL, NULL, NULL);
SELECT is(public.mcp_get_opportunity((SELECT f2_slug FROM fx)) -> 'opportunity' -> 'application' ->> 'status', 'unknown', 'an unverified system page read live still yields unknown');
SELECT is(public.mcp_get_opportunity((SELECT f2_slug FROM fx)) -> 'opportunity' -> 'application' ->> 'evidence', NULL, '... with no evidence leaking');

-- ===================================================================== 2. request lifecycle, as a student
SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', (SELECT stu FROM fx))::text, true);
SET LOCAL ROLE authenticated;
SELECT is(public.request_status_check((SELECT f3_opp FROM fx)) ->> 'no_site', 'true', 'no website and no page: no request is filed');
SELECT is((public.request_status_check((SELECT f3_opp FROM fx)) ->> 'ok'), 'false', '... and ok is false');
SELECT is((public.my_listing_check_state((SELECT f3_opp FROM fx)) ->> 'has_site'), 'false', 'my_listing_check_state says has_site = false');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.status_check_requests WHERE opportunity_id = (SELECT f3_opp FROM fx) AND user_id = (SELECT stu FROM fx)), 0, 'nothing was stored for the no-site place');

SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', (SELECT stu FROM fx))::text, true);
SET LOCAL ROLE authenticated;
SELECT is(public.request_status_check((SELECT f2_opp FROM fx)) ->> 'ok', 'true', 'a place with a stored page files a request');
SELECT is(public.request_status_check((SELECT f2_opp FROM fx)) ->> 'already', 'true', 'a repeat inside 7 days answers already');
SELECT ok((public.my_listing_check_state((SELECT f2_opp FROM fx)) ->> 'requested_at') IS NOT NULL, 'the open request is visible to the student');
SELECT is((public.my_listing_check_state((SELECT f2_opp FROM fx)) ->> 'has_site'), 'true', 'has_site = true for a place with a page');
RESET ROLE;

-- 8 days later nothing came back: the student can ask again, and the old request is closed
UPDATE public.status_check_requests SET created_at = now() - interval '8 days' WHERE user_id = (SELECT stu FROM fx) AND opportunity_id = (SELECT f2_opp FROM fx);
SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', (SELECT stu FROM fx))::text, true);
SET LOCAL ROLE authenticated;
SELECT is(public.request_status_check((SELECT f2_opp FROM fx)) ->> 'already', 'false', 'after 7 days a new request is filed (Ask again)');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.status_check_requests WHERE user_id = (SELECT stu FROM fx) AND opportunity_id = (SELECT f2_opp FROM fx) AND handled_at IS NULL), 1, 'exactly one open request remains');

-- a later read of a covered page settles requests (live check path)
INSERT INTO public.status_check_requests (opportunity_id, user_id, created_at) VALUES ((SELECT f1_opp FROM fx), (SELECT stu FROM fx), now() - interval '1 hour');
SELECT public.check_listing_save((SELECT f1_page FROM fx), jsonb_build_object('checked_at', now()), NULL, NULL, NULL);
SELECT ok((SELECT handled_at IS NOT NULL FROM public.status_check_requests WHERE opportunity_id = (SELECT f1_opp FROM fx) AND user_id = (SELECT stu FROM fx)), 'a live check of the page settles the request');

-- ... and the refresh path settles requests a crawl covered, but not ones filed after the last read
INSERT INTO public.status_check_requests (opportunity_id, user_id, created_at) VALUES ((SELECT f1_opp FROM fx), NULL, now() - interval '1 hour');
UPDATE crawl.pages SET checked_at = now() - interval '2 hours' WHERE id = (SELECT f1_page FROM fx);
SELECT directory.refresh_entries();
SELECT ok((SELECT handled_at IS NULL FROM public.status_check_requests WHERE opportunity_id = (SELECT f1_opp FROM fx) AND user_id IS NULL), 'a request filed AFTER the last read stays open');
UPDATE crawl.pages SET checked_at = now() WHERE id = (SELECT f1_page FROM fx);
SELECT directory.refresh_entries();
SELECT ok((SELECT handled_at IS NOT NULL FROM public.status_check_requests WHERE opportunity_id = (SELECT f1_opp FROM fx) AND user_id IS NULL), 'the refresh settles it once a covered page was read after it');

-- ===================================================================== readers stay fast with live rows present
SELECT directory.mark_entries_dirty(ARRAY(SELECT po.opportunity_id FROM crawl.page_opportunities po ORDER BY po.page_id LIMIT 80));
CREATE TEMP TABLE timing AS SELECT clock_timestamp() AS t0;
SELECT count(*) FROM jsonb_array_elements(public.mcp_search_opportunities(p_state => 'CA', p_limit => 25) -> 'results');
SELECT public.mcp_get_opportunity((SELECT f1_slug FROM fx));
SELECT ok(clock_timestamp() - (SELECT t0 FROM timing) < interval '3 seconds', 'a state search plus a listing read with 80 live rows take under 3 s');

SELECT * FROM finish();
ROLLBACK;
