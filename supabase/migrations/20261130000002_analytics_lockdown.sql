-- =============================================================================
-- !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
-- !!  DO NOT APPLY UNTIL THE NEW CLIENT AND THE NEW `track` FUNCTION ARE LIVE !!
-- !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
--
-- Analytics v2 (Migration B): lockdown.
--
-- Apply order (see docs/revamp/tracking.md):
--   1. 20261130000001_analytics_v2.sql           (additive; safe any time)
--   2. deploy edge function `track` (v2)        (accepts old + new payloads)
--   3. deploy the web client with src/lib/tracking.ts v2 and wait until
--      clinicalhours.org serves it (check: new rows have event_id NOT NULL,
--      get_data_health().last_v2_event_at is recent)
--   4. THIS migration
--
-- What it does:
--   - Removes the policies that let ANYONE holding the public anon key INSERT
--     straight into tracking_events / guest_sessions through PostgREST,
--     bypassing the edge function's validation. After this, the only writer
--     is the `track` edge function (service role).
--   - The OLD client's guest-mode code inserted into guest_sessions directly
--     from the browser; that insert will start failing silently (it is
--     fire-and-forget and logs to console only). The new client records
--     `guest_mode_entered` through `track` instead. The guest_sessions table is
--     kept for history.
--
-- Rollback: re-create the two policies (definitions in the comments below).
-- =============================================================================

-- Previously: CREATE POLICY "Allow anonymous tracking inserts" ON public.tracking_events
--               FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Allow anonymous tracking inserts" ON public.tracking_events;

-- Previously: CREATE POLICY "Allow anonymous insert on guest_sessions" ON public.guest_sessions
--               FOR INSERT TO public WITH CHECK (true);
DROP POLICY IF EXISTS "Allow anonymous insert on guest_sessions" ON public.guest_sessions;
-- Live policy name (verified via pg_policies 2026-11-30):
DROP POLICY IF EXISTS "Allow anonymous insert" ON public.guest_sessions;

-- Belt and braces: no direct writes from browser roles at the privilege level.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.tracking_events FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.guest_sessions FROM anon, authenticated;
