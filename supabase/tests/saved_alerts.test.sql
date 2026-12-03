-- pgTAP tests for "tell me when it opens" (migration 20261213000100): detection, baseline, privileges, mailing helpers.
-- Run against the live project once the migration is applied (everything is rolled back, nothing persists):
--   supabase db query --linked --project-ref txtzthvqbmcfciujrbpk -f supabase/tests/saved_alerts.test.sql
-- or locally: supabase test db
-- The directory view cannot be edited, so transitions are simulated by writing the BASELINE row ("what we saw last time")
-- and letting detection compare it with the real current status. All changes end in ROLLBACK.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT * FROM no_plan();
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ===================================================================== transition table
SELECT is(public.saved_status_transition('unknown', 'accepting'), 'first_check', 'unknown -> accepting is a first check, not an alert');
SELECT is(public.saved_status_transition('unknown', 'rolling'), 'first_check', 'unknown -> rolling is a first check, not an alert');
SELECT is(public.saved_status_transition('closed', 'rolling'), 'opened', 'closed -> rolling alerts');
SELECT is(public.saved_status_transition('opening_soon', 'accepting'), 'opened', 'opening soon -> accepting alerts');
SELECT is(public.saved_status_transition('unknown', 'opening_soon'), 'opened', 'unknown -> opening soon alerts');
SELECT is(public.saved_status_transition('rolling', 'accepting'), NULL, 'rolling -> accepting does not alert');
SELECT is(public.saved_status_transition('accepting', 'opening_soon'), NULL, 'accepting -> opening soon does not alert');
SELECT is(public.saved_status_transition('accepting', 'closed'), 'closed', 'open -> closed is a closed event');
SELECT is(public.saved_status_transition('opening_soon', 'closed'), 'closed', 'opening soon -> closed is a closed event');
SELECT is(public.saved_status_transition('unknown', 'closed'), NULL, 'unknown -> closed is nothing');
SELECT is(public.saved_status_transition('rolling', 'unknown'), NULL, 'open -> unknown is nothing');
SELECT is(public.saved_status_transition(NULL, 'accepting'), 'first_check', 'no previous status is a first check');
SELECT is(public.saved_status_transition('closed', 'accepting'), 'opened', 'closed -> accepting alerts');

-- ===================================================================== privileges
SELECT ok(NOT has_function_privilege('anon', 'public.detect_saved_status_changes()', 'EXECUTE'), 'anon cannot run detection');
SELECT ok(NOT has_function_privilege('authenticated', 'public.detect_saved_status_changes()', 'EXECUTE'), 'authenticated cannot run detection');
SELECT ok(has_function_privilege('service_role', 'public.detect_saved_status_changes()', 'EXECUTE'), 'service_role can run detection');
SELECT ok(NOT has_function_privilege('authenticated', 'public.saved_alerts_pending(int,int)', 'EXECUTE'), 'authenticated cannot read the mail queue');
SELECT ok(NOT has_function_privilege('anon', 'public.admin_saved_alerts_stats()', 'EXECUTE'), 'anon cannot read admin stats');
SELECT ok(NOT has_table_privilege('authenticated', 'public.saved_status_events', 'INSERT'), 'students cannot insert events');
SELECT ok(NOT has_table_privilege('authenticated', 'public.saved_status_events', 'DELETE'), 'students cannot delete events');
SELECT ok(NOT has_table_privilege('authenticated', 'public.saved_status_baseline', 'SELECT'), 'students cannot read the baseline');

-- ===================================================================== fixtures
-- An owner who may receive saved-place mail, and two listings of theirs: one currently open (rolling or better), one not.
CREATE TEMP TABLE owner AS SELECT user_id AS id FROM public.email_eligible('saved_alert') LIMIT 1;
CREATE TEMP TABLE pick AS
WITH st AS (
  SELECT e.id,
         coalesce(es.status, 'unknown'::public.application_status)::text status
  FROM directory.entries_mv e
  JOIN public.opportunities o ON o.id = e.id
  LEFT JOIN LATERAL (
    SELECT f.* FROM (SELECT 1 WHERE e.raw_status IS NOT NULL LIMIT 1) g
    CROSS JOIN LATERAL directory.effective_status(e.raw_status, e.opens_on, e.closes_on, e.checked_at, e.confidence, directory._today()) f
  ) es ON true
  WHERE NOT EXISTS (SELECT 1 FROM directory.suppressions x WHERE x.opportunity_id = e.id)
    AND NOT EXISTS (SELECT 1 FROM public.saved_opportunities s WHERE s.user_id = (SELECT id FROM owner) AND s.opportunity_id = e.id)
)
SELECT 'open' kind, (SELECT id FROM st WHERE status IN ('rolling','accepting') ORDER BY id LIMIT 1) id
UNION ALL SELECT 'unk', (SELECT id FROM st WHERE status = 'unknown' ORDER BY id LIMIT 1);
SELECT ok((SELECT count(*) FROM pick WHERE id IS NOT NULL) = 2, 'fixtures: found one open and one unknown listing');

INSERT INTO public.saved_opportunities (user_id, opportunity_id, status)
SELECT (SELECT id FROM owner), id, 'Saved' FROM pick;
CREATE TEMP TABLE sv AS
SELECT p.kind, s.id saved_id, s.opportunity_id FROM pick p
JOIN public.saved_opportunities s ON s.opportunity_id = p.id AND s.user_id = (SELECT id FROM owner);

-- ===================================================================== first run only baselines
CREATE TEMP TABLE r1 AS SELECT public.detect_saved_status_changes() j;
SELECT is((SELECT (j->>'events')::int FROM r1), 0, 'first run writes no events');
SELECT ok((SELECT (j->>'baselined_new')::int FROM r1) >= 2, 'first run baselines every saved row');
SELECT is((SELECT count(*)::int FROM public.saved_status_baseline WHERE saved_id IN (SELECT saved_id FROM sv)), 2, 'both fixtures baselined');
SELECT is((SELECT status FROM public.saved_status_baseline b JOIN sv ON sv.saved_id = b.saved_id WHERE sv.kind = 'unk'), 'unknown', 'unknown fixture baselined as unknown');

-- ===================================================================== idempotent
CREATE TEMP TABLE r2 AS SELECT public.detect_saved_status_changes() j;
SELECT is((SELECT (j->>'events')::int FROM r2), 0, 'second run: no events');
SELECT is((SELECT (j->>'baseline_updated')::int + (j->>'baselined_new')::int FROM r2), 0, 'second run: no writes at all');

-- ===================================================================== opened event
UPDATE public.saved_status_baseline b SET status = 'closed' FROM sv WHERE sv.saved_id = b.saved_id AND sv.kind = 'open';
CREATE TEMP TABLE r3 AS SELECT public.detect_saved_status_changes() j;
SELECT is((SELECT (j->>'events')::int FROM r3), 1, 'closed -> open writes one event');
SELECT is((SELECT from_status FROM public.saved_status_events WHERE user_id = (SELECT id FROM owner)), 'closed', 'event records the previous status');
SELECT ok((SELECT to_status IN ('rolling','accepting') FROM public.saved_status_events WHERE user_id = (SELECT id FROM owner)), 'event records the new open status');
SELECT is((SELECT status FROM public.saved_status_baseline b JOIN sv ON sv.saved_id = b.saved_id WHERE sv.kind = 'open') IN ('rolling','accepting'), true, 'baseline moved to the new status');
CREATE TEMP TABLE r4 AS SELECT public.detect_saved_status_changes() j;
SELECT is((SELECT (j->>'events')::int FROM r4), 0, 're-run after the event writes nothing more');
SELECT is((SELECT count(*)::int FROM public.saved_status_events WHERE user_id = (SELECT id FROM owner)), 1, 'still exactly one event');

-- ===================================================================== unknown keeps the last known baseline
UPDATE public.saved_status_baseline b SET status = 'accepting' FROM sv WHERE sv.saved_id = b.saved_id AND sv.kind = 'unk';
SELECT public.detect_saved_status_changes();
SELECT is((SELECT status FROM public.saved_status_baseline b JOIN sv ON sv.saved_id = b.saved_id WHERE sv.kind = 'unk'), 'accepting', 'a place that went unknown keeps its last known baseline');
SELECT is((SELECT count(*)::int FROM public.saved_status_events WHERE user_id = (SELECT id FROM owner)), 1, 'open -> unknown writes no event');

-- ===================================================================== bell off: baselined, no event
DELETE FROM public.saved_status_events WHERE user_id = (SELECT id FROM owner);
UPDATE public.saved_opportunities s SET notify_on_open = false FROM sv WHERE sv.saved_id = s.id AND sv.kind = 'open';
UPDATE public.saved_status_baseline b SET status = 'unknown' FROM sv WHERE sv.saved_id = b.saved_id AND sv.kind = 'open';
SELECT public.detect_saved_status_changes();
SELECT is((SELECT count(*)::int FROM public.saved_status_events WHERE user_id = (SELECT id FROM owner)), 0, 'bell off: no event');
SELECT is((SELECT status FROM public.saved_status_baseline b JOIN sv ON sv.saved_id = b.saved_id WHERE sv.kind = 'open') IN ('rolling','accepting'), true, 'bell off: baseline still follows the directory');

-- ===================================================================== merged listing re-baselines silently
UPDATE public.saved_opportunities s SET notify_on_open = true FROM sv WHERE sv.saved_id = s.id AND sv.kind = 'open';
UPDATE public.saved_status_baseline b SET status = 'closed', opportunity_id = '00000000-0000-4000-8000-0000000000ff' FROM sv WHERE sv.saved_id = b.saved_id AND sv.kind = 'open';
SELECT public.detect_saved_status_changes();
SELECT is((SELECT count(*)::int FROM public.saved_status_events WHERE user_id = (SELECT id FROM owner)), 0, 'a baseline for a different listing is replaced without an event');

-- ===================================================================== mail queue
DELETE FROM public.saved_status_events WHERE user_id = (SELECT id FROM owner);
UPDATE public.saved_status_baseline b SET status = 'closed' FROM sv WHERE sv.saved_id = b.saved_id AND sv.kind = 'open';
SELECT public.detect_saved_status_changes();
SELECT is((SELECT count(*)::int FROM public.saved_alerts_pending(7, 1000) WHERE user_id = (SELECT id FROM owner)), 1, 'queue: one row for the owner');
SELECT is((SELECT jsonb_array_length(events) FROM public.saved_alerts_pending(7, 1000) WHERE user_id = (SELECT id FROM owner)), 1, 'queue: one event inside it');
SELECT ok((SELECT token IS NOT NULL FROM public.saved_alerts_pending(7, 1000) WHERE user_id = (SELECT id FROM owner)), 'queue: unsubscribe token present');

-- closed events are never mailed
INSERT INTO public.saved_status_events (user_id, opportunity_id, from_status, to_status, checked_on)
SELECT (SELECT id FROM owner), opportunity_id, 'accepting', 'closed', CURRENT_DATE FROM sv WHERE kind = 'unk';
SELECT is((SELECT jsonb_array_length(events) FROM public.saved_alerts_pending(7, 1000) WHERE user_id = (SELECT id FROM owner)), 1, 'queue: closed events are left out');

-- first-check events are listed in the app but never mailed
INSERT INTO public.saved_status_events (user_id, opportunity_id, from_status, to_status, checked_on)
SELECT (SELECT id FROM owner), opportunity_id, 'unknown', 'accepting', CURRENT_DATE FROM sv WHERE kind = 'unk';
SELECT is((SELECT jsonb_array_length(events) FROM public.saved_alerts_pending(7, 1000) WHERE user_id = (SELECT id FROM owner)), 1, 'queue: first_check events are left out');
DELETE FROM public.saved_status_events WHERE user_id = (SELECT id FROM owner) AND from_status = 'unknown';

-- old events are not mailed
UPDATE public.saved_status_events SET created_at = now() - interval '10 days' WHERE user_id = (SELECT id FROM owner) AND to_status <> 'closed';
SELECT is((SELECT count(*)::int FROM public.saved_alerts_pending(7, 1000) WHERE user_id = (SELECT id FROM owner)), 0, 'queue: events older than 7 days are not mailed');
UPDATE public.saved_status_events SET created_at = now() WHERE user_id = (SELECT id FROM owner);

-- bell off, alerts off, unsubscribed
UPDATE public.saved_opportunities s SET notify_on_open = false FROM sv WHERE sv.saved_id = s.id AND sv.kind = 'open';
SELECT is((SELECT count(*)::int FROM public.saved_alerts_pending(7, 1000) WHERE user_id = (SELECT id FROM owner)), 0, 'queue: bell off for the place removes it');
UPDATE public.saved_opportunities s SET notify_on_open = true FROM sv WHERE sv.saved_id = s.id AND sv.kind = 'open';
INSERT INTO public.email_preferences (user_id, saved_alerts) VALUES ((SELECT id FROM owner), false)
  ON CONFLICT (user_id) DO UPDATE SET saved_alerts = false;
SELECT is((SELECT count(*)::int FROM public.saved_alerts_pending(7, 1000) WHERE user_id = (SELECT id FROM owner)), 0, 'queue: saved_alerts off removes the student');
UPDATE public.email_preferences SET saved_alerts = true, unsubscribed_all = true WHERE user_id = (SELECT id FROM owner);
SELECT is((SELECT count(*)::int FROM public.saved_alerts_pending(7, 1000) WHERE user_id = (SELECT id FROM owner)), 0, 'queue: unsubscribed_all removes the student');
UPDATE public.email_preferences SET unsubscribed_all = false, saved_alerts = true WHERE user_id = (SELECT id FROM owner);

-- one-click unsubscribe switches saved alerts off too
SELECT public.email_unsubscribe((SELECT token FROM public.email_unsubscribe_tokens WHERE user_id = (SELECT id FROM owner)));
SELECT is((SELECT saved_alerts FROM public.email_preferences WHERE user_id = (SELECT id FROM owner)), false, 'email_unsubscribe turns saved_alerts off');
UPDATE public.email_preferences SET saved_alerts = true, unsubscribed_all = false WHERE user_id = (SELECT id FROM owner);

-- marking mailed
SELECT is(public.saved_alerts_mark(ARRAY(SELECT id FROM public.saved_status_events WHERE user_id = (SELECT id FROM owner) AND to_status <> 'closed')), 1, 'mark: one event marked mailed');
SELECT is(public.saved_alerts_mark(ARRAY(SELECT id FROM public.saved_status_events WHERE user_id = (SELECT id FROM owner) AND to_status <> 'closed')), 0, 'mark: second call is a no-op');
SELECT is((SELECT count(*)::int FROM public.saved_alerts_pending(7, 1000) WHERE user_id = (SELECT id FROM owner)), 0, 'queue: mailed events leave the queue');

-- email_log accepts the new kind
SELECT lives_ok($$SELECT public.email_claim((SELECT id FROM owner), 'saved_alert', 'saved:test', 'subject', NULL)$$, 'email_log accepts kind saved_alert');

-- ===================================================================== student access (RLS)
SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', (SELECT id FROM owner))::text, true);
SET LOCAL ROLE authenticated;
SELECT ok((SELECT count(*) FROM public.saved_status_events) >= 1, 'student reads own events');
SELECT throws_ok($$INSERT INTO public.saved_status_events (user_id, opportunity_id, to_status, checked_on)
                   SELECT auth.uid(), opportunity_id, 'accepting', CURRENT_DATE FROM public.saved_opportunities LIMIT 1$$, '42501', NULL, 'student cannot insert an event');
SELECT throws_ok($$UPDATE public.saved_status_events SET to_status = 'accepting'$$, '42501', NULL, 'student cannot change an event');
SELECT lives_ok($$UPDATE public.saved_status_events SET seen_at = now() WHERE seen_at IS NULL$$, 'student can mark events seen');
SELECT throws_ok($$SELECT public.detect_saved_status_changes()$$, '42501', NULL, 'student cannot run detection');
SELECT throws_ok($$SELECT public.admin_saved_alerts_stats()$$, NULL, NULL, 'student cannot read admin stats');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
