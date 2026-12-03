-- Round 6: "Ask us to check" remembers its state on the server (docs/research/2026-12-persona-usability-round6.md, top fix 1).
-- NOT APPLIED. Additive and idempotent: one new read-only function, no table, column or policy changes.
-- Until it is applied the listing page falls back to what the browser remembers (localStorage), so shipping the UI first is safe.
--
-- What it returns for the signed-in student and one listing:
--   checked_at    the last finished read of the listing's page in the past `listing_hours` (24 h): a live check
--                 (check_listing_log outcome ok / unchanged) or the crawler's own read. This is exactly the rule claim_listing_check()
--                 uses to answer "cached", so the page hides the link precisely when the server would refuse another check.
--   requested_at  this student's own open request (status_check_requests, not handled) in the past 14 days: the window in which
--                 request_status_check() answers "already".
-- Both are null when there is nothing to show. A visitor without an account gets nulls (nothing is stored for them).

CREATE OR REPLACE FUNCTION public.my_listing_check_state(p_opportunity_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' SET statement_timeout = '3s' AS $$
DECLARE
  uid       uuid := auth.uid();
  lim       jsonb := public.listing_check_limits();
  v_checked timestamptz;
  v_req     timestamptz;
BEGIN
  IF uid IS NULL OR p_opportunity_id IS NULL THEN
    RETURN jsonb_build_object('checked_at', NULL, 'requested_at', NULL);
  END IF;

  SELECT greatest(
           (SELECT max(l.created_at) FROM public.check_listing_log l
             WHERE l.opportunity_id = p_opportunity_id AND l.outcome IN ('ok', 'unchanged')),
           (SELECT max(p.checked_at) FROM crawl.page_opportunities po JOIN crawl.pages p ON p.id = po.page_id
             WHERE po.opportunity_id = p_opportunity_id AND po.coverage <> 'unverified'))
    INTO v_checked;
  IF v_checked IS NOT NULL AND v_checked <= now() - make_interval(hours => (lim ->> 'listing_hours')::int) THEN
    v_checked := NULL;
  END IF;

  SELECT max(r.created_at) INTO v_req
    FROM public.status_check_requests r
   WHERE r.user_id = uid AND r.opportunity_id = p_opportunity_id
     AND r.handled_at IS NULL AND r.created_at > now() - interval '14 days';

  RETURN jsonb_build_object('checked_at', v_checked, 'requested_at', v_req);
END $$;

REVOKE ALL ON FUNCTION public.my_listing_check_state(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_listing_check_state(uuid) TO authenticated;
