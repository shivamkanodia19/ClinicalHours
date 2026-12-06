-- Email engagement: opens, link clicks, and whether the student used the site after an email.
-- Date: 2026-12-06
-- Opens come from Resend's open pixel (webhook event email.opened). Apple Mail loads the pixel for
-- everyone, so opens are an estimate. Clicks come from our own redirect (edge function email-click):
-- links in campaign and alert mail point at it, it records the click and sends the student on.
-- "Used the site" means a clean tracking event by that student within 7 days after the email.
-- Idempotent. Admin reads go through service-role functions only.

ALTER TABLE public.email_log
  ADD COLUMN IF NOT EXISTS first_opened_at timestamptz,
  ADD COLUMN IF NOT EXISTS opens int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS first_clicked_at timestamptz,
  ADD COLUMN IF NOT EXISTS clicks int NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.email_clicks (
  id bigserial PRIMARY KEY,
  email_log_id uuid NOT NULL REFERENCES public.email_log(id) ON DELETE CASCADE,
  url text NOT NULL,
  -- A mail scanner (Outlook Safe Links, Proofpoint, ...) opening the link, not a person.
  likely_bot boolean NOT NULL DEFAULT false,
  clicked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_clicks_log_idx ON public.email_clicks (email_log_id, clicked_at);
ALTER TABLE public.email_clicks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_clicks FROM PUBLIC, anon, authenticated;

-- ── Delivery events, now with opens ─────────────────────────────────────────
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
  IF COALESCE(p_provider_id, '') = '' THEN RETURN false; END IF;

  -- An open also proves delivery when no delivery report came in.
  IF p_type = 'opened' THEN
    UPDATE public.email_log l
    SET opens = l.opens + 1,
        first_opened_at = COALESCE(l.first_opened_at, p_at, now()),
        status = CASE WHEN l.status = 'sent' THEN 'delivered' ELSE l.status END,
        event_at = CASE WHEN l.status = 'sent' THEN COALESCE(p_at, now()) ELSE l.event_at END
    WHERE l.provider_id = p_provider_id;
    RETURN FOUND;
  END IF;

  IF v_rank = 0 THEN RETURN false; END IF;

  UPDATE public.email_log l
  SET status = p_type, event_at = COALESCE(p_at, now()), bounce_type = COALESCE(left(p_bounce_type, 40), l.bounce_type)
  WHERE l.provider_id = p_provider_id
    AND CASE l.status WHEN 'delivered' THEN 1 WHEN 'bounced' THEN 2 WHEN 'complained' THEN 3 ELSE 0 END < v_rank;
  v_hit := FOUND;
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

-- ── One click on a tracked link ─────────────────────────────────────────────
-- Called by email-click after it checked the link's signature. A click within 30 seconds of sending,
-- or from a scanner user agent, is kept but marked likely_bot and not counted. At most 50 per email.
CREATE OR REPLACE FUNCTION public.email_record_click(
  p_user_id uuid, p_kind text, p_dedupe_key text, p_url text, p_bot boolean DEFAULT false)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_claimed timestamptz;
  v_bot boolean;
BEGIN
  SELECT l.id, l.claimed_at INTO v_id, v_claimed FROM public.email_log l
  WHERE l.user_id = p_user_id AND l.kind = p_kind AND l.dedupe_key = p_dedupe_key;
  IF v_id IS NULL THEN RETURN false; END IF;
  IF (SELECT count(*) FROM public.email_clicks c WHERE c.email_log_id = v_id) >= 50 THEN RETURN false; END IF;

  v_bot := COALESCE(p_bot, false) OR (now() - v_claimed < interval '30 seconds');
  INSERT INTO public.email_clicks (email_log_id, url, likely_bot) VALUES (v_id, left(COALESCE(p_url, ''), 500), v_bot);
  IF NOT v_bot THEN
    UPDATE public.email_log l
    SET clicks = l.clicks + 1,
        first_clicked_at = COALESCE(l.first_clicked_at, now()),
        status = CASE WHEN l.status = 'sent' THEN 'delivered' ELSE l.status END,
        event_at = CASE WHEN l.status = 'sent' THEN now() ELSE l.event_at END
    WHERE l.id = v_id;
  END IF;
  RETURN true;
END; $$;

-- ── Admin summary, now with opens, clicks and site use ─────────────────────
DROP FUNCTION IF EXISTS public.email_delivery_summary(int);
CREATE FUNCTION public.email_delivery_summary(p_days int DEFAULT 30)
RETURNS TABLE (kind text, campaign text, subject text, total bigint, delivered bigint, bounced bigint,
               complained bigint, failed bigint, waiting bigint, last_sent timestamptz,
               opened bigint, clicked bigint, visited bigint)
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
         max(l.claimed_at),
         count(*) FILTER (WHERE l.first_opened_at IS NOT NULL),
         count(*) FILTER (WHERE l.first_clicked_at IS NOT NULL),
         count(*) FILTER (WHERE l.status IN ('sent','delivered') AND EXISTS (
           SELECT 1 FROM public.tracking_events t
           WHERE t.user_id = l.user_id AND NOT t.is_bot AND NOT t.is_internal AND NOT t.is_dup
             AND t.created_at > l.claimed_at AND t.created_at < l.claimed_at + interval '7 days'))
  FROM public.email_log l
  WHERE l.claimed_at > now() - make_interval(days => least(greatest(COALESCE(p_days, 30), 1), 365))
  GROUP BY 1, 2
  ORDER BY max(l.claimed_at) DESC
  LIMIT 50
$$;

-- ── Recipients, now with engagement ────────────────────────────────────────
DROP FUNCTION IF EXISTS public.email_campaign_recipients(text, text, text, int, int);
CREATE FUNCTION public.email_campaign_recipients(
  p_kind text, p_campaign text, p_status text DEFAULT NULL, p_limit int DEFAULT 50, p_offset int DEFAULT 0)
RETURNS TABLE (id uuid, email text, full_name text, status text, bounce_type text, error text, attempts int,
               claimed_at timestamptz, event_at timestamptz, provider_id text,
               first_opened_at timestamptz, opens int, first_clicked_at timestamptz, clicks int,
               visited_at timestamptz, page_views bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT l.id, u.email::text, p.full_name, l.status, l.bounce_type, l.error, l.attempts, l.claimed_at, l.event_at, l.provider_id,
         l.first_opened_at, l.opens, l.first_clicked_at, l.clicks, v.first_at, COALESCE(v.page_views, 0)
  FROM public.email_log l
  LEFT JOIN auth.users u ON u.id = l.user_id
  LEFT JOIN public.profiles p ON p.id = l.user_id
  LEFT JOIN LATERAL (
    SELECT min(t.created_at) AS first_at, count(*) FILTER (WHERE t.event_type = 'page_view') AS page_views
    FROM public.tracking_events t
    WHERE t.user_id = l.user_id AND NOT t.is_bot AND NOT t.is_internal AND NOT t.is_dup
      AND t.created_at > l.claimed_at AND t.created_at < l.claimed_at + interval '7 days'
  ) v ON true
  WHERE l.kind = p_kind
    AND (l.kind IN ('verification','password_reset') OR l.dedupe_key = p_campaign)
    AND l.claimed_at > now() - interval '30 days'
    AND (p_status IS NULL OR l.status = p_status)
  ORDER BY (l.status IN ('bounced','complained','failed')) DESC, l.claimed_at DESC, l.id
  LIMIT least(greatest(COALESCE(p_limit, 50), 1), 200)
  OFFSET greatest(COALESCE(p_offset, 0), 0)
$$;

-- ── What one student did after one email ───────────────────────────────────
-- Their link clicks, then their first 40 site events in the 7 days after the email (paths only;
-- the tracker already strips query strings to a safe list).
CREATE OR REPLACE FUNCTION public.email_recipient_activity(p_log_id uuid)
RETURNS TABLE (source text, at timestamptz, what text, detail text, likely_bot boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  (SELECT 'click'::text, c.clicked_at, 'Clicked a link'::text, c.url, c.likely_bot
   FROM public.email_clicks c WHERE c.email_log_id = p_log_id
   ORDER BY c.clicked_at LIMIT 50)
  UNION ALL
  (SELECT 'site'::text, t.created_at, t.event_type, t.page_url, false
   FROM public.email_log l
   JOIN public.tracking_events t ON t.user_id = l.user_id
   WHERE l.id = p_log_id AND NOT t.is_bot AND NOT t.is_internal AND NOT t.is_dup
     AND t.created_at > l.claimed_at AND t.created_at < l.claimed_at + interval '7 days'
   ORDER BY t.created_at LIMIT 40)
  ORDER BY 2
$$;

REVOKE ALL ON FUNCTION
  public.email_record_event(text, text, timestamptz, text, text),
  public.email_record_click(uuid, text, text, text, boolean),
  public.email_delivery_summary(int),
  public.email_campaign_recipients(text, text, text, int, int),
  public.email_recipient_activity(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.email_record_event(text, text, timestamptz, text, text),
  public.email_record_click(uuid, text, text, text, boolean),
  public.email_delivery_summary(int),
  public.email_campaign_recipients(text, text, text, int, int),
  public.email_recipient_activity(uuid)
  TO service_role;
