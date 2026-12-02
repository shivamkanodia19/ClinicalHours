-- Analytics gaps (docs/product/2026-12-usage-analysis.md, changes 1, 2 and 5).
--
--   1. profiles.signup_landing_path / signup_referrer_host / signup_source (additive, nullable) and
--      record_signup_context(): the client copies the visitor's first touch onto the profile once.
--   2. Unflagged crawler: Google's "GoogleOther" fetcher (a real Chrome that runs our JS) was counted as ~60% of
--      "clean" sessions. analytics_is_bot_ua() now catches it (and Google's other fetchers, and Chrome UAs that claim
--      an Android too old to run that Chrome), the clean view filters it at read time, and one bounded UPDATE flags
--      the existing rows so queries that read is_bot directly are corrected too.
--   3. analytics_heartbeat(): counts for the last 48 hours, for the daily GitHub Actions check.
--   4. get_growth_breakdown(): every funnel split by sign-up method and by entry page type, plus "returned in week 2".
--
-- Nothing here deletes a row. Safe to re-run.

-- -----------------------------------------------------------------------------
-- 1. First touch on the profile
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS signup_landing_path  text,
  ADD COLUMN IF NOT EXISTS signup_referrer_host text,
  ADD COLUMN IF NOT EXISTS signup_source        jsonb;

COMMENT ON COLUMN public.profiles.signup_landing_path  IS 'Path of the visitor''s first arrival on the site (first touch, not the sign-up page). Set once by record_signup_context().';
COMMENT ON COLUMN public.profiles.signup_referrer_host IS 'Referrer host of the first arrival (own host, OAuth and Stripe round trips ignored).';
COMMENT ON COLUMN public.profiles.signup_source        IS 'utm_source/medium/campaign/term/content of the first arrival plus first_touch_at.';

-- Set once, by the signed-in user, for their own recent profile only. Never overwrites, never touches other columns.
-- A first touch captured AFTER the account existed (an old account opening a new browser) is refused.
CREATE OR REPLACE FUNCTION public.record_signup_context(
  p_landing_path  text,
  p_referrer_host text,
  p_source        jsonb,
  p_captured_at   timestamptz DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_n   integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  UPDATE public.profiles p
     SET signup_landing_path  = left(nullif(btrim(p_landing_path), ''), 500),
         signup_referrer_host = left(nullif(lower(btrim(p_referrer_host)), ''), 255),
         signup_source        = CASE WHEN jsonb_typeof(p_source) = 'object' AND length(p_source::text) <= 1000
                                     THEN p_source END
   WHERE p.id = v_uid
     AND p.signup_landing_path IS NULL
     AND p.signup_source IS NULL
     AND p.created_at > now() - interval '14 days'
     AND (p_captured_at IS NULL OR p_captured_at <= p.created_at + interval '1 hour');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n > 0;
END;
$fn$;
REVOKE ALL ON FUNCTION public.record_signup_context(text, text, jsonb, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_signup_context(text, text, jsonb, timestamptz) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Crawler fingerprint
-- -----------------------------------------------------------------------------
-- Mirrors supabase/functions/_shared/botUa.ts (isCrawlerFingerprint). Evidence (2026-11-30 .. 12-02, clean rows):
-- one user agent, "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) ... Chrome/157.0.8103.78 Mobile Safari/537.36
-- (compatible; GoogleOther)", 2 screen sizes, timezone America/Los_Angeles, 568 + 166 sessions each with its own anon_id,
-- one page_view per session, a different listing each time (565 distinct pages in 574 sessions on 12-02).
CREATE OR REPLACE FUNCTION public.analytics_is_crawler_fingerprint(p_ua text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = public, pg_temp
AS $fn$
  SELECT coalesce(p_ua, '') ~* '(googleother|google-extended|google-read-aloud|google-site-verification|google-safety|google-cloudvertexbot|googleproducer|apis-google|feedfetcher-google|google favicon|google web preview|duplexweb-google|google-pinpoint|google-adwords)'
      -- Chrome 110+ freezes the UA to "Android 10", so "Android 0-7" with Chrome 110+ is not a real phone.
      OR (coalesce(p_ua, '') ~* 'Android [0-7]([.][0-9]+)*[;) ]' AND coalesce(p_ua, '') ~* 'Chrome/(1[1-9][0-9]|[2-9][0-9][0-9])[.]')
$fn$;

CREATE OR REPLACE FUNCTION public.analytics_is_bot_ua(p_ua text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = public, pg_temp
AS $fn$
  SELECT p_ua IS NULL OR length(trim(p_ua)) < 10
      OR p_ua ~* '(bot|crawl|spider|slurp|bingpreview|mediapartners|facebookexternalhit|embedly|quora link preview|whatsapp|telegrambot|discordbot|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|python-requests|python-urllib|aiohttp|httpx|curl/|wget|axios|node-fetch|undici|go-http-client|okhttp|java/|libwww|phantomjs|puppeteer|playwright|selenium|scrapy|httpclient|ahrefs|semrush|mj12|dataforseo|gptbot|claudebot|claude-web|anthropic-ai|perplexitybot|ccbot|bytespider|applebot|yandex|baiduspider|duckduckbot|petalbot|inspectiontool|vercel-screenshot|prerender)'
      OR public.analytics_is_crawler_fingerprint(p_ua)
$fn$;

-- One-off, bounded: flag the rows the crawler already wrote. Only rows from 2026-11-30 on (before that the crawler's rows
-- were already flagged), only rows matching the fingerprint, only is_bot false -> true. Nothing is deleted.
-- Expected: 1,641 rows at 2026-12-02 18:11 UTC (all GoogleOther; the Android-version rule adds none today), a few more by apply time.
UPDATE public.tracking_events t
   SET is_bot = true,
       device_type = 'bot'
 WHERE NOT t.is_bot
   AND t.created_at >= timestamptz '2026-11-30 00:00:00+00'
   AND public.analytics_is_crawler_fingerprint(t.user_agent);

-- Read-time filter as well, so rows that arrive before the track function is redeployed (and any row this UPDATE
-- missed) never reach a report. The date bound keeps the regex off old rows; they were flagged at ingest.
CREATE OR REPLACE VIEW public.analytics_clean_events AS
SELECT t.*
  FROM public.tracking_events t
 WHERE NOT t.is_bot AND NOT t.is_internal AND NOT t.is_dup
   AND NOT (t.created_at >= timestamptz '2026-11-30 00:00:00+00' AND public.analytics_is_crawler_fingerprint(t.user_agent));
COMMENT ON VIEW public.analytics_clean_events IS 'tracking_events minus bots (including the GoogleOther crawler fingerprint), internal (team/hospital/admin) traffic and <3s duplicate page views.';

-- -----------------------------------------------------------------------------
-- 3. Heartbeat for the daily GitHub Actions check (.github/workflows/analytics-heartbeat.yml)
-- -----------------------------------------------------------------------------
-- Counts only, last 48 hours. Callable with the public anon key because the check runs in CI with no database secret.
-- It reveals four totals and nothing about any person.
CREATE OR REPLACE FUNCTION public.analytics_heartbeat()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, auth, pg_temp
SET timezone = 'UTC'
AS $fn$
  SELECT jsonb_build_object(
    'window_hours', 48,
    'checked_at',   now(),
    -- clean page views: not bot, not internal, not duplicate
    'page_views',   (SELECT count(*) FROM public.analytics_clean_events e
                      WHERE e.event_type = 'page_view' AND e.created_at >= now() - interval '48 hours'),
    -- all clean events of any type
    'events',       (SELECT count(*) FROM public.analytics_clean_events e
                      WHERE e.created_at >= now() - interval '48 hours'),
    -- every stored row, flagged or not: lets the check tell "nothing arrived" from "only bots arrived"
    'events_all',   (SELECT count(*) FROM public.tracking_events e
                      WHERE e.created_at >= now() - interval '48 hours'),
    -- student accounts created (test, staff and hospital accounts excluded), from the database, not from events
    'signups',      (SELECT count(*) FROM public.analytics_students s
                      WHERE s.created_at >= now() - interval '48 hours'),
    -- sign-up events recorded for them
    'signup_events',(SELECT count(*) FROM public.analytics_clean_events e
                      WHERE e.event_type IN ('signup_completed', 'signup') AND e.created_at >= now() - interval '48 hours')
  )
$fn$;
REVOKE ALL ON FUNCTION public.analytics_heartbeat() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.analytics_heartbeat() TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Growth page: funnels split by sign-up method and by entry page type; week-2 return
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.analytics_entry_page_type(p_path text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = public, pg_temp
AS $fn$
  SELECT CASE
    WHEN p_path IS NULL OR btrim(p_path) = ''        THEN 'not_recorded'
    WHEN p_path = '/'                                 THEN 'home'
    WHEN p_path ~ '^/opportunities/[^/]+'             THEN 'listing'
    WHEN p_path ~ '^/guides(/|$)'                     THEN 'guide'
    WHEN p_path ~ '^/clinical-volunteering(/|$)'      THEN 'state_hub'
    ELSE 'other'
  END
$fn$;

-- One row per (dimension, segment). dim: 'all' | 'method' (google, email) | 'entry' (listing, home, guide, state_hub, other,
-- not_recorded). Same student set and flags as get_growth_overview: students created in the range, test/staff excluded.
--   returned       = any sign-in or activity 7+ days after sign-up (only for sign-ups at least 7 days old)
--   week2_returned = any sign-in, event, save, hours or journal entry 7 to 14 days after sign-up
--                    (only for sign-ups at least 14 days old). The tracking gap 2026-10-30..11-24 understates it for October
--                    sign-ups; saves, hours and journal rows still count, events do not exist.
CREATE OR REPLACE FUNCTION public.get_growth_breakdown(
  p_since timestamptz DEFAULT now() - interval '30 days',
  p_until timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, auth
SET timezone = 'UTC'
AS $fn$
DECLARE
  v_since timestamptz := coalesce(p_since, now() - interval '30 days');
  v_until timestamptz := coalesce(p_until, now());
  v_result jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();
  IF v_until <= v_since THEN
    RAISE EXCEPTION 'p_until must be after p_since';
  END IF;
  IF v_until - v_since > interval '400 days' THEN
    RAISE EXCEPTION 'Range too long (max 400 days)';
  END IF;

  WITH cohort AS MATERIALIZED (
    SELECT s.id, s.created_at, s.onboarding_complete, s.last_sign_in_at,
           (u.raw_app_meta_data ->> 'provider' = 'google'
            OR coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb) ? 'google') AS is_google,
           public.analytics_entry_page_type(p.signup_landing_path) AS entry
      FROM public.analytics_students s
      JOIN auth.users u ON u.id = s.id
      JOIN public.profiles p ON p.id = s.id
     WHERE s.created_at >= v_since AND s.created_at < v_until
  ), flags AS (
    SELECT c.id, c.is_google, c.entry,
           c.onboarding_complete AS onboarded,
           EXISTS (SELECT 1 FROM public.saved_opportunities so WHERE so.user_id = c.id) AS saved,
           EXISTS (SELECT 1 FROM public.experience_entries x WHERE x.user_id = c.id) AS hours,
           EXISTS (SELECT 1 FROM public.journal_entries j WHERE j.user_id = c.id) AS journal,
           (c.created_at <= now() - interval '7 days') AS eligible,
           (c.created_at <= now() - interval '7 days') AND (
                coalesce(c.last_sign_in_at >= c.created_at + interval '7 days', false)
             OR EXISTS (SELECT 1 FROM public.analytics_clean_events e
                         WHERE e.user_id = c.id AND e.created_at >= c.created_at + interval '7 days')
             OR EXISTS (SELECT 1 FROM public.saved_opportunities so
                         WHERE so.user_id = c.id AND so.created_at >= c.created_at + interval '7 days')
             OR EXISTS (SELECT 1 FROM public.experience_entries x
                         WHERE x.user_id = c.id AND x.created_at >= c.created_at + interval '7 days')
             OR EXISTS (SELECT 1 FROM public.journal_entries j
                         WHERE j.user_id = c.id AND j.created_at >= c.created_at + interval '7 days')
           ) AS returned,
           (c.created_at <= now() - interval '14 days') AS eligible2,
           (c.created_at <= now() - interval '14 days') AND (
                coalesce(c.last_sign_in_at >= c.created_at + interval '7 days'
                         AND c.last_sign_in_at < c.created_at + interval '14 days', false)
             OR EXISTS (SELECT 1 FROM public.analytics_clean_events e
                         WHERE e.user_id = c.id AND e.created_at >= c.created_at + interval '7 days'
                           AND e.created_at < c.created_at + interval '14 days')
             OR EXISTS (SELECT 1 FROM public.saved_opportunities so
                         WHERE so.user_id = c.id AND so.created_at >= c.created_at + interval '7 days'
                           AND so.created_at < c.created_at + interval '14 days')
             OR EXISTS (SELECT 1 FROM public.experience_entries x
                         WHERE x.user_id = c.id AND x.created_at >= c.created_at + interval '7 days'
                           AND x.created_at < c.created_at + interval '14 days')
             OR EXISTS (SELECT 1 FROM public.journal_entries j
                         WHERE j.user_id = c.id AND j.created_at >= c.created_at + interval '7 days'
                           AND j.created_at < c.created_at + interval '14 days')
           ) AS returned2
      FROM cohort c
  ), seg AS (
    SELECT 'all'::text AS dim, 'all'::text AS key, f.* FROM flags f
    UNION ALL
    SELECT 'method', CASE WHEN f.is_google THEN 'google' ELSE 'email' END, f.* FROM flags f
    UNION ALL
    SELECT 'entry', f.entry, f.* FROM flags f
  ), agg AS (
    SELECT dim, key,
           count(*)                                AS signed_up,
           count(*) FILTER (WHERE onboarded)       AS onboarded,
           count(*) FILTER (WHERE saved)           AS saved,
           count(*) FILTER (WHERE hours)           AS hours,
           count(*) FILTER (WHERE journal)         AS journal,
           count(*) FILTER (WHERE eligible)        AS returned_eligible,
           count(*) FILTER (WHERE returned)        AS returned,
           count(*) FILTER (WHERE eligible2)       AS week2_eligible,
           count(*) FILTER (WHERE returned2)       AS week2_returned
      FROM seg GROUP BY dim, key
  )
  SELECT jsonb_build_object(
    'since', v_since, 'until', v_until,
    'segments', coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.dim, a.signed_up DESC, a.key) FROM agg a), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$fn$;
REVOKE ALL ON FUNCTION public.get_growth_breakdown(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_growth_breakdown(timestamptz, timestamptz) TO authenticated, service_role;
