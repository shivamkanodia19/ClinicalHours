-- Admin > Email: see who got each email and what happened to it.
--
-- email_campaign_recipients lists the log rows behind one row of the Delivery table (same 30-day window and the
-- same grouping as email_delivery_summary: account mail by kind, everything else by campaign key), with the
-- address and name, status, bounce type, error and times. Problems (bounced, spam, failed) come first.
-- p_status narrows it: delivered | bounced | complained | failed | sent (sent = no delivery report yet).
-- Service role only (the email-delivery function checks the caller is an admin).
-- Idempotent. Apply by hand: supabase db query --linked -f supabase/migrations/20261226000100_email_recipients.sql

CREATE OR REPLACE FUNCTION public.email_campaign_recipients(
  p_kind text, p_campaign text, p_status text DEFAULT NULL, p_limit int DEFAULT 50, p_offset int DEFAULT 0)
RETURNS TABLE (id uuid, email text, full_name text, status text, bounce_type text, error text, attempts int,
               claimed_at timestamptz, event_at timestamptz, provider_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT l.id, u.email::text, p.full_name, l.status, l.bounce_type, l.error, l.attempts, l.claimed_at, l.event_at, l.provider_id
  FROM public.email_log l
  LEFT JOIN auth.users u ON u.id = l.user_id
  LEFT JOIN public.profiles p ON p.id = l.user_id
  WHERE l.kind = p_kind
    AND (l.kind IN ('verification','password_reset') OR l.dedupe_key = p_campaign)
    AND l.claimed_at > now() - interval '30 days'
    AND (p_status IS NULL OR l.status = p_status)
  ORDER BY (l.status IN ('bounced','complained','failed')) DESC, l.claimed_at DESC, l.id
  LIMIT least(greatest(COALESCE(p_limit, 50), 1), 200)
  OFFSET greatest(COALESCE(p_offset, 0), 0)
$$;

REVOKE ALL ON FUNCTION public.email_campaign_recipients(text, text, text, int, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_recipients(text, text, text, int, int) TO service_role;
