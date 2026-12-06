-- Email delivery tracking, a do-not-mail list, and a daily send count.
--
-- Before this, email_log only knew "sent" (Resend accepted it). A bounce or a spam complaint was
-- invisible, and the next campaign would mail the same dead address again. Now:
--   * email_log.status also takes delivered / bounced / complained (set by the resend-webhook function)
--   * email_suppressions holds addresses we must not mail again (hard bounce or complaint)
--   * email_eligible() skips suppressed addresses
--   * email_pending() treats the new statuses as "already handled" (otherwise a delivered row would be re-sent)
--   * email_sent_today() counts today's sends (UTC, same day boundary as Resend's quota)
--   * password_reset is a logged kind, so reset mail shows up in the same log
-- Idempotent. Apply by hand: supabase db query --linked -f supabase/migrations/20261225000100_email_delivery.sql

-- ── 1. email_log: more kinds and statuses, event columns ───────────────────
ALTER TABLE public.email_log DROP CONSTRAINT IF EXISTS email_log_kind_check;
ALTER TABLE public.email_log ADD CONSTRAINT email_log_kind_check
  CHECK (kind IN ('announcement','reminder','digest','openings','verification','saved_alert','password_reset'));

ALTER TABLE public.email_log DROP CONSTRAINT IF EXISTS email_log_status_check;
ALTER TABLE public.email_log ADD CONSTRAINT email_log_status_check
  CHECK (status IN ('pending','sent','failed','delivered','bounced','complained'));

ALTER TABLE public.email_log ADD COLUMN IF NOT EXISTS event_at timestamptz;
ALTER TABLE public.email_log ADD COLUMN IF NOT EXISTS bounce_type text;

CREATE INDEX IF NOT EXISTS email_log_provider_id_idx ON public.email_log (provider_id) WHERE provider_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_log_claimed_at_idx ON public.email_log (claimed_at);

-- ── 2. Do-not-mail list (no client access) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS public.email_suppressions (
  email       text PRIMARY KEY CHECK (email = lower(email) AND char_length(email) <= 254),
  reason      text NOT NULL CHECK (reason IN ('bounce','complaint','manual')),
  provider_id text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.email_suppressions ENABLE ROW LEVEL SECURITY;
-- No policies: only the service role (edge functions) reads or writes it.
REVOKE ALL ON public.email_suppressions FROM PUBLIC, anon, authenticated;

-- ── 3. Audience: skip suppressed addresses; new statuses count as handled ──
CREATE OR REPLACE FUNCTION public.email_eligible(p_kind text)
RETURNS TABLE (user_id uuid, email text, full_name text, last_active timestamptz, city text, state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT u.id, u.email::text, p.full_name, u.last_sign_in_at, p.city, p.state
  FROM auth.users u
  JOIN public.profiles p ON p.id = u.id
  LEFT JOIN public.email_preferences e ON e.user_id = u.id
  WHERE u.email IS NOT NULL
    AND p.email_verified IS TRUE
    AND u.deleted_at IS NULL
    AND (u.banned_until IS NULL OR u.banned_until < now())
    AND COALESCE(u.is_anonymous, false) = false
    AND NOT public.is_internal_user(u.id)
    AND NOT COALESCE(e.unsubscribed_all, false)
    AND NOT EXISTS (SELECT 1 FROM public.email_suppressions s WHERE s.email = lower(u.email::text))
    AND CASE p_kind
          WHEN 'announcement' THEN COALESCE(e.announcements, true)
          WHEN 'reminder'     THEN COALESCE(e.reminders, true)
          WHEN 'digest'       THEN COALESCE(e.weekly_digest, false)
          WHEN 'openings'     THEN COALESCE(e.openings, false)
          WHEN 'saved_alert'  THEN COALESCE(e.saved_alerts, true)
          ELSE false
        END
$$;

CREATE OR REPLACE FUNCTION public.email_pending(p_kind text, p_dedupe_key text)
RETURNS TABLE (user_id uuid, email text, full_name text, last_active timestamptz, city text, state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT r.* FROM public.email_eligible(p_kind) r
  WHERE NOT EXISTS (
    SELECT 1 FROM public.email_log l
    WHERE l.user_id = r.user_id AND l.kind = p_kind AND l.dedupe_key = p_dedupe_key
      AND (l.status IN ('sent','delivered','bounced','complained')
           OR (l.status = 'pending' AND l.claimed_at > now() - interval '30 minutes')
           OR (l.status = 'failed' AND l.attempts >= 3))
  )
$$;

-- ── 4. Delivery events from the provider ──────────────────────────────────
-- p_type: delivered | bounced | complained. A later, weaker event never overwrites a stronger one
-- (complained > bounced > delivered > sent). A permanent bounce or a complaint also suppresses the address.
-- Returns true when a log row matched.
CREATE OR REPLACE FUNCTION public.email_record_event(
  p_provider_id text, p_type text, p_at timestamptz DEFAULT now(), p_bounce_type text DEFAULT NULL, p_email text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE
  v_rank int := CASE p_type WHEN 'delivered' THEN 1 WHEN 'bounced' THEN 2 WHEN 'complained' THEN 3 ELSE 0 END;
  v_user uuid;
  v_email text := NULLIF(lower(btrim(COALESCE(p_email, ''))), '');
  v_hit boolean := false;
BEGIN
  IF v_rank = 0 OR COALESCE(p_provider_id, '') = '' THEN RETURN false; END IF;

  UPDATE public.email_log l
  SET status = p_type, event_at = COALESCE(p_at, now()), bounce_type = COALESCE(left(p_bounce_type, 40), l.bounce_type)
  WHERE l.provider_id = p_provider_id
    AND CASE l.status WHEN 'delivered' THEN 1 WHEN 'bounced' THEN 2 WHEN 'complained' THEN 3 ELSE 0 END < v_rank;
  v_hit := FOUND;
  -- Looked up apart from the update, so a repeated or out-of-order event still finds the address.
  SELECT l.user_id INTO v_user FROM public.email_log l WHERE l.provider_id = p_provider_id LIMIT 1;

  IF p_type = 'complained' OR (p_type = 'bounced' AND lower(COALESCE(p_bounce_type, 'permanent')) = 'permanent') THEN
    IF v_email IS NULL AND v_user IS NOT NULL THEN
      SELECT lower(u.email::text) INTO v_email FROM auth.users u WHERE u.id = v_user;
    END IF;
    IF v_email IS NOT NULL AND char_length(v_email) <= 254 THEN
      INSERT INTO public.email_suppressions (email, reason, provider_id)
      VALUES (v_email, CASE p_type WHEN 'complained' THEN 'complaint' ELSE 'bounce' END, p_provider_id)
      ON CONFLICT (email) DO UPDATE SET reason = EXCLUDED.reason, provider_id = EXCLUDED.provider_id
        WHERE public.email_suppressions.reason = 'bounce' AND EXCLUDED.reason = 'complaint';
    END IF;
  END IF;
  RETURN v_hit;
END; $$;

-- ── 5. Daily count and admin summary ──────────────────────────────────────
-- Mail that left today (UTC). Resend's free quota resets at midnight UTC.
CREATE OR REPLACE FUNCTION public.email_sent_today()
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::int FROM public.email_log
  WHERE claimed_at >= date_trunc('day', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc'
    AND (status IN ('sent','delivered','bounced','complained')
         -- a claim still being sent counts too, so two runs at once cannot both spend the same budget
         OR (status = 'pending' AND claimed_at > now() - interval '30 minutes'))
$$;

-- Logs one account email (verification, password reset) that was just sent. Each send gets its own row.
CREATE OR REPLACE FUNCTION public.email_log_transactional(p_user_id uuid, p_kind text, p_subject text, p_provider_id text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.email_log (user_id, kind, dedupe_key, subject, provider_id, status)
  SELECT p_user_id, p_kind, p_kind || ':' || gen_random_uuid()::text, left(p_subject, 300), p_provider_id, 'sent'
  WHERE p_kind IN ('verification','password_reset')
$$;

-- One row per kind and campaign for the Admin > Email page.
CREATE OR REPLACE FUNCTION public.email_delivery_summary(p_days int DEFAULT 30)
RETURNS TABLE (kind text, campaign text, subject text, total bigint, delivered bigint, bounced bigint,
               complained bigint, failed bigint, waiting bigint, last_sent timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT l.kind,
         CASE WHEN l.kind IN ('verification','password_reset') THEN l.kind ELSE l.dedupe_key END,
         max(l.subject),
         count(*) FILTER (WHERE l.status IN ('sent','delivered','bounced','complained')),
         count(*) FILTER (WHERE l.status = 'delivered'),
         count(*) FILTER (WHERE l.status = 'bounced'),
         count(*) FILTER (WHERE l.status = 'complained'),
         count(*) FILTER (WHERE l.status = 'failed'),
         count(*) FILTER (WHERE l.status = 'sent'),
         max(l.claimed_at)
  FROM public.email_log l
  WHERE l.claimed_at > now() - make_interval(days => least(greatest(COALESCE(p_days, 30), 1), 365))
  GROUP BY 1, 2
  ORDER BY max(l.claimed_at) DESC
  LIMIT 50
$$;

-- Addresses that bounced or complained, newest first, for the same page.
CREATE OR REPLACE FUNCTION public.email_problem_list(p_limit int DEFAULT 50)
RETURNS TABLE (email text, reason text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.email, s.reason, s.created_at FROM public.email_suppressions s
  ORDER BY s.created_at DESC LIMIT least(greatest(COALESCE(p_limit, 50), 1), 200)
$$;

REVOKE ALL ON FUNCTION
  public.email_record_event(text, text, timestamptz, text, text), public.email_sent_today(),
  public.email_log_transactional(uuid, text, text, text), public.email_delivery_summary(int),
  public.email_problem_list(int)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.email_record_event(text, text, timestamptz, text, text), public.email_sent_today(),
  public.email_log_transactional(uuid, text, text, text), public.email_delivery_summary(int),
  public.email_problem_list(int)
  TO service_role;
