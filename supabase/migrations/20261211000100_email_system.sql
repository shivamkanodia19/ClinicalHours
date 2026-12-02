-- Email system: per-type preferences, a send log for idempotency, and audience helpers.
--
-- Builds on what already exists (20261206000100 / 20261206000200):
--   * profiles.email_opt_in            legacy single "updates" flag (157 of 1,097 accounts say yes)
--   * email_unsubscribe_tokens         one opaque uuid per user, used in every unsubscribe link
--   * email_unsubscribe(token)         RPC behind the public /unsubscribe page
-- The token table is reused (no second token); email_unsubscribe() is extended to also set
-- email_preferences.unsubscribed_all so one click stops everything.
--
-- Defaults when a user has NO email_preferences row (nearly everyone today):
--   announcements = on   (one-off service notices, e.g. "we're back"; owner decision, see docs/product/2026-12-email-plan.md)
--   reminders     = on   (only ever sent for a follow-up date or deadline the student set themselves)
--   weekly_digest = off  (opt in)
--   openings      = off  (opt in; legacy email_opt_in=true users are backfilled to on below)

-- ── 1. email_preferences ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.email_preferences (
  user_id          uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  announcements    boolean NOT NULL DEFAULT true,
  reminders        boolean NOT NULL DEFAULT true,
  weekly_digest    boolean NOT NULL DEFAULT false,
  openings         boolean NOT NULL DEFAULT false,
  unsubscribed_all boolean NOT NULL DEFAULT false,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.email_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS email_preferences_owner_select ON public.email_preferences;
CREATE POLICY email_preferences_owner_select ON public.email_preferences
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- Rows are created lazily by the Settings page, so the owner may insert their own row.
DROP POLICY IF EXISTS email_preferences_owner_insert ON public.email_preferences;
CREATE POLICY email_preferences_owner_insert ON public.email_preferences
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS email_preferences_owner_update ON public.email_preferences;
CREATE POLICY email_preferences_owner_update ON public.email_preferences
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.email_preferences FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.email_preferences TO authenticated;

CREATE OR REPLACE FUNCTION public.email_preferences_touch() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS email_preferences_touch ON public.email_preferences;
CREATE TRIGGER email_preferences_touch BEFORE UPDATE ON public.email_preferences
  FOR EACH ROW EXECUTE FUNCTION public.email_preferences_touch();

-- People who already ticked "email me about new places near me" keep that choice as the openings toggle.
INSERT INTO public.email_preferences (user_id, openings)
SELECT id, true FROM public.profiles WHERE email_opt_in IS TRUE
ON CONFLICT (user_id) DO NOTHING;

-- ── 2. email_log (idempotency + audit; no client access) ──────────────────
CREATE TABLE IF NOT EXISTS public.email_log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('announcement','reminder','digest','openings','verification')),
  dedupe_key  text NOT NULL CHECK (char_length(dedupe_key) <= 200),
  subject     text,
  provider_id text,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  error       text,
  attempts    int  NOT NULL DEFAULT 1,
  meta        jsonb,
  claimed_at  timestamptz NOT NULL DEFAULT now(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, dedupe_key)
);
CREATE INDEX IF NOT EXISTS email_log_kind_key_idx ON public.email_log (kind, dedupe_key, status);

ALTER TABLE public.email_log ENABLE ROW LEVEL SECURITY;
-- No policies: only the service role (edge functions) reads or writes it.
REVOKE ALL ON public.email_log FROM anon, authenticated;

-- ── 3. Audience ───────────────────────────────────────────────────────────
-- Everyone who may receive mail of this kind. Excludes: internal/test/staff/hospital accounts,
-- addresses the student never verified (profiles.email_verified), anonymous guests, banned/deleted users, unsubscribed_all, and the type toggle being off.
CREATE OR REPLACE FUNCTION public.email_eligible(p_kind text)
RETURNS TABLE (user_id uuid, email text, full_name text, last_active timestamptz, city text, state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT u.id, u.email::text, p.full_name, u.last_sign_in_at, p.city, p.state
  FROM auth.users u
  JOIN public.profiles p ON p.id = u.id
  LEFT JOIN public.email_preferences e ON e.user_id = u.id
  WHERE u.email IS NOT NULL
    AND p.email_verified IS TRUE   -- the app's own verification flag (Google sign-ins are true); auth.users.email_confirmed_at is set for everyone
    AND u.deleted_at IS NULL
    AND (u.banned_until IS NULL OR u.banned_until < now())
    AND COALESCE(u.is_anonymous, false) = false
    AND NOT public.is_internal_user(u.id)
    AND NOT COALESCE(e.unsubscribed_all, false)
    AND CASE p_kind
          WHEN 'announcement' THEN COALESCE(e.announcements, true)
          WHEN 'reminder'     THEN COALESCE(e.reminders, true)
          WHEN 'digest'       THEN COALESCE(e.weekly_digest, false)
          WHEN 'openings'     THEN COALESCE(e.openings, false)
          ELSE false
        END
$$;

-- Eligible and not yet handled for (kind, dedupe_key): not sent, not mid-send, not failed 3 times.
CREATE OR REPLACE FUNCTION public.email_pending(p_kind text, p_dedupe_key text)
RETURNS TABLE (user_id uuid, email text, full_name text, last_active timestamptz, city text, state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT r.* FROM public.email_eligible(p_kind) r
  WHERE NOT EXISTS (
    SELECT 1 FROM public.email_log l
    WHERE l.user_id = r.user_id AND l.kind = p_kind AND l.dedupe_key = p_dedupe_key
      AND (l.status = 'sent'
           OR (l.status = 'pending' AND l.claimed_at > now() - interval '30 minutes')
           OR (l.status = 'failed' AND l.attempts >= 3))
  )
$$;

CREATE OR REPLACE FUNCTION public.email_audience_stats(p_kind text, p_dedupe_key text)
RETURNS TABLE (eligible bigint, remaining bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT (SELECT count(*) FROM public.email_eligible(p_kind)),
         (SELECT count(*) FROM public.email_pending(p_kind, p_dedupe_key))
$$;

-- One page of recipients, most recently active first, with their unsubscribe token (created on demand).
CREATE OR REPLACE FUNCTION public.email_audience_page(p_kind text, p_dedupe_key text, p_limit int DEFAULT 100)
RETURNS TABLE (user_id uuid, email text, full_name text, last_active timestamptz, city text, state text, token uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE n int := least(greatest(coalesce(p_limit, 100), 1), 1000);
BEGIN
  INSERT INTO public.email_unsubscribe_tokens (user_id)
  SELECT x.user_id FROM (
    SELECT q.user_id FROM public.email_pending(p_kind, p_dedupe_key) q
    ORDER BY q.last_active DESC NULLS LAST LIMIT n) x
  ON CONFLICT (user_id) DO NOTHING;

  RETURN QUERY
  SELECT q.user_id, q.email, q.full_name, q.last_active, q.city, q.state, t.token
  FROM (SELECT * FROM public.email_pending(p_kind, p_dedupe_key) pp
        ORDER BY pp.last_active DESC NULLS LAST LIMIT n) q
  JOIN public.email_unsubscribe_tokens t ON t.user_id = q.user_id
  ORDER BY q.last_active DESC NULLS LAST;
END; $$;

-- ── 4. Claim / mark (idempotent sends) ────────────────────────────────────
-- true  = this caller owns the send. false = someone already sent it (or is sending it now).
CREATE OR REPLACE FUNCTION public.email_claim(p_user_id uuid, p_kind text, p_dedupe_key text, p_subject text, p_meta jsonb DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.email_log AS l (user_id, kind, dedupe_key, subject, meta)
  VALUES (p_user_id, p_kind, p_dedupe_key, left(p_subject, 300), p_meta)
  ON CONFLICT (user_id, kind, dedupe_key) DO UPDATE
    SET status = 'pending', attempts = l.attempts + 1, claimed_at = now(), error = NULL,
        subject = excluded.subject, meta = COALESCE(excluded.meta, l.meta)
    WHERE (l.status = 'failed' AND l.attempts < 3)
       OR (l.status = 'pending' AND l.claimed_at < now() - interval '30 minutes');
  RETURN FOUND;
END; $$;

CREATE OR REPLACE FUNCTION public.email_mark(p_user_id uuid, p_kind text, p_dedupe_key text, p_status text, p_provider_id text DEFAULT NULL, p_error text DEFAULT NULL)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.email_log
  SET status = p_status, provider_id = p_provider_id, error = left(p_error, 500)
  WHERE user_id = p_user_id AND kind = p_kind AND dedupe_key = p_dedupe_key
$$;

-- A send that was stopped by a rate limit or quota (nothing left the building): free the claim so a later run retries it
-- without burning one of its 3 attempts.
CREATE OR REPLACE FUNCTION public.email_release(p_user_id uuid, p_kind text, p_dedupe_key text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.email_log
  WHERE user_id = p_user_id AND kind = p_kind AND dedupe_key = p_dedupe_key AND status = 'pending'
$$;

REVOKE ALL ON FUNCTION
  public.email_eligible(text), public.email_pending(text, text), public.email_audience_stats(text, text),
  public.email_audience_page(text, text, int), public.email_claim(uuid, text, text, text, jsonb),
  public.email_mark(uuid, text, text, text, text, text), public.email_release(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.email_eligible(text), public.email_pending(text, text), public.email_audience_stats(text, text),
  public.email_audience_page(text, text, int), public.email_claim(uuid, text, text, text, jsonb),
  public.email_mark(uuid, text, text, text, text, text), public.email_release(uuid, text, text)
  TO service_role;

-- ── 5. One unsubscribe stops everything ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.email_unsubscribe(p_token uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid;
BEGIN
  SELECT t.user_id INTO uid FROM public.email_unsubscribe_tokens t WHERE t.token = p_token;
  IF uid IS NULL THEN RETURN false; END IF;
  UPDATE public.profiles SET email_opt_in = false WHERE id = uid;
  INSERT INTO public.email_preferences (user_id, unsubscribed_all) VALUES (uid, true)
  ON CONFLICT (user_id) DO UPDATE SET unsubscribed_all = true;
  RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.email_unsubscribe(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.email_unsubscribe(uuid) TO anon, authenticated;
