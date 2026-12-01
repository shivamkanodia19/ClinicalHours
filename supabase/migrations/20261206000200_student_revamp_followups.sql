-- Student revamp follow-ups:
-- 1. Unsubscribe tokens move out of profiles (hospital admins can read applicant profiles).
--    Tokens are copied over first; the profiles column was added by 20261206000100 and never used to send.
-- 2. admin_active_user_ids: one DISTINCT query instead of paging tracking_events in the edge function.
-- 3. tracker_directory_status: one round trip for every directory row in a student's tracker.

-- ── 1. Unsubscribe tokens ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.email_unsubscribe_tokens (
  user_id    uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  token      uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.email_unsubscribe_tokens ENABLE ROW LEVEL SECURITY;
-- No policies: only the service role and SECURITY DEFINER functions touch it.
REVOKE ALL ON public.email_unsubscribe_tokens FROM anon, authenticated;

INSERT INTO public.email_unsubscribe_tokens (user_id, token)
SELECT id, email_unsubscribe_token FROM public.profiles
ON CONFLICT (user_id) DO NOTHING;

-- Returns a token per requested user, creating missing ones. Service role only.
CREATE OR REPLACE FUNCTION public.ensure_email_unsubscribe_tokens(p_user_ids uuid[])
RETURNS TABLE (r_user_id uuid, r_token uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.email_unsubscribe_tokens AS t (user_id)
  SELECT p.id FROM public.profiles p WHERE p.id = ANY (p_user_ids)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN QUERY
  SELECT t.user_id, t.token FROM public.email_unsubscribe_tokens t WHERE t.user_id = ANY (p_user_ids);
END; $$;
REVOKE ALL ON FUNCTION public.ensure_email_unsubscribe_tokens(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_email_unsubscribe_tokens(uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.email_unsubscribe(p_token uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  UPDATE public.profiles p SET email_opt_in = false
  FROM public.email_unsubscribe_tokens t
  WHERE t.token = p_token AND p.id = t.user_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n > 0;
END; $$;
REVOKE ALL ON FUNCTION public.email_unsubscribe(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.email_unsubscribe(uuid) TO anon, authenticated;

ALTER TABLE public.profiles DROP COLUMN IF EXISTS email_unsubscribe_token;

-- ── 2. Active users for mass-email audience ───────────────────────────────
-- Returns one array (not SETOF): PostgREST caps set-returning RPCs at max-rows (1000).
CREATE OR REPLACE FUNCTION public.admin_active_user_ids(p_days int)
RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(DISTINCT e.user_id), '{}')
  FROM public.tracking_events e
  WHERE e.user_id IS NOT NULL
    AND NOT e.is_bot AND NOT e.is_internal AND NOT e.is_dup
    AND e.created_at >= now() - make_interval(days => greatest(1, least(p_days, 365)));
$$;
REVOKE ALL ON FUNCTION public.admin_active_user_ids(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_active_user_ids(int) TO service_role;

-- ── 3. Batch directory status for the tracker ─────────────────────────────
CREATE OR REPLACE FUNCTION public.tracker_directory_status(p_slugs text[])
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT coalesce(jsonb_object_agg(s, public.mcp_get_opportunity(s)), '{}'::jsonb)
  FROM (SELECT DISTINCT s FROM unnest(p_slugs[1:200]) AS s WHERE s ~ '^[a-z0-9-]{3,120}$') x;  -- mcp_get_opportunity raises on other slugs
$$;
REVOKE ALL ON FUNCTION public.tracker_directory_status(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tracker_directory_status(text[]) TO authenticated;
