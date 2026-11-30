-- =============================================================================
-- Analytics v2 (Migration A): additive, safe to apply while the OLD client and
-- the OLD `track` edge function are still deployed.
--
-- What this does (nothing here deletes data or breaks old writers):
--   1. Adds derived columns to tracking_events (all nullable or defaulted).
--   2. Adds analytics_excluded_users + analytics_internal_devices tables and
--      is_internal_user(uuid).
--   3. Hardens assert_admin(): it used to pass for ANY caller with
--      auth.uid() IS NULL, which includes the anon role. It now passes only
--      for admins, the service_role, and direct DB sessions (SQL editor/cron).
--      Also gates the admin_* views, which anon could previously SELECT.
--   4. A BEFORE INSERT trigger derives bot/internal/dup/device/session/channel
--      for every new row, so rows written by the OLD client are classified too.
--   5. One-time, non-destructive backfill of the same flags (UPDATE only).
--   6. Views analytics_clean_events / analytics_students.
--   7. Admin RPCs (SECURITY DEFINER, admin-guarded, server-side paginated).
--   8. admin_unified_activity: uses real emitted event names + clean filter.
--
-- See docs/revamp/tracking.md for metric definitions and deploy order.
-- Migration B (20261130000002_analytics_lockdown.sql) must only be applied
-- AFTER the new client + new track function are live.
-- =============================================================================

SET LOCAL statement_timeout = '15min';

-- -----------------------------------------------------------------------------
-- 1. Columns
-- -----------------------------------------------------------------------------
ALTER TABLE public.tracking_events
  ADD COLUMN IF NOT EXISTS anon_id             uuid,
  ADD COLUMN IF NOT EXISTS session_key         uuid,
  ADD COLUMN IF NOT EXISTS event_id            uuid,
  ADD COLUMN IF NOT EXISTS is_bot              boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_internal         boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_dup              boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS device_type         text,
  ADD COLUMN IF NOT EXISTS browser             text,
  ADD COLUMN IF NOT EXISTS os                  text,
  ADD COLUMN IF NOT EXISTS country             text,
  ADD COLUMN IF NOT EXISTS utm_source          text,
  ADD COLUMN IF NOT EXISTS utm_medium          text,
  ADD COLUMN IF NOT EXISTS utm_campaign        text,
  ADD COLUMN IF NOT EXISTS landing_path        text,
  ADD COLUMN IF NOT EXISTS first_referrer_host text,
  ADD COLUMN IF NOT EXISTS source_channel      text,
  ADD COLUMN IF NOT EXISTS host                text;

COMMENT ON COLUMN public.tracking_events.anon_id IS 'Persistent per-browser id (localStorage), unchanged across login. Legacy rows: session_id cast to uuid.';
COMMENT ON COLUMN public.tracking_events.session_key IS '30-minute-inactivity session id. Legacy rows: md5(session_id || session start) derived by backfill/trigger.';
COMMENT ON COLUMN public.tracking_events.event_id IS 'Client-generated id for idempotent ingest (ON CONFLICT DO NOTHING).';
COMMENT ON COLUMN public.tracking_events.source_channel IS 'direct | organic_search | ai_assistant | social | email | referral | unknown (first touch of the session).';

-- Unique, nullable: legacy rows have NULL event_id (NULLs are distinct).
CREATE UNIQUE INDEX IF NOT EXISTS tracking_events_event_id_key ON public.tracking_events (event_id);
CREATE INDEX IF NOT EXISTS idx_tracking_events_anon_created ON public.tracking_events (anon_id, created_at) WHERE anon_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tracking_events_session_key ON public.tracking_events (session_key) WHERE session_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tracking_events_session_created ON public.tracking_events (session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tracking_events_clean_created ON public.tracking_events (created_at)
  WHERE NOT is_bot AND NOT is_internal AND NOT is_dup;
CREATE INDEX IF NOT EXISTS idx_tracking_events_clean_user_created ON public.tracking_events (user_id, created_at)
  WHERE user_id IS NOT NULL AND NOT is_bot AND NOT is_internal AND NOT is_dup;
CREATE INDEX IF NOT EXISTS idx_tracking_events_clean_type_created ON public.tracking_events (event_type, created_at)
  WHERE NOT is_bot AND NOT is_internal AND NOT is_dup;

-- -----------------------------------------------------------------------------
-- 2. Pure helper functions (IMMUTABLE, no data access)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.analytics_try_uuid(p text)
RETURNS uuid LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT CASE WHEN p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p::uuid END
$fn$;

-- Path without query string / fragment / origin.
CREATE OR REPLACE FUNCTION public.analytics_path(p_url text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT split_part(split_part(regexp_replace(coalesce(p_url, ''), '^[a-zA-Z][a-zA-Z0-9+.-]*://[^/]*', ''), '?', 1), '#', 1)
$fn$;

-- Lower-cased host of an absolute URL, without a leading "www.".
CREATE OR REPLACE FUNCTION public.analytics_url_host(p_url text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT nullif(regexp_replace(lower(substring(coalesce(p_url, '') FROM '^[a-zA-Z][a-zA-Z0-9+.-]*://([^/:?#]+)')), '^www\.', ''), '')
$fn$;

-- Value of a query-string parameter (lower-cased, '+'/%20 -> space, max 200 chars).
CREATE OR REPLACE FUNCTION public.analytics_query_param(p_url text, p_key text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT nullif(left(lower(replace(replace(
           substring(coalesce(p_url, '') FROM '[?&]' || p_key || '=([^&#]*)'), '+', ' '), '%20', ' ')), 200), '')
$fn$;

-- Referrer hosts that are NOT real acquisition sources (own site, previews,
-- OAuth / payment round-trips) collapse to NULL (= direct).
CREATE OR REPLACE FUNCTION public.analytics_clean_referrer_host(p_host text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT CASE
    WHEN p_host IS NULL OR p_host = '' THEN NULL
    WHEN p_host ~ '(^|\.)clinicalhours\.org$' THEN NULL
    WHEN p_host ~ '\.(vercel\.app|lovable\.app|lovableproject\.com|supabase\.co)$' THEN NULL
    WHEN p_host IN ('localhost', '127.0.0.1', '[::1]') THEN NULL
    WHEN p_host IN ('accounts.google.com', 'accounts.youtube.com') THEN NULL
    WHEN p_host ~ '(^|\.)stripe\.com$' THEN NULL
    ELSE lower(p_host)
  END
$fn$;

CREATE OR REPLACE FUNCTION public.analytics_is_production_host(p_host text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT lower(coalesce(p_host, '')) IN ('clinicalhours.org', 'www.clinicalhours.org')
$fn$;

CREATE OR REPLACE FUNCTION public.analytics_is_internal_path(p_path text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT coalesce(p_path, '') ~ '^/(hospital|admin|analytics|pending-approval)(/|-|$)'
      OR coalesce(p_path, '') ~ '^/opportunities/[^/]+/admin(/|$)'
$fn$;

CREATE OR REPLACE FUNCTION public.analytics_is_bot_ua(p_ua text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT p_ua IS NULL OR length(trim(p_ua)) < 10
      OR p_ua ~* '(bot|crawl|spider|slurp|bingpreview|mediapartners|facebookexternalhit|embedly|quora link preview|whatsapp|telegrambot|discordbot|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|python-requests|python-urllib|aiohttp|httpx|curl/|wget|axios|node-fetch|undici|go-http-client|okhttp|java/|libwww|phantomjs|puppeteer|playwright|selenium|scrapy|httpclient|ahrefs|semrush|mj12|dataforseo|gptbot|claudebot|claude-web|anthropic-ai|perplexitybot|ccbot|bytespider|applebot|yandex|baiduspider|duckduckbot|petalbot|inspectiontool|vercel-screenshot|prerender)'
$fn$;

CREATE OR REPLACE FUNCTION public.analytics_ua_device(p_ua text, p_screen_width integer DEFAULT NULL)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT CASE
    WHEN public.analytics_is_bot_ua(p_ua) THEN 'bot'
    WHEN p_ua ~* '(ipad|tablet|kindle|silk/|playbook)' THEN 'tablet'
    WHEN p_ua ~* 'android' AND p_ua !~* 'mobile' THEN 'tablet'
    WHEN p_ua ~* '(mobi|iphone|ipod|android|windows phone|blackberry|opera mini)' THEN 'mobile'
    WHEN p_ua ~* 'macintosh' AND coalesce(p_screen_width, 0) BETWEEN 1 AND 1100 THEN 'tablet' -- iPadOS desktop UA
    ELSE 'desktop'
  END
$fn$;

CREATE OR REPLACE FUNCTION public.analytics_ua_browser(p_ua text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT CASE
    WHEN p_ua IS NULL THEN NULL
    WHEN p_ua ~* 'edg(e|a|ios)?/' THEN 'Edge'
    WHEN p_ua ~* '(opr/|opera)' THEN 'Opera'
    WHEN p_ua ~* 'samsungbrowser' THEN 'Samsung Internet'
    WHEN p_ua ~* '(crios|chrome/|chromium)' THEN 'Chrome'
    WHEN p_ua ~* '(fxios|firefox/)' THEN 'Firefox'
    WHEN p_ua ~* 'safari' THEN 'Safari'
    ELSE 'Other'
  END
$fn$;

CREATE OR REPLACE FUNCTION public.analytics_ua_os(p_ua text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT CASE
    WHEN p_ua IS NULL THEN NULL
    WHEN p_ua ~* '(iphone|ipad|ipod)' THEN 'iOS'
    WHEN p_ua ~* 'android' THEN 'Android'
    WHEN p_ua ~* 'windows' THEN 'Windows'
    WHEN p_ua ~* 'cros' THEN 'ChromeOS'
    WHEN p_ua ~* '(mac os x|macintosh)' THEN 'macOS'
    WHEN p_ua ~* 'linux' THEN 'Linux'
    ELSE 'Other'
  END
$fn$;

-- chatgpt | perplexity | copilot | gemini | claude | other_ai | NULL
CREATE OR REPLACE FUNCTION public.analytics_ai_assistant(p_host text, p_utm_source text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT CASE
    WHEN coalesce(p_host, '') ~ '(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$' OR coalesce(p_utm_source, '') ~ '(chatgpt|openai)' THEN 'chatgpt'
    WHEN coalesce(p_host, '') ~ '(^|\.)perplexity\.ai$' OR coalesce(p_utm_source, '') ~ 'perplexity' THEN 'perplexity'
    WHEN coalesce(p_host, '') ~ '(^|\.)copilot\.(microsoft\.com|cloud\.microsoft)$' OR coalesce(p_host, '') ~ '^copilot\.' OR coalesce(p_utm_source, '') ~ 'copilot' THEN 'copilot'
    WHEN coalesce(p_host, '') ~ '(^|\.)(gemini|bard)\.google\.com$' OR coalesce(p_utm_source, '') ~ '(gemini|bard)' THEN 'gemini'
    WHEN coalesce(p_host, '') ~ '(^|\.)(claude\.ai|anthropic\.com)$' OR coalesce(p_utm_source, '') ~ '(claude|anthropic)' THEN 'claude'
    WHEN coalesce(p_host, '') ~ '(^|\.)(you\.com|phind\.com|poe\.com|meta\.ai|deepseek\.com|chat\.deepseek\.com|grok\.com|x\.ai|chat\.mistral\.ai)$' THEN 'other_ai'
    ELSE NULL
  END
$fn$;

-- Session first-touch channel. Order matters (AI before search: copilot is on bing).
CREATE OR REPLACE FUNCTION public.analytics_classify_channel(p_ref_host text, p_utm_source text, p_utm_medium text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT CASE
    WHEN public.analytics_ai_assistant(p_ref_host, p_utm_source) IS NOT NULL THEN 'ai_assistant'
    WHEN coalesce(p_utm_medium, '') IN ('email', 'e-mail', 'newsletter')
      OR coalesce(p_utm_source, '') ~ '(email|newsletter|mailchimp|sendgrid|resend|klaviyo)'
      OR coalesce(p_ref_host, '') ~ '(^|\.)(mail\.google\.com|outlook\.live\.com|outlook\.office\.com|outlook\.office365\.com|mail\.yahoo\.com|mail\.aol\.com)$'
      THEN 'email'
    WHEN coalesce(p_utm_medium, '') IN ('social', 'social-media', 'social_media', 'paid_social')
      OR coalesce(p_utm_source, '') ~ '^(facebook|fb|instagram|ig|linkedin|twitter|x|tiktok|reddit|youtube|pinterest|snapchat|discord|threads)$'
      OR coalesce(p_ref_host, '') ~ '(^|\.)(facebook\.com|fb\.com|instagram\.com|linkedin\.com|lnkd\.in|t\.co|twitter\.com|x\.com|reddit\.com|tiktok\.com|youtube\.com|youtu\.be|pinterest\.com|snapchat\.com|discord\.com|threads\.net|quora\.com)$'
      THEN 'social'
    WHEN coalesce(p_utm_medium, '') IN ('organic', 'cpc', 'ppc', 'paid_search', 'search')
      OR coalesce(p_utm_source, '') ~ '^(google|bing|duckduckgo|yahoo|ecosia|brave)$'
      OR coalesce(p_ref_host, '') ~ '(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.com|yahoo\.co\.[a-z]+|baidu\.com|yandex\.[a-z]+|ecosia\.org|search\.brave\.com|startpage\.com|aol\.com|qwant\.com)$'
      THEN 'organic_search'
    WHEN p_ref_host IS NULL AND p_utm_source IS NULL THEN 'direct'
    ELSE 'referral'
  END
$fn$;

CREATE OR REPLACE FUNCTION public.analytics_is_internal_email(p_email text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT lower(coalesce(p_email, '')) ~ '@(clinicalhours\.org|example\.(com|org|net)|test\.com|mailinator\.com)$'
      OR split_part(lower(coalesce(p_email, '')), '@', 1) ~ '(^|[._+-])test'
      OR split_part(lower(coalesce(p_email, '')), '@', 1) ~ '^clinicalhours'
$fn$;

-- -----------------------------------------------------------------------------
-- 3. Internal-user / internal-device registry
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.analytics_excluded_users (
  user_id    uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  reason     text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.analytics_excluded_users IS 'Manual list of accounts excluded from student analytics (team, testers, demo accounts).';

CREATE TABLE IF NOT EXISTS public.analytics_internal_devices (
  anon_id    uuid PRIMARY KEY,
  reason     text NOT NULL DEFAULT 'internal_user',
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.analytics_internal_devices IS 'Browsers (anon_id) that have ever been used by an internal user. All their events are is_internal.';

ALTER TABLE public.analytics_excluded_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_internal_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.analytics_excluded_users FROM anon, authenticated;
REVOKE ALL ON public.analytics_internal_devices FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.analytics_excluded_users TO authenticated;
GRANT SELECT ON public.analytics_internal_devices TO authenticated;
GRANT ALL ON public.analytics_excluded_users, public.analytics_internal_devices TO service_role;

DROP POLICY IF EXISTS "Admins manage analytics_excluded_users" ON public.analytics_excluded_users;
CREATE POLICY "Admins manage analytics_excluded_users" ON public.analytics_excluded_users
  FOR ALL TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin'))
  WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));

DROP POLICY IF EXISTS "Admins read analytics_internal_devices" ON public.analytics_internal_devices;
CREATE POLICY "Admins read analytics_internal_devices" ON public.analytics_internal_devices
  FOR SELECT TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin'));

-- Internal = admin/moderator role, hospital member, clinic staff, internal/test
-- email pattern, or manually excluded.
CREATE OR REPLACE FUNCTION public.is_internal_user(p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, auth
AS $fn$
  SELECT p_user_id IS NOT NULL AND (
       EXISTS (SELECT 1 FROM public.analytics_excluded_users e WHERE e.user_id = p_user_id)
    OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p_user_id AND r.role IN ('admin', 'moderator'))
    OR EXISTS (SELECT 1 FROM public.hospital_members m WHERE m.user_id = p_user_id)
    OR EXISTS (SELECT 1 FROM public.clinic_members c WHERE c.user_id = p_user_id AND c.onboarding_source = 'existing_staff')
    OR EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id AND public.analytics_is_internal_email(u.email))
  )
$fn$;
REVOKE ALL ON FUNCTION public.is_internal_user(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_internal_user(uuid) TO service_role;

-- -----------------------------------------------------------------------------
-- 4. Admin guard
-- -----------------------------------------------------------------------------
-- TRUE for: an authenticated admin; the service_role (edge functions); a
-- direct DB session that is not going through PostgREST (SQL editor, cron,
-- migrations). FALSE for anon and non-admin authenticated users.
CREATE OR REPLACE FUNCTION public.analytics_is_admin_ctx()
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_claims text := nullif(current_setting('request.jwt.claims', true), '');
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NOT NULL AND public.has_role(v_uid, 'admin') THEN
    RETURN true;
  END IF;
  IF v_claims IS NOT NULL AND (v_claims::jsonb ->> 'role') = 'service_role' THEN
    RETURN true;
  END IF;
  IF v_claims IS NULL AND session_user NOT IN ('authenticator', 'anon', 'authenticated') THEN
    RETURN true;
  END IF;
  RETURN false;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.analytics_assert_admin()
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NOT public.analytics_is_admin_ctx() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
END;
$fn$;

-- Harden the existing guard used by get_admin_dashboard_kpis & co. Previously
-- "auth.uid() IS NULL" let the anon role through.
CREATE OR REPLACE FUNCTION public.assert_admin()
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NOT public.analytics_is_admin_ctx() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.analytics_is_admin_ctx() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.analytics_assert_admin() TO authenticated, service_role;

-- Old admin RPCs: anon never needs them.
DO $do$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('get_admin_dashboard_kpis', 'get_admin_time_series', 'get_promotion_funnel',
                        'get_student_analytics_bundle', 'run_cohort_filter', 'list_public_tables', 'assert_admin')
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.sig);
  END LOOP;
END;
$do$;

-- -----------------------------------------------------------------------------
-- 5. Ingest trigger: classify every new row (old client, new client, direct)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tracking_events_derive()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_path text := public.analytics_path(NEW.page_url);
  v_prev record;
BEGIN
  IF NEW.created_at IS NULL THEN NEW.created_at := now(); END IF;
  IF NEW.anon_id IS NULL THEN NEW.anon_id := public.analytics_try_uuid(NEW.session_id); END IF;

  -- Flags only ever turn ON here; a client can never clear them.
  NEW.is_bot      := coalesce(NEW.is_bot, false) OR public.analytics_is_bot_ua(NEW.user_agent);
  NEW.is_internal := coalesce(NEW.is_internal, false);
  NEW.is_dup      := coalesce(NEW.is_dup, false);
  NEW.device_type := coalesce(NEW.device_type, public.analytics_ua_device(NEW.user_agent, NEW.screen_width));
  NEW.browser     := coalesce(NEW.browser, public.analytics_ua_browser(NEW.user_agent));
  NEW.os          := coalesce(NEW.os, public.analytics_ua_os(NEW.user_agent));

  IF NEW.user_id IS NOT NULL AND public.is_internal_user(NEW.user_id) THEN
    NEW.is_internal := true;
    IF NEW.anon_id IS NOT NULL THEN
      INSERT INTO public.analytics_internal_devices (anon_id, reason)
      VALUES (NEW.anon_id, 'internal_user') ON CONFLICT (anon_id) DO NOTHING;
    END IF;
  END IF;
  IF public.analytics_is_internal_path(v_path) THEN NEW.is_internal := true; END IF;
  IF NEW.host IS NOT NULL AND NOT public.analytics_is_production_host(NEW.host) THEN NEW.is_internal := true; END IF;
  IF NOT NEW.is_internal AND NEW.anon_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.analytics_internal_devices d WHERE d.anon_id = NEW.anon_id) THEN
    NEW.is_internal := true;
  END IF;

  -- Legacy client: no session_key. Continue the device's session if it had an
  -- event in the last 30 minutes, else start a new one from this event.
  IF NEW.session_key IS NULL THEN
    SELECT t.session_key, t.landing_path, t.first_referrer_host, t.utm_source, t.utm_medium,
           t.utm_campaign, t.source_channel
      INTO v_prev
      FROM public.tracking_events t
     WHERE t.session_id = NEW.session_id
       AND t.session_key IS NOT NULL
       AND t.created_at >= NEW.created_at - interval '30 minutes'
       AND t.created_at <= NEW.created_at
     ORDER BY t.created_at DESC
     LIMIT 1;
    IF FOUND THEN
      NEW.session_key         := v_prev.session_key;
      NEW.landing_path        := coalesce(NEW.landing_path, v_prev.landing_path);
      NEW.first_referrer_host := coalesce(NEW.first_referrer_host, v_prev.first_referrer_host);
      NEW.utm_source          := coalesce(NEW.utm_source, v_prev.utm_source);
      NEW.utm_medium          := coalesce(NEW.utm_medium, v_prev.utm_medium);
      NEW.utm_campaign        := coalesce(NEW.utm_campaign, v_prev.utm_campaign);
      NEW.source_channel      := coalesce(NEW.source_channel, v_prev.source_channel);
    ELSE
      NEW.session_key         := md5(NEW.session_id || ':' || NEW.created_at::text)::uuid;
      NEW.landing_path        := coalesce(NEW.landing_path, v_path);
      NEW.first_referrer_host := coalesce(NEW.first_referrer_host,
                                          public.analytics_clean_referrer_host(public.analytics_url_host(NEW.referrer_url)));
      NEW.utm_source          := coalesce(NEW.utm_source, public.analytics_query_param(NEW.page_url, 'utm_source'));
      NEW.utm_medium          := coalesce(NEW.utm_medium, public.analytics_query_param(NEW.page_url, 'utm_medium'));
      NEW.utm_campaign        := coalesce(NEW.utm_campaign, public.analytics_query_param(NEW.page_url, 'utm_campaign'));
    END IF;
  END IF;

  IF NEW.source_channel IS NULL THEN
    NEW.source_channel := public.analytics_classify_channel(NEW.first_referrer_host, NEW.utm_source, NEW.utm_medium);
  END IF;

  -- Same page_view on the same session/device within 3s = duplicate.
  IF NEW.event_type = 'page_view' AND NOT NEW.is_dup AND EXISTS (
       SELECT 1 FROM public.tracking_events t
        WHERE t.session_id = NEW.session_id
          AND t.event_type = 'page_view'
          AND t.page_url = NEW.page_url
          AND t.created_at >= NEW.created_at - interval '3 seconds'
          AND t.created_at <= NEW.created_at) THEN
    NEW.is_dup := true;
  END IF;

  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public.tracking_events_derive() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_tracking_events_derive ON public.tracking_events;
CREATE TRIGGER trg_tracking_events_derive
  BEFORE INSERT ON public.tracking_events
  FOR EACH ROW EXECUTE FUNCTION public.tracking_events_derive();

-- -----------------------------------------------------------------------------
-- 6. Backfill (UPDATE only, idempotent, re-runnable by service_role)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.analytics_backfill_events(p_since timestamptz DEFAULT '-infinity')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth
AS $fn$
DECLARE
  v_anon int; v_dev int; v_main int; v_chan int;
BEGIN
  PERFORM public.analytics_assert_admin();

  UPDATE public.tracking_events t
     SET anon_id = public.analytics_try_uuid(t.session_id)
   WHERE t.anon_id IS NULL AND t.created_at >= p_since
     AND public.analytics_try_uuid(t.session_id) IS NOT NULL;
  GET DIAGNOSTICS v_anon = ROW_COUNT;

  -- Every device that was ever used by an internal user.
  INSERT INTO public.analytics_internal_devices (anon_id, reason)
  SELECT DISTINCT t.anon_id, 'internal_user'
    FROM public.tracking_events t
   WHERE t.anon_id IS NOT NULL
     AND t.user_id IN (SELECT u.id FROM auth.users u WHERE public.is_internal_user(u.id))
  ON CONFLICT (anon_id) DO NOTHING;
  GET DIAGNOSTICS v_dev = ROW_COUNT;

  WITH iu AS (
    SELECT u.id FROM auth.users u WHERE public.is_internal_user(u.id)
  ), base AS (
    SELECT t.id, t.session_id, t.created_at, t.event_type, t.page_url, t.referrer_url,
           lag(t.created_at) OVER (PARTITION BY t.session_id ORDER BY t.created_at, t.id) AS prev_any,
           lag(t.created_at) OVER (PARTITION BY t.session_id, t.event_type, t.page_url ORDER BY t.created_at, t.id) AS prev_same
      FROM public.tracking_events t
     WHERE t.created_at >= p_since
  ), s1 AS (
    SELECT b.*, (b.prev_any IS NULL OR b.created_at - b.prev_any > interval '30 minutes') AS is_start
      FROM base b
  ), s2 AS (
    SELECT s1.*,
           max(CASE WHEN s1.is_start THEN s1.created_at END)
             OVER (PARTITION BY s1.session_id ORDER BY s1.created_at, s1.id
                   ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS sess_start
      FROM s1
  ), s3 AS (
    SELECT s2.*,
           first_value(s2.page_url) OVER w AS first_url,
           first_value(s2.referrer_url) OVER w AS first_ref
      FROM s2
    WINDOW w AS (PARTITION BY s2.session_id, s2.sess_start ORDER BY s2.created_at, s2.id
                 ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
  )
  UPDATE public.tracking_events t
     SET is_bot      = t.is_bot OR public.analytics_is_bot_ua(t.user_agent),
         device_type = coalesce(t.device_type, public.analytics_ua_device(t.user_agent, t.screen_width)),
         browser     = coalesce(t.browser, public.analytics_ua_browser(t.user_agent)),
         os          = coalesce(t.os, public.analytics_ua_os(t.user_agent)),
         is_internal = t.is_internal
                       OR (t.user_id IS NOT NULL AND t.user_id IN (SELECT iu.id FROM iu))
                       OR public.analytics_is_internal_path(public.analytics_path(t.page_url))
                       OR (t.host IS NOT NULL AND NOT public.analytics_is_production_host(t.host))
                       OR (t.anon_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.analytics_internal_devices d WHERE d.anon_id = t.anon_id)),
         is_dup      = t.is_dup OR (s3.event_type = 'page_view' AND s3.prev_same IS NOT NULL
                                    AND s3.created_at - s3.prev_same <= interval '3 seconds'),
         session_key = coalesce(t.session_key, md5(s3.session_id || ':' || s3.sess_start::text)::uuid),
         landing_path = CASE WHEN t.session_key IS NULL THEN coalesce(t.landing_path, public.analytics_path(s3.first_url)) ELSE t.landing_path END,
         first_referrer_host = CASE WHEN t.session_key IS NULL
                                    THEN coalesce(t.first_referrer_host, public.analytics_clean_referrer_host(public.analytics_url_host(s3.first_ref)))
                                    ELSE t.first_referrer_host END,
         utm_source   = CASE WHEN t.session_key IS NULL THEN coalesce(t.utm_source, public.analytics_query_param(s3.first_url, 'utm_source')) ELSE t.utm_source END,
         utm_medium   = CASE WHEN t.session_key IS NULL THEN coalesce(t.utm_medium, public.analytics_query_param(s3.first_url, 'utm_medium')) ELSE t.utm_medium END,
         utm_campaign = CASE WHEN t.session_key IS NULL THEN coalesce(t.utm_campaign, public.analytics_query_param(s3.first_url, 'utm_campaign')) ELSE t.utm_campaign END
    FROM s3
   WHERE t.id = s3.id;
  GET DIAGNOSTICS v_main = ROW_COUNT;

  UPDATE public.tracking_events t
     SET source_channel = public.analytics_classify_channel(t.first_referrer_host, t.utm_source, t.utm_medium)
   WHERE t.source_channel IS NULL AND t.created_at >= p_since;
  GET DIAGNOSTICS v_chan = ROW_COUNT;

  RETURN jsonb_build_object('anon_ids_set', v_anon, 'internal_devices_added', v_dev,
                            'rows_classified', v_main, 'channels_set', v_chan);
END;
$fn$;
REVOKE ALL ON FUNCTION public.analytics_backfill_events(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_backfill_events(timestamptz) TO service_role;

SELECT public.analytics_backfill_events('-infinity');

-- -----------------------------------------------------------------------------
-- 7. Clean views (service_role + SECURITY DEFINER RPCs only)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.analytics_clean_events AS
SELECT t.*
  FROM public.tracking_events t
 WHERE NOT t.is_bot AND NOT t.is_internal AND NOT t.is_dup;
COMMENT ON VIEW public.analytics_clean_events IS 'tracking_events minus bots, internal (team/hospital/admin) traffic and <3s duplicate page views.';

CREATE OR REPLACE VIEW public.analytics_students AS
SELECT p.id,
       p.full_name,
       u.email::text AS email,
       p.university,
       p.graduation_year,
       p.pre_med_track,
       p.major,
       p.city,
       p.state,
       p.clinical_hours,
       p.is_premium,
       p.premium_source::text AS premium_source,
       p.onboarding_complete,
       p.created_at,
       u.last_sign_in_at,
       u.email_confirmed_at
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
 WHERE NOT public.is_internal_user(p.id);
COMMENT ON VIEW public.analytics_students IS 'Student accounts only (internal/admin/hospital/clinic-staff/test accounts excluded). No phone/stripe/notes columns.';

REVOKE ALL ON public.analytics_clean_events FROM anon, authenticated;
REVOKE ALL ON public.analytics_students FROM anon, authenticated;
GRANT SELECT ON public.analytics_clean_events, public.analytics_students TO service_role;

-- -----------------------------------------------------------------------------
-- 8. Gate the pre-existing admin views (anon could SELECT them before)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.admin_unified_activity AS
SELECT u.*
  FROM (
    SELECT pe.id::text AS id,
           pe.created_at AS occurred_at,
           'platform'::text AS source,
           pe.event_type,
           pe.user_id,
           NULL::text AS actor_email,
           pe.entity_type,
           pe.entity_id,
           pe.metadata,
           pe.created_at,
           COALESCE(pe.actor_type, 'system'::text) AS actor_type,
           initcap(replace(pe.event_type, '_'::text, ' '::text)) AS description,
           pe.clinic_id
      FROM public.platform_events pe
    UNION ALL
    SELECT te.id::text,
           te.created_at,
           'tracking'::text,
           te.event_type,
           te.user_id,
           NULL::text,
           NULL::text,
           NULL::uuid,
           te.metadata,
           te.created_at,
           CASE WHEN te.user_id IS NOT NULL THEN 'student'::text ELSE 'guest'::text END,
           initcap(replace(te.event_type, '_'::text, ' '::text)),
           NULL::uuid
      FROM public.tracking_events te
     WHERE NOT te.is_bot AND NOT te.is_internal AND NOT te.is_dup
       AND te.event_type = ANY (ARRAY[
         'login', 'signup', 'signup_completed', 'email_verified', 'profile_completed',
         'guest_mode_entered', 'opportunity_saved', 'opportunity_unsaved', 'tracker_status_changed',
         'outbound_apply_click', 'apply_link_clicked', 'apply_started', 'apply_submitted',
         'hours_logged', 'checkout_started'
       ]::text[])
    UNION ALL
    SELECT al.id::text,
           al.created_at,
           'admin_log'::text,
           al.action_type,
           NULL::uuid,
           al.actor_email,
           al.target_type,
           NULL::uuid,
           al.metadata,
           al.created_at,
           'admin'::text,
           initcap(replace(al.action_type, '_'::text, ' '::text)) || COALESCE(' · '::text || al.target_type, ''::text),
           NULL::uuid
      FROM public.admin_activity_log al
  ) u
 WHERE public.analytics_is_admin_ctx();

REVOKE ALL ON public.admin_unified_activity FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.admin_unified_activity FROM authenticated;

-- admin_student_summary: keep its definition, add the admin gate around it.
DO $do$
DECLARE v_def text;
BEGIN
  IF to_regclass('public.admin_student_summary') IS NOT NULL THEN
    v_def := rtrim(trim(pg_get_viewdef('public.admin_student_summary'::regclass, true)), ';');
    IF position('analytics_is_admin_ctx' IN v_def) = 0 THEN
      EXECUTE format(
        'CREATE OR REPLACE VIEW public.admin_student_summary AS SELECT s.* FROM (%s) s WHERE public.analytics_is_admin_ctx()',
        v_def);
    END IF;
    EXECUTE 'REVOKE ALL ON public.admin_student_summary FROM anon';
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.admin_student_summary FROM authenticated';
  END IF;
END;
$do$;

-- -----------------------------------------------------------------------------
-- 9. Internal metric helpers (not callable by clients)
-- -----------------------------------------------------------------------------

-- Period metrics. All event metrics read analytics_clean_events; "students"
-- are analytics_students. Range is [p_since, p_until).
CREATE OR REPLACE FUNCTION public._analytics_period_metrics(p_since timestamptz, p_until timestamptz)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
  WITH st AS MATERIALIZED (
    SELECT s.id, s.created_at FROM public.analytics_students s
  ), ev AS MATERIALIZED (
    SELECT coalesce(e.anon_id::text, e.session_id) AS vkey,
           coalesce(e.session_key::text, e.session_id) AS skey,
           e.user_id, e.event_type, e.page_url, e.created_at
      FROM public.analytics_clean_events e
     WHERE e.created_at >= p_since AND e.created_at < p_until
       AND (e.user_id IS NULL OR e.user_id IN (SELECT st.id FROM st))
  )
  SELECT jsonb_build_object(
    'visitors',               (SELECT count(DISTINCT ev.vkey) FROM ev),
    'anon_visitors',          (SELECT count(DISTINCT ev.vkey) FROM ev WHERE ev.user_id IS NULL),
    'sessions',               (SELECT count(DISTINCT ev.skey) FROM ev),
    'page_views',             (SELECT count(*) FROM ev WHERE ev.event_type = 'page_view'),
    'new_signups',            (SELECT count(*) FROM st WHERE st.created_at >= p_since AND st.created_at < p_until),
    'active_students',        (SELECT count(DISTINCT ev.user_id) FROM ev WHERE ev.user_id IS NOT NULL),
    'returning_students',     (SELECT count(*) FROM (
                                 SELECT ev.user_id FROM ev WHERE ev.user_id IS NOT NULL
                                  GROUP BY ev.user_id
                                 HAVING count(DISTINCT (ev.created_at AT TIME ZONE 'UTC')::date) >= 2) r),
    'opportunity_views',      (SELECT count(*) FROM ev WHERE ev.event_type = 'opportunity_viewed'),
    'opportunity_page_views', (SELECT count(*) FROM ev WHERE ev.event_type = 'page_view'
                                 AND public.analytics_path(ev.page_url) ~ '^/opportunities/[^/]+$'),
    'searches',               (SELECT count(*) FROM ev WHERE ev.event_type = 'opportunity_search'),
    'outbound_apply_clicks',  (SELECT count(*) FROM ev WHERE ev.event_type = 'outbound_apply_click'),
    'apply_started',          (SELECT count(*) FROM ev WHERE ev.event_type IN ('apply_started', 'apply_link_clicked')),
    'saves',                  (SELECT count(*) FROM public.saved_opportunities so JOIN st ON st.id = so.user_id
                                WHERE so.created_at >= p_since AND so.created_at < p_until),
    'hours_logged',           (SELECT coalesce(sum(x.hours), 0) FROM public.experience_entries x JOIN st ON st.id = x.user_id
                                WHERE x.created_at >= p_since AND x.created_at < p_until),
    'hours_entries',          (SELECT count(*) FROM public.experience_entries x JOIN st ON st.id = x.user_id
                                WHERE x.created_at >= p_since AND x.created_at < p_until),
    'applications',           (SELECT count(*) FROM public.student_applications a JOIN st ON st.id = a.student_id
                                WHERE a.submitted_at >= p_since AND a.submitted_at < p_until)
  )
$fn$;

-- First touch for one student: earliest non-bot, non-dup event on any browser
-- (anon_id) the student ever used, up to 1 day after signup.
CREATE OR REPLACE FUNCTION public._analytics_first_touch(p_user_id uuid, p_signed_up_at timestamptz)
RETURNS TABLE (
  first_seen_at timestamptz, source_channel text, first_referrer_host text,
  utm_source text, utm_medium text, utm_campaign text, landing_path text,
  device_type text, country text, ai_assistant text, stitched boolean
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT e.created_at, coalesce(e.source_channel, 'unknown'), e.first_referrer_host,
         e.utm_source, e.utm_medium, e.utm_campaign, e.landing_path,
         e.device_type, e.country,
         public.analytics_ai_assistant(e.first_referrer_host, e.utm_source),
         (e.user_id IS NULL)
    FROM public.tracking_events e
   WHERE NOT e.is_bot AND NOT e.is_dup
     AND (e.user_id = p_user_id
          OR e.anon_id IN (SELECT a.anon_id FROM public.tracking_events a
                            WHERE a.user_id = p_user_id AND a.anon_id IS NOT NULL))
     AND e.created_at <= p_signed_up_at + interval '1 day'
   ORDER BY e.created_at ASC
   LIMIT 1
$fn$;

CREATE OR REPLACE FUNCTION public._analytics_signup_touch(p_since timestamptz, p_until timestamptz)
RETURNS TABLE (
  user_id uuid, signed_up_at timestamptz, source_channel text, first_referrer_host text,
  utm_source text, utm_medium text, utm_campaign text, landing_path text,
  device_type text, country text, ai_assistant text, stitched boolean
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT s.id, s.created_at, coalesce(ft.source_channel, 'unknown'), ft.first_referrer_host,
         ft.utm_source, ft.utm_medium, ft.utm_campaign, ft.landing_path,
         ft.device_type, ft.country, ft.ai_assistant, coalesce(ft.stitched, false)
    FROM public.analytics_students s
    LEFT JOIN LATERAL public._analytics_first_touch(s.id, s.created_at) ft ON true
   WHERE s.created_at >= p_since AND s.created_at < p_until
$fn$;

REVOKE ALL ON FUNCTION public._analytics_period_metrics(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._analytics_first_touch(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._analytics_signup_touch(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._analytics_period_metrics(timestamptz, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public._analytics_first_touch(uuid, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public._analytics_signup_touch(timestamptz, timestamptz) TO service_role;

-- -----------------------------------------------------------------------------
-- 10. Admin RPCs
-- -----------------------------------------------------------------------------

-- get_student_overview: KPI tiles for [p_since, p_until) plus the previous
-- period of equal length under "previous".
CREATE OR REPLACE FUNCTION public.get_student_overview(
  p_since timestamptz DEFAULT now() - interval '30 days',
  p_until timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_since timestamptz := coalesce(p_since, now() - interval '30 days');
  v_until timestamptz := coalesce(p_until, now());
  v_len interval;
  v_cur jsonb;
  v_prev jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();
  IF v_until <= v_since THEN
    RAISE EXCEPTION 'p_until must be after p_since';
  END IF;
  v_len := v_until - v_since;
  v_cur := public._analytics_period_metrics(v_since, v_until);
  v_prev := public._analytics_period_metrics(v_since - v_len, v_since);

  v_cur := v_cur || jsonb_build_object('visitor_to_signup_rate',
    round((v_cur ->> 'new_signups')::numeric / nullif((v_cur ->> 'anon_visitors')::numeric, 0), 4));
  v_prev := v_prev || jsonb_build_object('visitor_to_signup_rate',
    round((v_prev ->> 'new_signups')::numeric / nullif((v_prev ->> 'anon_visitors')::numeric, 0), 4));

  RETURN v_cur || jsonb_build_object(
    'since', v_since, 'until', v_until,
    'previous_since', v_since - v_len, 'previous_until', v_since,
    'previous', v_prev
  );
END;
$fn$;

-- get_student_timeseries: one row per bucket (UTC), zero-filled.
CREATE OR REPLACE FUNCTION public.get_student_timeseries(
  p_metric text,
  p_since timestamptz DEFAULT now() - interval '30 days',
  p_until timestamptz DEFAULT now(),
  p_granularity text DEFAULT 'day'
)
RETURNS TABLE (bucket timestamptz, value numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
SET timezone = 'UTC'
AS $fn$
#variable_conflict use_column
DECLARE
  v_g text := lower(coalesce(p_granularity, 'day'));
  v_m text := lower(coalesce(p_metric, ''));
  v_since timestamptz := coalesce(p_since, now() - interval '30 days');
  v_until timestamptz := coalesce(p_until, now());
  v_step interval;
BEGIN
  PERFORM public.analytics_assert_admin();
  IF v_g NOT IN ('hour', 'day', 'week', 'month') THEN
    RAISE EXCEPTION 'p_granularity must be hour|day|week|month';
  END IF;
  IF v_m NOT IN ('visitors', 'sessions', 'page_views', 'signups', 'active_students', 'opportunity_views',
                 'outbound_apply_clicks', 'searches', 'saves', 'hours_logged', 'applications', 'wau', 'mau') THEN
    RAISE EXCEPTION 'Unknown metric %', p_metric;
  END IF;
  IF v_until <= v_since THEN
    RAISE EXCEPTION 'p_until must be after p_since';
  END IF;
  v_step := ('1 ' || v_g)::interval;
  IF extract(epoch FROM (v_until - v_since)) / extract(epoch FROM v_step) > 1000 THEN
    RAISE EXCEPTION 'Too many buckets; use a coarser granularity';
  END IF;

  IF v_m IN ('wau', 'mau') THEN
    RETURN QUERY
    WITH st AS MATERIALIZED (
      SELECT s.id FROM public.analytics_students s
    ), ue AS MATERIALIZED (
      SELECT e.user_id, e.created_at
        FROM public.analytics_clean_events e
        JOIN st ON st.id = e.user_id
       WHERE e.created_at >= v_since - interval '30 days'
         AND e.created_at <  v_until
    )
    SELECT b.b,
           (SELECT count(DISTINCT ue.user_id)
              FROM ue
             WHERE ue.created_at <  least(b.b + v_step, v_until)
               AND ue.created_at >= least(b.b + v_step, v_until)
                                    - CASE WHEN v_m = 'wau' THEN interval '7 days' ELSE interval '30 days' END
           )::numeric
      FROM generate_series(date_trunc(v_g, v_since), v_until - interval '1 microsecond', v_step) AS b(b)
     ORDER BY 1;
    RETURN;
  END IF;

  RETURN QUERY
  WITH b AS (
    SELECT gs AS bk FROM generate_series(date_trunc(v_g, v_since), v_until - interval '1 microsecond', v_step) gs
  ), st AS MATERIALIZED (
    SELECT s.id, s.created_at FROM public.analytics_students s
  ), ev AS (
    SELECT date_trunc(v_g, e.created_at) AS bk,
           coalesce(e.anon_id::text, e.session_id) AS vkey,
           coalesce(e.session_key::text, e.session_id) AS skey,
           e.user_id, e.event_type
      FROM public.analytics_clean_events e
     WHERE v_m IN ('visitors', 'sessions', 'page_views', 'active_students', 'opportunity_views', 'outbound_apply_clicks', 'searches')
       AND e.created_at >= v_since AND e.created_at < v_until
       AND (e.user_id IS NULL OR e.user_id IN (SELECT st.id FROM st))
  ), agg AS (
    SELECT ev.bk,
           (CASE v_m
              WHEN 'visitors' THEN count(DISTINCT ev.vkey)
              WHEN 'sessions' THEN count(DISTINCT ev.skey)
              WHEN 'page_views' THEN count(*) FILTER (WHERE ev.event_type = 'page_view')
              WHEN 'active_students' THEN count(DISTINCT ev.user_id)
              WHEN 'opportunity_views' THEN count(*) FILTER (WHERE ev.event_type = 'opportunity_viewed')
              WHEN 'outbound_apply_clicks' THEN count(*) FILTER (WHERE ev.event_type = 'outbound_apply_click')
              WHEN 'searches' THEN count(*) FILTER (WHERE ev.event_type = 'opportunity_search')
            END)::numeric AS v
      FROM ev GROUP BY ev.bk
    UNION ALL
    SELECT date_trunc(v_g, st.created_at), count(*)::numeric
      FROM st WHERE v_m = 'signups' AND st.created_at >= v_since AND st.created_at < v_until
     GROUP BY 1
    UNION ALL
    SELECT date_trunc(v_g, so.created_at), count(*)::numeric
      FROM public.saved_opportunities so JOIN st ON st.id = so.user_id
     WHERE v_m = 'saves' AND so.created_at >= v_since AND so.created_at < v_until
     GROUP BY 1
    UNION ALL
    SELECT date_trunc(v_g, x.created_at), coalesce(sum(x.hours), 0)::numeric
      FROM public.experience_entries x JOIN st ON st.id = x.user_id
     WHERE v_m = 'hours_logged' AND x.created_at >= v_since AND x.created_at < v_until
     GROUP BY 1
    UNION ALL
    SELECT date_trunc(v_g, a.submitted_at), count(*)::numeric
      FROM public.student_applications a JOIN st ON st.id = a.student_id
     WHERE v_m = 'applications' AND a.submitted_at >= v_since AND a.submitted_at < v_until
     GROUP BY 1
  )
  SELECT b.bk, coalesce(sum(agg.v), 0)::numeric
    FROM b LEFT JOIN agg ON agg.bk = b.bk
   GROUP BY b.bk
   ORDER BY b.bk;
END;
$fn$;

-- get_acquisition: sessions/visitors by first-touch dimension, plus signups
-- attributed by browser stitching (anon_id), top 25 per dimension.
CREATE OR REPLACE FUNCTION public.get_acquisition(
  p_since timestamptz DEFAULT now() - interval '30 days',
  p_until timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_since timestamptz := coalesce(p_since, now() - interval '30 days');
  v_until timestamptz := coalesce(p_until, now());
  v_dims jsonb;
  v_totals jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();

  WITH ev AS (
    SELECT coalesce(e.session_key::text, e.session_id) AS skey,
           coalesce(e.anon_id::text, e.session_id) AS vkey,
           e.source_channel, e.first_referrer_host, e.utm_source, e.utm_campaign,
           e.landing_path, e.device_type, e.country, e.created_at
      FROM public.analytics_clean_events e
     WHERE e.created_at >= v_since AND e.created_at < v_until
  ), sess AS MATERIALIZED (
    SELECT DISTINCT ON (ev.skey) ev.*
      FROM ev ORDER BY ev.skey, ev.created_at
  ), su AS MATERIALIZED (
    SELECT * FROM public._analytics_signup_touch(v_since, v_until)
  ), a AS (
    SELECT d.dim, d.k, s.vkey
      FROM sess s
     CROSS JOIN LATERAL (VALUES
       ('channel',      coalesce(s.source_channel, 'unknown')),
       ('referrer',     coalesce(s.first_referrer_host, '(direct)')),
       ('utm_source',   coalesce(s.utm_source, '(none)')),
       ('utm_campaign', coalesce(s.utm_campaign, '(none)')),
       ('landing_path', coalesce(s.landing_path, '(unknown)')),
       ('device',       coalesce(s.device_type, 'unknown')),
       ('country',      coalesce(s.country, '(unknown)')),
       ('ai_assistant', public.analytics_ai_assistant(s.first_referrer_host, s.utm_source))
     ) AS d(dim, k)
     WHERE d.k IS NOT NULL
  ), ag AS (
    SELECT a.dim, a.k, count(*) AS sessions, count(DISTINCT a.vkey) AS visitors FROM a GROUP BY a.dim, a.k
  ), b AS (
    SELECT d.dim, d.k
      FROM su
     CROSS JOIN LATERAL (VALUES
       ('channel',      coalesce(su.source_channel, 'unknown')),
       ('referrer',     coalesce(su.first_referrer_host, '(direct)')),
       ('utm_source',   coalesce(su.utm_source, '(none)')),
       ('utm_campaign', coalesce(su.utm_campaign, '(none)')),
       ('landing_path', coalesce(su.landing_path, '(unknown)')),
       ('device',       coalesce(su.device_type, 'unknown')),
       ('country',      coalesce(su.country, '(unknown)')),
       ('ai_assistant', su.ai_assistant)
     ) AS d(dim, k)
     WHERE d.k IS NOT NULL
  ), bg AS (
    SELECT b.dim, b.k, count(*) AS signups FROM b GROUP BY b.dim, b.k
  ), j AS (
    SELECT coalesce(ag.dim, bg.dim) AS dim, coalesce(ag.k, bg.k) AS k,
           coalesce(ag.sessions, 0) AS sessions, coalesce(ag.visitors, 0) AS visitors,
           coalesce(bg.signups, 0) AS signups
      FROM ag FULL JOIN bg ON ag.dim = bg.dim AND ag.k = bg.k
  ), ranked AS (
    SELECT j.*, row_number() OVER (PARTITION BY j.dim ORDER BY j.sessions DESC, j.signups DESC, j.k) AS rn FROM j
  ), per_dim AS (
    SELECT r.dim,
           jsonb_agg(jsonb_build_object('key', r.k, 'sessions', r.sessions, 'visitors', r.visitors, 'signups', r.signups)
                     ORDER BY r.rn) AS items
      FROM ranked r WHERE r.rn <= 25 GROUP BY r.dim
  )
  SELECT coalesce(jsonb_object_agg(per_dim.dim, per_dim.items), '{}'::jsonb),
         jsonb_build_object(
           'sessions', (SELECT count(*) FROM sess),
           'visitors', (SELECT count(DISTINCT sess.vkey) FROM sess),
           'signups', (SELECT count(*) FROM su),
           'signups_stitched', (SELECT count(*) FROM su WHERE su.stitched),
           'signups_unattributed', (SELECT count(*) FROM su WHERE su.source_channel = 'unknown'))
    INTO v_dims, v_totals
    FROM per_dim;

  -- Ensure every key exists even when empty.
  v_dims := jsonb_build_object(
    'channel', '[]'::jsonb, 'referrer', '[]'::jsonb, 'utm_source', '[]'::jsonb, 'utm_campaign', '[]'::jsonb,
    'landing_path', '[]'::jsonb, 'device', '[]'::jsonb, 'country', '[]'::jsonb, 'ai_assistant', '[]'::jsonb
  ) || coalesce(v_dims, '{}'::jsonb);

  RETURN jsonb_build_object('since', v_since, 'until', v_until,
                            'totals', coalesce(v_totals, jsonb_build_object('sessions', 0, 'visitors', 0, 'signups', 0,
                                                                            'signups_stitched', 0, 'signups_unattributed', 0)))
         || v_dims;
END;
$fn$;

-- get_signup_funnel: visitor steps (distinct browsers in range) and student
-- steps (cohort of accounts created in range).
CREATE OR REPLACE FUNCTION public.get_signup_funnel(
  p_since timestamptz DEFAULT now() - interval '30 days',
  p_until timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_since timestamptz := coalesce(p_since, now() - interval '30 days');
  v_until timestamptz := coalesce(p_until, now());
  v_result jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();

  WITH ev AS (
    SELECT coalesce(e.anon_id::text, e.session_id) AS vkey, e.user_id, e.event_type,
           public.analytics_path(e.page_url) AS path, e.metadata
      FROM public.analytics_clean_events e
     WHERE e.created_at >= v_since AND e.created_at < v_until
  ), v AS (
    SELECT ev.vkey,
           bool_or(ev.event_type IN ('opportunity_viewed', 'opportunity_search')
                   OR (ev.event_type = 'page_view' AND (ev.path LIKE '/opportunities%' OR ev.path LIKE '/map%'))) AS viewed_opps,
           bool_or(ev.event_type = 'auth_viewed' OR (ev.event_type = 'page_view' AND ev.path LIKE '/auth%')) AS auth_viewed,
           bool_or(ev.event_type = 'signup_started') AS signup_started,
           bool_or(ev.event_type = 'guest_mode_entered'
                   OR (ev.event_type = 'page_view' AND ev.metadata ->> 'action' = 'guest_mode_entered')) AS guest
      FROM ev GROUP BY ev.vkey
  ), new_st AS MATERIALIZED (
    SELECT s.id, s.created_at, s.email_confirmed_at
      FROM public.analytics_students s
     WHERE s.created_at >= v_since AND s.created_at < v_until
  ), linked AS (
    -- browsers that belong to an account created in range
    SELECT DISTINCT coalesce(t.anon_id::text, t.session_id) AS vkey
      FROM public.tracking_events t JOIN new_st n ON n.id = t.user_id
  ), ever_identified AS (
    SELECT DISTINCT coalesce(t.anon_id::text, t.session_id) AS vkey
      FROM public.tracking_events t
     WHERE t.user_id IS NOT NULL
       AND coalesce(t.anon_id::text, t.session_id) IN (SELECT v.vkey FROM v WHERE v.guest)
  ), stu AS (
    SELECT n.id,
           (n.email_confirmed_at IS NOT NULL) AS verified,
           (EXISTS (SELECT 1 FROM public.saved_opportunities so
                     WHERE so.user_id = n.id AND so.created_at < n.created_at + interval '7 days')
            OR EXISTS (SELECT 1 FROM public.experience_entries x
                        WHERE x.user_id = n.id AND x.created_at < n.created_at + interval '7 days')) AS activated_7d,
           (EXISTS (SELECT 1 FROM public.tracking_events t
                     WHERE t.user_id = n.id AND t.event_type IN ('outbound_apply_click', 'apply_submitted'))
            OR EXISTS (SELECT 1 FROM public.student_applications a WHERE a.student_id = n.id)
            OR EXISTS (SELECT 1 FROM public.saved_opportunities so WHERE so.user_id = n.id AND so.applied IS TRUE)) AS applied
      FROM new_st n
  )
  SELECT jsonb_build_object(
    'since', v_since, 'until', v_until,
    'visitor_steps', jsonb_build_array(
      jsonb_build_object('key', 'landed',               'label', 'Visited the site',          'count', (SELECT count(*) FROM v)),
      jsonb_build_object('key', 'viewed_opportunities', 'label', 'Browsed opportunities',     'count', (SELECT count(*) FROM v WHERE v.viewed_opps)),
      jsonb_build_object('key', 'auth_viewed',          'label', 'Opened sign-up / sign-in',  'count', (SELECT count(*) FROM v WHERE v.auth_viewed)),
      jsonb_build_object('key', 'signup_started',       'label', 'Started sign-up',           'count', (SELECT count(*) FROM v WHERE v.signup_started)),
      jsonb_build_object('key', 'signed_up',            'label', 'Created an account',        'count', (SELECT count(*) FROM v WHERE v.vkey IN (SELECT linked.vkey FROM linked)))
    ),
    'student_steps', jsonb_build_array(
      jsonb_build_object('key', 'signed_up',    'label', 'New accounts',                         'count', (SELECT count(*) FROM stu)),
      jsonb_build_object('key', 'verified',     'label', 'Verified email',                       'count', (SELECT count(*) FROM stu WHERE stu.verified)),
      jsonb_build_object('key', 'activated_7d', 'label', 'Saved or logged hours within 7 days',  'count', (SELECT count(*) FROM stu WHERE stu.activated_7d)),
      jsonb_build_object('key', 'applied',      'label', 'Clicked apply / applied',              'count', (SELECT count(*) FROM stu WHERE stu.applied))
    ),
    'guest', jsonb_build_object(
      'entered',   (SELECT count(*) FROM v WHERE v.guest),
      'converted', (SELECT count(*) FROM ever_identified)
    )
  ) INTO v_result;

  RETURN v_result;
END;
$fn$;

-- get_content_engagement: what students look at, save, apply to and search.
CREATE OR REPLACE FUNCTION public.get_content_engagement(
  p_since timestamptz DEFAULT now() - interval '30 days',
  p_until timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_since timestamptz := coalesce(p_since, now() - interval '30 days');
  v_until timestamptz := coalesce(p_until, now());
  v_result jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();

  WITH st AS MATERIALIZED (
    SELECT s.id FROM public.analytics_students s
  ), ev AS MATERIALIZED (
    SELECT coalesce(e.anon_id::text, e.session_id) AS vkey, e.user_id, e.event_type, e.page_url, e.metadata
      FROM public.analytics_clean_events e
     WHERE e.created_at >= v_since AND e.created_at < v_until
       AND (e.user_id IS NULL OR e.user_id IN (SELECT st.id FROM st))
  ), opp_events AS (
    SELECT ev.metadata ->> 'opportunity_id' AS opp_id,
           count(*) FILTER (WHERE ev.event_type = 'opportunity_viewed') AS views,
           count(DISTINCT ev.vkey) FILTER (WHERE ev.event_type = 'opportunity_viewed') AS viewers,
           count(*) FILTER (WHERE ev.event_type = 'outbound_apply_click') AS apply_clicks
      FROM ev
     WHERE ev.event_type IN ('opportunity_viewed', 'outbound_apply_click')
       AND ev.metadata ? 'opportunity_id'
     GROUP BY 1
  ), opp_saves AS (
    SELECT so.opportunity_id::text AS opp_id, count(*) AS saves
      FROM public.saved_opportunities so JOIN st ON st.id = so.user_id
     WHERE so.created_at >= v_since AND so.created_at < v_until
     GROUP BY 1
  ), opp AS (
    SELECT coalesce(oe.opp_id, os.opp_id) AS opp_id,
           coalesce(oe.views, 0) AS views, coalesce(oe.viewers, 0) AS viewers,
           coalesce(os.saves, 0) AS saves, coalesce(oe.apply_clicks, 0) AS apply_clicks
      FROM opp_events oe FULL JOIN opp_saves os ON os.opp_id = oe.opp_id
  ), opp_top AS (
    SELECT o.opp_id, o.views, o.viewers, o.saves, o.apply_clicks,
           op.name, op.slug, op.type::text AS type,
           nullif(trim(split_part(op.location, ',', 1)), '') AS city,
           nullif(trim(split_part(op.location, ',', 2)), '') AS state
      FROM opp o LEFT JOIN public.opportunities op ON op.id::text = o.opp_id
     ORDER BY o.views DESC, o.saves DESC, o.apply_clicks DESC
     LIMIT 25
  ), searches AS (
    SELECT lower(trim(ev.metadata ->> 'query')) AS q,
           count(*) AS n,
           count(DISTINCT ev.vkey) AS visitors,
           round(avg(CASE WHEN (ev.metadata ->> 'result_count') ~ '^[0-9]+$'
                          THEN (ev.metadata ->> 'result_count')::numeric END), 1) AS avg_results,
           bool_or(ev.metadata ->> 'zero_results' = 'true' OR ev.metadata ->> 'result_count' = '0') AS any_zero
      FROM ev
     WHERE ev.event_type = 'opportunity_search' AND coalesce(trim(ev.metadata ->> 'query'), '') <> ''
     GROUP BY 1
  ), pages AS (
    SELECT regexp_replace(regexp_replace(public.analytics_path(ev.page_url),
             '^/apply/[^/]+', '/apply/:id'), '^/waitlist/[^/]+', '/waitlist/:slug') AS path,
           count(*) AS views, count(DISTINCT ev.vkey) AS visitors
      FROM ev WHERE ev.event_type = 'page_view'
     GROUP BY 1
  ), filters AS (
    SELECT coalesce(ev.metadata ->> 'filter', '(unknown)') AS filter, count(*) AS n, count(DISTINCT ev.vkey) AS visitors
      FROM ev WHERE ev.event_type = 'filter_changed' GROUP BY 1
  ), tools AS (
    SELECT coalesce(ev.metadata ->> 'tool', '(unknown)') AS tool, count(*) AS n, count(DISTINCT ev.vkey) AS visitors
      FROM ev WHERE ev.event_type = 'tool_used' GROUP BY 1
  )
  SELECT jsonb_build_object(
    'since', v_since, 'until', v_until,
    'top_opportunities', coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.views DESC, t.saves DESC, t.apply_clicks DESC) FROM opp_top t), '[]'::jsonb),
    'top_searches', coalesce((SELECT jsonb_agg(jsonb_build_object('query', s.q, 'count', s.n, 'visitors', s.visitors, 'avg_results', s.avg_results) ORDER BY s.n DESC)
                                FROM (SELECT * FROM searches ORDER BY n DESC LIMIT 25) s), '[]'::jsonb),
    'zero_result_searches', coalesce((SELECT jsonb_agg(jsonb_build_object('query', s.q, 'count', s.n, 'visitors', s.visitors) ORDER BY s.n DESC)
                                        FROM (SELECT * FROM searches WHERE any_zero ORDER BY n DESC LIMIT 25) s), '[]'::jsonb),
    'top_pages', coalesce((SELECT jsonb_agg(jsonb_build_object('path', p.path, 'views', p.views, 'visitors', p.visitors) ORDER BY p.views DESC)
                             FROM (SELECT * FROM pages ORDER BY views DESC LIMIT 30) p), '[]'::jsonb),
    'filter_usage', coalesce((SELECT jsonb_agg(jsonb_build_object('filter', f.filter, 'count', f.n, 'visitors', f.visitors) ORDER BY f.n DESC) FROM filters f), '[]'::jsonb),
    'tool_usage', coalesce((SELECT jsonb_agg(jsonb_build_object('tool', t.tool, 'count', t.n, 'visitors', t.visitors) ORDER BY t.n DESC) FROM tools t), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$fn$;

-- get_student_list: server-side paginated student directory.
-- p_segment: new | active | cooling | dormant | never | all/NULL
-- p_sort: last_seen (default) | joined | name | saves | hours | sessions | apply_clicks | applications
CREATE OR REPLACE FUNCTION public.get_student_list(
  p_search text DEFAULT NULL,
  p_segment text DEFAULT NULL,
  p_sort text DEFAULT 'last_seen',
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  user_id uuid, full_name text, email text, university text, graduation_year integer, state text,
  joined_at timestamptz, last_seen_at timestamptz, sessions_30d bigint, saves bigint, apply_clicks bigint,
  hours_logged numeric, applications bigint, is_premium boolean, segment text, total_count bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
#variable_conflict use_column
DECLARE
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_q text := nullif(trim(coalesce(p_search, '')), '');
  v_seg text := nullif(lower(coalesce(p_segment, '')), 'all');
  v_sort text := lower(coalesce(p_sort, 'last_seen'));
BEGIN
  PERFORM public.analytics_assert_admin();
  IF v_seg = '' THEN v_seg := NULL; END IF;
  IF v_seg IS NOT NULL AND v_seg NOT IN ('new', 'active', 'cooling', 'dormant', 'never') THEN
    RAISE EXCEPTION 'Unknown segment %', p_segment;
  END IF;

  RETURN QUERY
  WITH st AS MATERIALIZED (
    SELECT s.*
      FROM public.analytics_students s
     WHERE v_q IS NULL
        OR s.full_name ILIKE '%' || v_q || '%'
        OR s.email ILIKE '%' || v_q || '%'
        OR s.university ILIKE '%' || v_q || '%'
  ), ev AS (
    SELECT e.user_id AS uid,
           max(e.created_at) AS last_ev,
           count(DISTINCT coalesce(e.session_key::text, e.session_id)) FILTER (WHERE e.created_at >= now() - interval '30 days') AS s30,
           count(*) FILTER (WHERE e.event_type = 'outbound_apply_click') AS ac
      FROM public.analytics_clean_events e
     WHERE e.user_id IN (SELECT st.id FROM st)
     GROUP BY e.user_id
  ), sv AS (
    SELECT so.user_id AS uid, count(*) AS c FROM public.saved_opportunities so
     WHERE so.user_id IN (SELECT st.id FROM st) GROUP BY so.user_id
  ), hr AS (
    SELECT x.user_id AS uid, sum(coalesce(x.hours, 0)) AS h FROM public.experience_entries x
     WHERE x.user_id IN (SELECT st.id FROM st) GROUP BY x.user_id
  ), ap AS (
    SELECT a.student_id AS uid, count(*) AS c FROM public.student_applications a
     WHERE a.student_id IN (SELECT st.id FROM st) GROUP BY a.student_id
  ), r AS (
    SELECT st.id AS r_id, st.full_name AS r_name, st.email AS r_email, st.university AS r_uni,
           st.graduation_year AS r_grad, st.state AS r_state, st.created_at AS r_joined,
           CASE WHEN st.last_sign_in_at IS NULL AND ev.last_ev IS NULL THEN NULL
                ELSE greatest(coalesce(st.last_sign_in_at, '-infinity'::timestamptz), coalesce(ev.last_ev, '-infinity'::timestamptz)) END AS r_last,
           coalesce(ev.s30, 0)::bigint AS r_s30, coalesce(sv.c, 0)::bigint AS r_saves, coalesce(ev.ac, 0)::bigint AS r_ac,
           coalesce(hr.h, 0)::numeric AS r_hours, coalesce(ap.c, 0)::bigint AS r_apps, st.is_premium AS r_premium
      FROM st
      LEFT JOIN ev ON ev.uid = st.id
      LEFT JOIN sv ON sv.uid = st.id
      LEFT JOIN hr ON hr.uid = st.id
      LEFT JOIN ap ON ap.uid = st.id
  ), sg AS (
    SELECT r.*,
           CASE
             WHEN r.r_joined >= now() - interval '14 days' THEN 'new'
             WHEN r.r_last IS NULL OR r.r_last < r.r_joined + interval '1 day' THEN 'never'
             WHEN r.r_last >= now() - interval '7 days' THEN 'active'
             WHEN r.r_last >= now() - interval '30 days' THEN 'cooling'
             ELSE 'dormant'
           END AS r_segment
      FROM r
  ), f AS (
    SELECT sg.*, count(*) OVER () AS r_total
      FROM sg WHERE v_seg IS NULL OR sg.r_segment = v_seg
  )
  SELECT f.r_id, f.r_name, f.r_email, f.r_uni, f.r_grad, f.r_state, f.r_joined, f.r_last, f.r_s30, f.r_saves,
         f.r_ac, f.r_hours, f.r_apps, f.r_premium, f.r_segment, f.r_total
    FROM f
   ORDER BY
     CASE WHEN v_sort = 'name' THEN lower(f.r_name) END ASC NULLS LAST,
     CASE WHEN v_sort = 'joined' THEN f.r_joined END DESC NULLS LAST,
     CASE WHEN v_sort = 'saves' THEN f.r_saves END DESC NULLS LAST,
     CASE WHEN v_sort = 'hours' THEN f.r_hours END DESC NULLS LAST,
     CASE WHEN v_sort = 'sessions' THEN f.r_s30 END DESC NULLS LAST,
     CASE WHEN v_sort = 'apply_clicks' THEN f.r_ac END DESC NULLS LAST,
     CASE WHEN v_sort = 'applications' THEN f.r_apps END DESC NULLS LAST,
     f.r_last DESC NULLS LAST,
     f.r_joined DESC,
     f.r_id
   LIMIT v_limit OFFSET v_offset;
END;
$fn$;

-- get_student_detail: profile, first touch, stats and a unified timeline
-- (including pre-signup browsing on the same browser).
CREATE OR REPLACE FUNCTION public.get_student_detail(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, auth
AS $fn$
DECLARE
  v_joined timestamptz;
  v_result jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();
  SELECT p.created_at INTO v_joined FROM public.profiles p WHERE p.id = p_user_id;
  IF v_joined IS NULL THEN
    RETURN NULL;
  END IF;

  WITH anons AS (
    SELECT DISTINCT t.anon_id FROM public.tracking_events t
     WHERE t.user_id = p_user_id AND t.anon_id IS NOT NULL
  ), ce AS MATERIALIZED (
    SELECT e.*
      FROM public.analytics_clean_events e
     WHERE e.user_id = p_user_id
        OR (e.user_id IS NULL AND e.anon_id IN (SELECT anons.anon_id FROM anons))
  ), tl AS (
    SELECT ce.created_at AS occurred_at, 'event'::text AS kind, ce.event_type,
           public.analytics_path(ce.page_url) AS path, coalesce(ce.metadata, '{}'::jsonb) AS detail,
           (ce.user_id IS NULL) AS pre_signup
      FROM ce
    UNION ALL
    SELECT so.created_at, 'save', 'opportunity_saved', NULL,
           jsonb_build_object('opportunity_id', so.opportunity_id, 'name', o.name, 'status', so.status), false
      FROM public.saved_opportunities so LEFT JOIN public.opportunities o ON o.id = so.opportunity_id
     WHERE so.user_id = p_user_id
    UNION ALL
    SELECT x.created_at, 'hours', 'hours_logged', NULL,
           jsonb_build_object('hours', x.hours, 'activity_type', x.activity_type,
                              'organization', coalesce(o.name, x.custom_organization_name), 'entry_date', x.entry_date), false
      FROM public.experience_entries x LEFT JOIN public.opportunities o ON o.id = x.opportunity_id
     WHERE x.user_id = p_user_id
    UNION ALL
    SELECT a.submitted_at, 'application', 'apply_submitted', NULL,
           jsonb_build_object('position_id', a.position_id, 'status', a.status), false
      FROM public.student_applications a
     WHERE a.student_id = p_user_id
  )
  SELECT jsonb_build_object(
    'profile', (
      SELECT jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'email', u.email, 'university', p.university,
        'graduation_year', p.graduation_year, 'pre_med_track', p.pre_med_track, 'major', p.major,
        'city', p.city, 'state', p.state, 'clinical_hours', p.clinical_hours,
        'is_premium', p.is_premium, 'premium_source', p.premium_source,
        'created_at', p.created_at, 'last_sign_in_at', u.last_sign_in_at,
        'email_confirmed_at', u.email_confirmed_at, 'is_internal', public.is_internal_user(p.id))
        FROM public.profiles p LEFT JOIN auth.users u ON u.id = p.id
       WHERE p.id = p_user_id),
    'first_touch', (SELECT to_jsonb(ft) FROM public._analytics_first_touch(p_user_id, v_joined) ft),
    'stats', jsonb_build_object(
      'first_seen_at', (SELECT min(ce.created_at) FROM ce),
      'last_seen_at', (SELECT max(ce.created_at) FROM ce),
      'sessions', (SELECT count(DISTINCT coalesce(ce.session_key::text, ce.session_id)) FROM ce),
      'sessions_30d', (SELECT count(DISTINCT coalesce(ce.session_key::text, ce.session_id)) FROM ce WHERE ce.created_at >= now() - interval '30 days'),
      'page_views', (SELECT count(*) FROM ce WHERE ce.event_type = 'page_view'),
      'pre_signup_page_views', (SELECT count(*) FROM ce WHERE ce.event_type = 'page_view' AND ce.user_id IS NULL),
      'opportunity_views', (SELECT count(*) FROM ce WHERE ce.event_type = 'opportunity_viewed'),
      'outbound_apply_clicks', (SELECT count(*) FROM ce WHERE ce.event_type = 'outbound_apply_click'),
      'saves', (SELECT count(*) FROM public.saved_opportunities so WHERE so.user_id = p_user_id),
      'hours_logged', (SELECT coalesce(sum(x.hours), 0) FROM public.experience_entries x WHERE x.user_id = p_user_id),
      'applications', (SELECT count(*) FROM public.student_applications a WHERE a.student_id = p_user_id)),
    'timeline', coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.occurred_at DESC NULLS LAST)
                            FROM (SELECT * FROM tl ORDER BY tl.occurred_at DESC NULLS LAST LIMIT 300) t), '[]'::jsonb),
    'saves', coalesce((SELECT jsonb_agg(jsonb_build_object(
                         'opportunity_id', so.opportunity_id, 'name', o.name, 'location', o.location, 'slug', o.slug,
                         'status', so.status, 'applied', so.applied, 'created_at', so.created_at) ORDER BY so.created_at DESC)
                         FROM (SELECT * FROM public.saved_opportunities WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT 200) so
                         LEFT JOIN public.opportunities o ON o.id = so.opportunity_id), '[]'::jsonb),
    'experience', coalesce((SELECT jsonb_agg(jsonb_build_object(
                              'id', x.id, 'hours', x.hours, 'entry_date', x.entry_date, 'activity_type', x.activity_type,
                              'organization', coalesce(o.name, x.custom_organization_name), 'created_at', x.created_at) ORDER BY x.entry_date DESC)
                              FROM (SELECT * FROM public.experience_entries WHERE user_id = p_user_id ORDER BY entry_date DESC LIMIT 200) x
                              LEFT JOIN public.opportunities o ON o.id = x.opportunity_id), '[]'::jsonb),
    'applications', coalesce((SELECT jsonb_agg(jsonb_build_object(
                                'id', a.id, 'position_id', a.position_id, 'status', a.status,
                                'submitted_at', a.submitted_at, 'reviewed_at', a.reviewed_at) ORDER BY a.submitted_at DESC NULLS LAST)
                                FROM (SELECT * FROM public.student_applications WHERE student_id = p_user_id ORDER BY submitted_at DESC NULLS LAST LIMIT 100) a), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$fn$;

-- get_retention_cohorts: weekly signup cohorts x weeks since signup.
-- Activity = clean event, save, hours entry, or last sign-in in that week.
-- week_offset 0 is 100% by definition (the signup week).
CREATE OR REPLACE FUNCTION public.get_retention_cohorts(p_weeks integer DEFAULT 12)
RETURNS TABLE (cohort_week date, cohort_size bigint, week_offset integer, active_users bigint, retention numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, auth
SET timezone = 'UTC'
AS $fn$
#variable_conflict use_column
DECLARE
  v_w int := least(greatest(coalesce(p_weeks, 12), 1), 52);
BEGIN
  PERFORM public.analytics_assert_admin();

  RETURN QUERY
  WITH c AS MATERIALIZED (
    SELECT s.id AS uid, date_trunc('week', s.created_at)::date AS cw
      FROM public.analytics_students s
     WHERE s.created_at >= date_trunc('week', now()) - make_interval(weeks => v_w - 1)
  ), act AS (
    SELECT e.user_id AS uid, date_trunc('week', e.created_at)::date AS aw
      FROM public.analytics_clean_events e WHERE e.user_id IN (SELECT c.uid FROM c)
    UNION
    SELECT so.user_id, date_trunc('week', so.created_at)::date
      FROM public.saved_opportunities so WHERE so.user_id IN (SELECT c.uid FROM c)
    UNION
    SELECT x.user_id, date_trunc('week', x.created_at)::date
      FROM public.experience_entries x WHERE x.user_id IN (SELECT c.uid FROM c)
    UNION
    SELECT u.id, date_trunc('week', u.last_sign_in_at)::date
      FROM auth.users u WHERE u.id IN (SELECT c.uid FROM c) AND u.last_sign_in_at IS NOT NULL
  ), sizes AS (
    SELECT c.cw, count(*) AS n FROM c GROUP BY c.cw
  ), grid AS (
    SELECT sz.cw, sz.n, o.off
      FROM sizes sz CROSS JOIN generate_series(0, v_w - 1) AS o(off)
     WHERE sz.cw + (o.off * 7) <= current_date
  ), hits AS (
    SELECT c.cw, ((a.aw - c.cw) / 7)::int AS off, count(DISTINCT c.uid) AS n
      FROM c JOIN act a ON a.uid = c.uid AND a.aw >= c.cw
     GROUP BY 1, 2
  )
  SELECT g.cw, g.n::bigint, g.off::int,
         (CASE WHEN g.off = 0 THEN g.n ELSE coalesce(h.n, 0) END)::bigint,
         round((CASE WHEN g.off = 0 THEN g.n ELSE coalesce(h.n, 0) END)::numeric / nullif(g.n, 0), 4)
    FROM grid g LEFT JOIN hits h ON h.cw = g.cw AND h.off = g.off
   ORDER BY g.cw, g.off;
END;
$fn$;

-- get_data_health: freshness, filtering rates and gaps (for the trust strip).
CREATE OR REPLACE FUNCTION public.get_data_health()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
SET timezone = 'UTC'
AS $fn$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();

  WITH w AS MATERIALIZED (
    SELECT t.event_type, t.is_bot, t.is_internal, t.is_dup
      FROM public.tracking_events t WHERE t.created_at >= now() - interval '7 days'
  ), days AS (
    SELECT d::date AS day FROM generate_series(current_date - 90, current_date - 1, interval '1 day') d
  ), daily AS (
    SELECT e.created_at::date AS day, count(*) AS n
      FROM public.analytics_clean_events e
     WHERE e.created_at >= (current_date - 90) AND e.created_at < current_date
     GROUP BY 1
  ), z AS (
    SELECT days.day FROM days LEFT JOIN daily ON daily.day = days.day WHERE coalesce(daily.n, 0) = 0
  ), isl AS (
    SELECT min(q.day) AS start_day, max(q.day) AS end_day, count(*) AS n_days
      FROM (SELECT z.day, z.day - (row_number() OVER (ORDER BY z.day))::int AS grp FROM z) q
     GROUP BY q.grp
  ), totals AS (
    SELECT count(*) AS total,
           count(*) FILTER (WHERE t.is_bot) AS bot,
           count(*) FILTER (WHERE t.is_internal AND NOT t.is_bot) AS internal,
           count(*) FILTER (WHERE t.is_dup AND NOT t.is_bot AND NOT t.is_internal) AS dup,
           count(*) FILTER (WHERE NOT t.is_bot AND NOT t.is_internal AND NOT t.is_dup) AS clean,
           count(*) FILTER (WHERE t.event_id IS NOT NULL) AS v2,
           count(*) FILTER (WHERE t.session_key IS NULL) AS unsessionized,
           min(t.created_at) AS first_at,
           max(t.created_at) AS last_at,
           max(t.created_at) FILTER (WHERE NOT t.is_bot AND NOT t.is_internal AND NOT t.is_dup) AS last_clean_at,
           max(t.created_at) FILTER (WHERE t.event_id IS NOT NULL) AS last_v2_at
      FROM public.tracking_events t
  )
  SELECT jsonb_build_object(
    'generated_at', now(),
    'first_event_at', totals.first_at,
    'last_event_at', totals.last_at,
    'last_clean_event_at', totals.last_clean_at,
    'last_v2_event_at', totals.last_v2_at,
    'totals', jsonb_build_object('events', totals.total, 'clean', totals.clean, 'bot', totals.bot,
                                 'internal', totals.internal, 'dup', totals.dup, 'v2_events', totals.v2,
                                 'unsessionized', totals.unsessionized),
    'last_7d', (SELECT jsonb_build_object(
                  'total', count(*),
                  'clean', count(*) FILTER (WHERE NOT w.is_bot AND NOT w.is_internal AND NOT w.is_dup),
                  'bot', count(*) FILTER (WHERE w.is_bot),
                  'internal', count(*) FILTER (WHERE w.is_internal AND NOT w.is_bot),
                  'dup', count(*) FILTER (WHERE w.is_dup AND NOT w.is_bot AND NOT w.is_internal),
                  'pct_filtered', round(100.0 * count(*) FILTER (WHERE w.is_bot OR w.is_internal OR w.is_dup) / nullif(count(*), 0), 1),
                  'pct_bot', round(100.0 * count(*) FILTER (WHERE w.is_bot) / nullif(count(*), 0), 1),
                  'pct_internal', round(100.0 * count(*) FILTER (WHERE w.is_internal AND NOT w.is_bot) / nullif(count(*), 0), 1),
                  'pct_dup', round(100.0 * count(*) FILTER (WHERE w.is_dup AND NOT w.is_bot AND NOT w.is_internal) / nullif(count(*), 0), 1))
                FROM w),
    'event_types_7d', coalesce((SELECT jsonb_object_agg(q.event_type, q.n) FROM (
                         SELECT w.event_type, count(*) AS n FROM w
                          WHERE NOT w.is_bot AND NOT w.is_internal AND NOT w.is_dup GROUP BY w.event_type) q), '{}'::jsonb),
    'zero_days_90d', (SELECT count(*) FROM z),
    'zero_day_ranges', coalesce((SELECT jsonb_agg(jsonb_build_object('start', isl.start_day, 'end', isl.end_day, 'days', isl.n_days)
                                                  ORDER BY isl.start_day) FROM isl), '[]'::jsonb),
    'known_gaps', jsonb_build_array(jsonb_build_object(
                    'start', '2026-10-30', 'end', '2026-11-23',
                    'note', 'No rows in any table (outage or restore gap). Metrics covering this window are under-counted.')),
    'students', (SELECT count(*) FROM public.analytics_students),
    'internal_accounts', (SELECT count(*) FROM public.profiles p WHERE public.is_internal_user(p.id))
  ) INTO v_result
  FROM totals;

  RETURN v_result;
END;
$fn$;

-- Grants for the admin RPCs: authenticated (guarded inside) + service_role.
DO $do$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN ('get_student_overview', 'get_student_timeseries', 'get_acquisition', 'get_signup_funnel',
                         'get_content_engagement', 'get_student_list', 'get_student_detail',
                         'get_retention_cohorts', 'get_data_health')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.sig);
  END LOOP;
END;
$do$;
