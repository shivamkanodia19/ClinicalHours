-- Fix: /analytics/acquisition timed out (statement_timeout 8s for authenticated).
--
-- _analytics_first_touch filtered tracking_events with
--   user_id = X OR anon_id IN (anon ids seen for X)
-- which can't use an index, so every call scanned the whole table (~70ms).
-- get_acquisition calls it once per signup in the window: 30 days ≈ 100
-- signups ≈ 7s before anything else runs.
--
-- Same result, two index lookups instead: earliest event by user_id
-- (idx_tracking_events_user_created) and earliest event per stitched anon_id
-- (idx_tracking_events_anon_created), then take the earlier of those.
-- Verified identical output for every student signed up in the last 90 days.
-- CREATE OR REPLACE keeps the existing grants.

CREATE OR REPLACE FUNCTION public._analytics_first_touch(p_user_id uuid, p_signed_up_at timestamptz)
RETURNS TABLE (
  first_seen_at timestamptz, source_channel text, first_referrer_host text,
  utm_source text, utm_medium text, utm_campaign text, landing_path text,
  device_type text, country text, ai_assistant text, stitched boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT c.created_at, coalesce(c.source_channel, 'unknown'), c.first_referrer_host,
         c.utm_source, c.utm_medium, c.utm_campaign, c.landing_path,
         c.device_type, c.country,
         public.analytics_ai_assistant(c.first_referrer_host, c.utm_source),
         (c.user_id IS NULL)
    FROM (
      (SELECT e.created_at, e.source_channel, e.first_referrer_host, e.utm_source, e.utm_medium,
              e.utm_campaign, e.landing_path, e.device_type, e.country, e.user_id
         FROM public.tracking_events e
        WHERE e.user_id = p_user_id
          AND NOT e.is_bot AND NOT e.is_dup
          AND e.created_at <= p_signed_up_at + interval '1 day'
        ORDER BY e.created_at ASC
        LIMIT 1)
      UNION ALL
      (SELECT x.*
         FROM (SELECT DISTINCT a.anon_id FROM public.tracking_events a
                WHERE a.user_id = p_user_id AND a.anon_id IS NOT NULL) an
        CROSS JOIN LATERAL (
          SELECT e.created_at, e.source_channel, e.first_referrer_host, e.utm_source, e.utm_medium,
                 e.utm_campaign, e.landing_path, e.device_type, e.country, e.user_id
            FROM public.tracking_events e
           WHERE e.anon_id = an.anon_id
             AND NOT e.is_bot AND NOT e.is_dup
             AND e.created_at <= p_signed_up_at + interval '1 day'
           ORDER BY e.created_at ASC
           LIMIT 1
        ) x)
    ) c
   ORDER BY c.created_at ASC
   LIMIT 1
$$;
