-- Listing-page stickiness.
--
--   A. Live "Ask us to check": claim_listing_check() decides allow/deny in the database (limits, kill switch, per-host gap, one
--      in-flight check per listing); the check-listing edge function does the fetch and writes through check_listing_save().
--      Nothing here refreshes directory.entries_mv: the function returns the fresh result to the page and the scheduled
--      refresh (every 6 h) later agrees, because the write goes to the same crawl.pages / crawl.page_opportunities rows.
--   B. status_check_requests: the queue for listings with no stored page ("we've queued a search"), plus crawl_priority_requests()
--      for the crawler side (read-only) and an admin list.
--   C. listing_reports: the student survey. Answers are NEVER public: students read and write only their own rows; the team
--      reads them through admin-only functions (all answers, and one student's answers for the student page).
--
-- No email, no scheduling, no change to the crawler code or to any directory view. Safe to re-run.

SET lock_timeout = '5s';      -- a migration step that cannot get its lock in 5 s fails instead of queueing behind live traffic

-- ── 0. Limits and kill switch (change the numbers here, re-run this function) ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.listing_check_limits()
RETURNS jsonb
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'global_hour',     30,    -- live checks across everyone, per rolling hour
    'global_day',      200,   -- ... and per rolling 24 hours
    'requester_hour',  5,     -- per signed-in student (live checks need an account)
    'requester_day',   20,
    'listing_hours',   24,    -- one live check per listing per this many hours (else the cached result)
    'failure_hours',   6,     -- ... and a check that did NOT read the page (unreachable, robots, timeout, error) also blocks a retry this long
    'host_gap_seconds', 10,   -- one live fetch per target host per this many seconds
    'inflight_seconds', 60)   -- a "started" row younger than this counts as a check still running
$$;

CREATE TABLE IF NOT EXISTS public.listing_check_settings (
  id         boolean PRIMARY KEY DEFAULT true CHECK (id),     -- exactly one row
  enabled    boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.listing_check_settings (id, enabled) VALUES (true, true) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.listing_check_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.listing_check_settings FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.check_listing_log (
  id             bigserial PRIMARY KEY,
  opportunity_id uuid NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  requester      text NOT NULL CHECK (length(requester) <= 80),       -- 'u:<auth user id>'; no IP or header is ever stored
  hosts          text[] NOT NULL DEFAULT '{}',
  created_at     timestamptz NOT NULL DEFAULT now(),
  outcome        text NOT NULL DEFAULT 'started' CHECK (outcome IN ('started', 'ok', 'unchanged', 'unreachable', 'robots', 'error', 'timeout', 'queued')),
  ms             int
);
CREATE INDEX IF NOT EXISTS check_listing_log_created_idx ON public.check_listing_log (created_at);
CREATE INDEX IF NOT EXISTS check_listing_log_opp_idx ON public.check_listing_log (opportunity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS check_listing_log_req_idx ON public.check_listing_log (requester, created_at DESC);
ALTER TABLE public.check_listing_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.check_listing_log FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.check_listing_log_id_seq FROM PUBLIC, anon, authenticated;

-- ── 1. The listing's live result, as the directory would show it once refreshed ───────────────────────────────────────
-- Same inputs and ordering as the best-program lateral in directory.entries_mv (live view, one listing), same masking as the RPCs:
-- an unverified system page can only read "unknown" with no link; evidence and dates only for a known status.
CREATE OR REPLACE FUNCTION public.check_listing_result(p_opportunity_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' SET statement_timeout = '5s' AS $$
  SELECT coalesce(
    (SELECT jsonb_build_object(
        'status',     es.status,
        'stale',      coalesce(es.stale, false),
        'checked_on', (ps.checked_at AT TIME ZONE 'UTC')::date,
        'scope',      ps.scope,
        'evidence',   CASE WHEN es.status <> 'unknown' THEN directory._safe_text(ps.evidence, 200) END,
        'apply_url',  directory._safe_url(ps.apply_url),
        'opens_on',   CASE WHEN es.status <> 'unknown' THEN ps.opens_on END,
        'closes_on',  CASE WHEN es.status <> 'unknown' THEN ps.closes_on END)
       FROM directory.program_status_v ps
       CROSS JOIN LATERAL directory.effective_status(ps.raw_status, ps.opens_on, ps.closes_on, ps.checked_at, ps.confidence, directory._today()) es
      WHERE ps.opportunity_id = p_opportunity_id
      ORDER BY directory._source_rank(ps.source), directory._status_rank(es.status), ps.checked_at DESC NULLS LAST
      LIMIT 1),
    jsonb_build_object('status', 'unknown', 'stale', false, 'checked_on', NULL, 'scope', NULL, 'evidence', NULL, 'apply_url', NULL))
$$;

-- ── 2. claim_listing_check: ONE decision point. Allow = a "started" log row and everything the function needs to read. ─
-- Order matters for the connection pool: (1) cheap, lock-free refusals first (kill switch, listing, requester and global counts);
-- (2) only then pg_try_advisory_xact_lock (never a blocking lock: if another claim holds it the caller is told "claim_busy");
-- (3) under the lock the counts are checked again and the claim row is inserted; (4) the page list (the heavy part) is built only
-- after the claim succeeded. Deny paths write nothing and never lead to a fetch. Any error is a deny (fail closed).
-- Returns {allow, reason, ...}. reasons: ok, paused, unknown_listing, no_page, cached, recent_attempt, listing_busy, claim_busy,
-- requester_hour, requester_day, global_hour, global_day, host_busy, error. On allow also: log_id, before (result now), listing, pages[].
CREATE OR REPLACE FUNCTION public.claim_listing_check(p_opportunity_id uuid, p_requester text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET statement_timeout = '5s' AS $$
DECLARE
  lim      jsonb := public.listing_check_limits();
  req      text  := left(coalesce(p_requester, ''), 80);
  v_slug   text;
  v_name   text;
  v_pages  jsonb;
  v_hosts  text[];
  v_npages int;
  v_busy   int;
  v_log    bigint;
  v_last   timestamptz;
BEGIN
  -- Live checks are for signed-in students only: the requester is 'u:<auth user id>' and nothing else.
  IF req !~ '^u:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN jsonb_build_object('allow', false, 'reason', 'error'); END IF;

  -- (1) cheap and lock-free. The kill switch fails closed: a missing settings row means paused.
  IF NOT coalesce((SELECT s.enabled FROM public.listing_check_settings s WHERE s.id), false) THEN
    RETURN jsonb_build_object('allow', false, 'reason', 'paused');
  END IF;
  SELECT o.slug, o.name INTO v_slug, v_name FROM public.opportunities o WHERE o.id = p_opportunity_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('allow', false, 'reason', 'unknown_listing'); END IF;

  IF (SELECT count(*) FROM public.check_listing_log l WHERE l.requester = req AND l.created_at > now() - interval '1 hour') >= (lim ->> 'requester_hour')::int THEN
    RETURN jsonb_build_object('allow', false, 'reason', 'requester_hour', 'result', public.check_listing_result(p_opportunity_id));
  END IF;
  IF (SELECT count(*) FROM public.check_listing_log l WHERE l.requester = req AND l.created_at > now() - interval '1 day') >= (lim ->> 'requester_day')::int THEN
    RETURN jsonb_build_object('allow', false, 'reason', 'requester_day', 'result', public.check_listing_result(p_opportunity_id));
  END IF;
  IF (SELECT count(*) FROM public.check_listing_log l WHERE l.created_at > now() - interval '1 hour') >= (lim ->> 'global_hour')::int THEN
    RETURN jsonb_build_object('allow', false, 'reason', 'global_hour', 'result', public.check_listing_result(p_opportunity_id));
  END IF;
  IF (SELECT count(*) FROM public.check_listing_log l WHERE l.created_at > now() - interval '1 day') >= (lim ->> 'global_day')::int THEN
    RETURN jsonb_build_object('allow', false, 'reason', 'global_day', 'result', public.check_listing_result(p_opportunity_id));
  END IF;

  -- (2) never wait for the lock: a held lock is an immediate, cheap refusal
  IF NOT pg_try_advisory_xact_lock(hashtext('claim_listing_check')) THEN
    RETURN jsonb_build_object('allow', false, 'reason', 'claim_busy');
  END IF;

  -- (3) under the lock: the same counts again (another claim may have just landed), then the per-listing and per-host rules
  IF (SELECT count(*) FROM public.check_listing_log l WHERE l.requester = req AND l.created_at > now() - interval '1 hour') >= (lim ->> 'requester_hour')::int
     OR (SELECT count(*) FROM public.check_listing_log l WHERE l.requester = req AND l.created_at > now() - interval '1 day') >= (lim ->> 'requester_day')::int THEN
    RETURN jsonb_build_object('allow', false, 'reason', 'requester_hour', 'result', public.check_listing_result(p_opportunity_id));
  END IF;
  IF (SELECT count(*) FROM public.check_listing_log l WHERE l.created_at > now() - interval '1 hour') >= (lim ->> 'global_hour')::int THEN
    RETURN jsonb_build_object('allow', false, 'reason', 'global_hour', 'result', public.check_listing_result(p_opportunity_id));
  END IF;
  IF (SELECT count(*) FROM public.check_listing_log l WHERE l.created_at > now() - interval '1 day') >= (lim ->> 'global_day')::int THEN
    RETURN jsonb_build_object('allow', false, 'reason', 'global_day', 'result', public.check_listing_result(p_opportunity_id));
  END IF;

  -- the hosts of the (at most 2) stored https pages: cheap, no JSON built yet
  SELECT coalesce(array_agg(DISTINCT t.host), '{}'), count(*)::int INTO v_hosts, v_npages
  FROM (
    SELECT p.host
    FROM crawl.page_opportunities po
    JOIN crawl.pages p ON p.id = po.page_id
    WHERE po.opportunity_id = p_opportunity_id AND p.url ~ '^https://' AND p.tier IS NOT NULL
    ORDER BY (po.coverage <> 'unverified') DESC, (po.scope = 'facility') DESC, p.checked_at DESC NULLS LAST, p.id
    LIMIT 2
  ) t;
  IF v_npages = 0 THEN RETURN jsonb_build_object('allow', false, 'reason', 'no_page'); END IF;

  -- a check for this listing is running right now
  IF EXISTS (SELECT 1 FROM public.check_listing_log l WHERE l.opportunity_id = p_opportunity_id AND l.outcome = 'started'
             AND l.created_at > now() - make_interval(secs => (lim ->> 'inflight_seconds')::int)) THEN
    RETURN jsonb_build_object('allow', false, 'reason', 'listing_busy', 'result', public.check_listing_result(p_opportunity_id));
  END IF;
  -- a recent attempt that did not read the page (unreachable, robots, timeout, error, queued, or a claim that never finished)
  -- counts toward the per-listing limit too, for failure_hours: a broken site cannot be hammered
  IF EXISTS (SELECT 1 FROM public.check_listing_log l WHERE l.opportunity_id = p_opportunity_id
             AND l.created_at > now() - make_interval(hours => (lim ->> 'failure_hours')::int)
             AND (l.outcome IN ('unreachable', 'robots', 'timeout', 'error', 'queued')
                  OR (l.outcome = 'started' AND l.created_at < now() - make_interval(secs => (lim ->> 'inflight_seconds')::int)))) THEN
    RETURN jsonb_build_object('allow', false, 'reason', 'recent_attempt', 'result', public.check_listing_result(p_opportunity_id));
  END IF;
  -- one live check per listing per 24 h, and the crawler's own recent read counts too
  SELECT greatest(
           (SELECT max(l.created_at) FROM public.check_listing_log l WHERE l.opportunity_id = p_opportunity_id AND l.outcome IN ('ok', 'unchanged')),
           (SELECT max(p.checked_at) FROM crawl.page_opportunities po JOIN crawl.pages p ON p.id = po.page_id
             WHERE po.opportunity_id = p_opportunity_id AND po.coverage <> 'unverified')) INTO v_last;
  IF v_last IS NOT NULL AND v_last > now() - make_interval(hours => (lim ->> 'listing_hours')::int) THEN
    RETURN jsonb_build_object('allow', false, 'reason', 'cached', 'result', public.check_listing_result(p_opportunity_id));
  END IF;

  -- per-host politeness: seconds until the most recently used host is free again
  SELECT coalesce(max(ceil((lim ->> 'host_gap_seconds')::numeric - extract(epoch FROM now() - l.created_at))::int), 0) INTO v_busy
  FROM public.check_listing_log l
  WHERE l.created_at > now() - make_interval(secs => (lim ->> 'host_gap_seconds')::int) AND l.hosts && v_hosts;
  IF v_busy > 0 THEN
    RETURN jsonb_build_object('allow', false, 'reason', 'host_busy', 'retry_after', v_busy, 'result', public.check_listing_result(p_opportunity_id));
  END IF;

  INSERT INTO public.check_listing_log (opportunity_id, requester, hosts) VALUES (p_opportunity_id, req, v_hosts) RETURNING id INTO v_log;

  -- (4) the claim is ours: only now build the page list the function will read
  SELECT coalesce(jsonb_agg(t.page ORDER BY t.ord), '[]'::jsonb) INTO v_pages
  FROM (
    SELECT row_number() OVER (ORDER BY (po.coverage <> 'unverified') DESC, (po.scope = 'facility') DESC, p.checked_at DESC NULLS LAST, p.id) AS ord,
           jsonb_build_object(
             'id', p.id, 'url', p.url, 'host', p.host, 'system_key', p.system_key, 'page_kind', p.page_kind,
             'etag', p.etag, 'last_modified', p.last_modified, 'content_hash', p.content_hash, 'raw_status', p.raw_status,
             'opens_on', p.opens_on, 'closes_on', p.closes_on, 'apply_url', p.apply_url, 'platform', p.platform, 'min_age', p.min_age,
             'evidence', p.evidence, 'confidence', p.confidence, 'classifier_version', p.classifier_version,
             'manual_lock', p.manual_lock, 'tier', p.tier, 'source', p.source::text, 'last_changed_at', p.last_changed_at,
             'created_at', p.created_at, 'http_status', p.http_status, 'checked_at', p.checked_at,
             'members', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                           'id', m.opportunity_id::text, 'scope', m.scope, 'name', s.name, 'city', s.city,
                           'state_code', s.state_code::text, 'website_host', s.website_host, 'system_key', s.system_key)), '[]'::jsonb)
                         FROM crawl.page_opportunities m JOIN crawl.opportunity_sites s ON s.id = m.opportunity_id
                        WHERE m.page_id = p.id),
             'host_state', (SELECT jsonb_build_object('robots_txt', h.robots_txt, 'robots_fetched_at', h.robots_fetched_at,
                              'crawl_delay_s', h.crawl_delay_s, 'disallow_all', h.disallow_all, 'failures', h.consecutive_failures,
                              'blocked_until', h.blocked_until, 'block_reason', h.block_reason)
                            FROM crawl.hosts h WHERE h.host = p.host)) AS page
    FROM crawl.page_opportunities po
    JOIN crawl.pages p ON p.id = po.page_id
    WHERE po.opportunity_id = p_opportunity_id AND p.url ~ '^https://' AND p.tier IS NOT NULL
    ORDER BY 1 LIMIT 2
  ) t;
  RETURN jsonb_build_object('allow', true, 'reason', 'ok', 'log_id', v_log, 'before', public.check_listing_result(p_opportunity_id),
                            'listing', jsonb_build_object('slug', v_slug, 'name', v_name), 'pages', v_pages);
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('allow', false, 'reason', 'error');     -- fail closed
END $$;

CREATE OR REPLACE FUNCTION public.finish_listing_check(p_log_id bigint, p_outcome text, p_ms int)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' SET statement_timeout = '5s' AS $$
  UPDATE public.check_listing_log SET outcome = p_outcome, ms = least(greatest(coalesce(p_ms, 0), 0), 600000)
  WHERE id = p_log_id AND p_outcome IN ('ok', 'unchanged', 'unreachable', 'robots', 'error', 'timeout', 'queued')
$$;

-- Provenance for live checks. NULL = written by the scheduled crawler; 'on_demand' = a student's "Ask us to check".
-- Admins: select * from crawl.page_checks where source = 'on_demand' order by checked_at desc. The scheduled crawl overwrites the
-- page's status columns on its next fetch and writes its own (NULL source) row, so it always supersedes a live result.
ALTER TABLE crawl.page_checks ADD COLUMN IF NOT EXISTS source text;

-- The one small write transaction: mirrors PgStore.savePage (crawler/src/db.ts) for a successful read. The patch may only
-- name the columns the crawler itself writes after a fetch; a manual_lock page never gets status columns written.
-- p_coverage: [{opportunity_id, coverage}] for the page's members. p_review: review_queue reason or null.
CREATE OR REPLACE FUNCTION public.check_listing_save(p_page_id bigint, p_patch jsonb, p_check jsonb, p_coverage jsonb, p_review text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET statement_timeout = '5s' AS $$
DECLARE
  r      crawl.pages;
  has_status boolean := p_patch ?| ARRAY['raw_status', 'closed_reason', 'opens_on', 'closes_on', 'apply_url', 'platform', 'min_age', 'evidence', 'confidence'];
BEGIN
  IF p_page_id IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN RAISE EXCEPTION 'bad patch'; END IF;
  r := jsonb_populate_record(NULL::crawl.pages, p_patch);
  UPDATE crawl.pages p SET
    etag = CASE WHEN p_patch ? 'etag' THEN r.etag ELSE p.etag END,
    last_modified = CASE WHEN p_patch ? 'last_modified' THEN r.last_modified ELSE p.last_modified END,
    content_hash = CASE WHEN p_patch ? 'content_hash' THEN r.content_hash ELSE p.content_hash END,
    final_url = CASE WHEN p_patch ? 'final_url' THEN r.final_url ELSE p.final_url END,
    http_status = CASE WHEN p_patch ? 'http_status' THEN r.http_status ELSE p.http_status END,
    tier = CASE WHEN p_patch ? 'tier' THEN r.tier ELSE p.tier END,
    next_check_at = CASE WHEN p_patch ? 'next_check_at' THEN r.next_check_at ELSE p.next_check_at END,
    last_fetched_at = CASE WHEN p_patch ? 'last_fetched_at' THEN r.last_fetched_at ELSE p.last_fetched_at END,
    last_changed_at = CASE WHEN p_patch ? 'last_changed_at' THEN r.last_changed_at ELSE p.last_changed_at END,
    checked_at = CASE WHEN p_patch ? 'checked_at' THEN r.checked_at ELSE p.checked_at END,
    page_kind = CASE WHEN p_patch ? 'page_kind' THEN r.page_kind ELSE p.page_kind END,
    raw_status = CASE WHEN p_patch ? 'raw_status' THEN r.raw_status ELSE p.raw_status END,
    closed_reason = CASE WHEN p_patch ? 'closed_reason' THEN r.closed_reason ELSE p.closed_reason END,
    opens_on = CASE WHEN p_patch ? 'opens_on' THEN r.opens_on ELSE p.opens_on END,
    closes_on = CASE WHEN p_patch ? 'closes_on' THEN r.closes_on ELSE p.closes_on END,
    apply_url = CASE WHEN p_patch ? 'apply_url' THEN r.apply_url ELSE p.apply_url END,
    platform = CASE WHEN p_patch ? 'platform' THEN r.platform ELSE p.platform END,
    min_age = CASE WHEN p_patch ? 'min_age' THEN r.min_age ELSE p.min_age END,
    evidence = CASE WHEN p_patch ? 'evidence' THEN r.evidence ELSE p.evidence END,
    confidence = CASE WHEN p_patch ? 'confidence' THEN r.confidence ELSE p.confidence END,
    classifier_version = CASE WHEN p_patch ? 'classifier_version' THEN r.classifier_version ELSE p.classifier_version END,
    requirements = CASE WHEN p_patch ? 'requirements' THEN r.requirements ELSE p.requirements END
  WHERE p.id = p_page_id AND (NOT has_status OR p.manual_lock IS NOT TRUE)
    -- never let older rules overwrite what newer rules stored (a stale deployed function cannot flip results)
    AND (NOT (p_patch ? 'classifier_version') OR p.classifier_version IS NULL OR p.classifier_version <= r.classifier_version);
  IF NOT FOUND THEN RETURN; END IF;       -- nothing written to the page: no check row, coverage or review either

  IF p_check IS NOT NULL AND jsonb_typeof(p_check) = 'object' THEN
    INSERT INTO crawl.page_checks (page_id, http_status, content_hash, prev_status, new_status, opens_on, closes_on, evidence, confidence, error, duration_ms, source)
    SELECT p_page_id, c.http_status, c.content_hash, c.prev_status, c.new_status, c.opens_on, c.closes_on, c.evidence, c.confidence, c.error, c.duration_ms,
           'on_demand'                    -- provenance: a student-triggered check; the next scheduled crawl row supersedes it
    FROM jsonb_populate_record(NULL::crawl.page_checks, p_check) c;
  END IF;

  IF p_coverage IS NOT NULL AND jsonb_typeof(p_coverage) = 'array' THEN
    UPDATE crawl.page_opportunities po SET coverage = x.coverage, covered_at = now()
    FROM jsonb_populate_recordset(NULL::crawl.page_opportunities, p_coverage) x
    WHERE po.page_id = p_page_id AND po.opportunity_id = x.opportunity_id AND po.coverage IS DISTINCT FROM x.coverage;
  END IF;

  IF p_review IS NOT NULL THEN
    INSERT INTO crawl.review_queue (page_id, reason) VALUES (p_page_id, p_review)
    ON CONFLICT (page_id) DO UPDATE SET reason = EXCLUDED.reason, created_at = now(), resolved_at = NULL
      WHERE crawl.review_queue.resolved_at IS NOT NULL OR crawl.review_queue.reason <> EXCLUDED.reason;
  END IF;
END $$;

-- What an on-demand check may write to crawl.hosts: a robots.txt snapshot that was read successfully, and a reset of the failure
-- counter to 0 after a page was read successfully. It can NEVER raise consecutive_failures or set blocked_until / block_reason
-- (a student's tap must not be able to pause the scheduled crawler for a host), and it never creates a host row.
CREATE OR REPLACE FUNCTION public.check_listing_save_host(p_host text, p_robots_txt text, p_robots_fetched_at timestamptz, p_crawl_delay_s int,
                                                         p_disallow_all boolean, p_reset_failures boolean)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' SET statement_timeout = '5s' AS $$
  UPDATE crawl.hosts h SET
    robots_txt        = CASE WHEN p_robots_txt IS NOT NULL AND p_robots_fetched_at IS NOT NULL THEN p_robots_txt ELSE h.robots_txt END,
    robots_fetched_at = CASE WHEN p_robots_txt IS NOT NULL AND p_robots_fetched_at IS NOT NULL THEN p_robots_fetched_at ELSE h.robots_fetched_at END,
    crawl_delay_s     = CASE WHEN p_robots_txt IS NOT NULL AND p_robots_fetched_at IS NOT NULL THEN p_crawl_delay_s ELSE h.crawl_delay_s END,
    disallow_all      = CASE WHEN p_robots_txt IS NOT NULL AND p_robots_fetched_at IS NOT NULL THEN coalesce(p_disallow_all, false) ELSE h.disallow_all END,
    consecutive_failures = CASE WHEN coalesce(p_reset_failures, false) THEN 0 ELSE h.consecutive_failures END
  WHERE h.host = p_host
$$;

-- A page whose stored rules are newer than the deployed function (or any case the function should leave to the scheduled crawl):
-- file the listing in the queue on behalf of the signed-in student (once per place per 14 days). Service role only.
CREATE OR REPLACE FUNCTION public.check_listing_queue(p_opportunity_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET statement_timeout = '5s' AS $$
BEGIN       -- plpgsql: the table is created further down in this migration
  INSERT INTO public.status_check_requests (opportunity_id, user_id)
  SELECT p_opportunity_id, p_user_id
  WHERE EXISTS (SELECT 1 FROM public.opportunities o WHERE o.id = p_opportunity_id)
    AND NOT EXISTS (SELECT 1 FROM public.status_check_requests r
                    WHERE r.opportunity_id = p_opportunity_id AND r.user_id IS NOT DISTINCT FROM p_user_id
                      AND r.created_at > now() - interval '14 days');
END $$;

-- Admin: usage today against the caps, and the kill switch.
CREATE OR REPLACE FUNCTION public.admin_listing_checks_usage()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE lim jsonb := public.listing_check_limits();
BEGIN
  PERFORM public.analytics_assert_admin();
  RETURN jsonb_build_object(
    'enabled', coalesce((SELECT s.enabled FROM public.listing_check_settings s WHERE s.id), true),
    'hour_used', (SELECT count(*) FROM public.check_listing_log l WHERE l.created_at > now() - interval '1 hour'),
    'hour_cap', (lim ->> 'global_hour')::int,
    'day_used', (SELECT count(*) FROM public.check_listing_log l WHERE l.created_at > now() - interval '1 day'),
    'day_cap', (lim ->> 'global_day')::int,
    'by_outcome', coalesce((SELECT jsonb_object_agg(o, n) FROM (SELECT outcome o, count(*) n FROM public.check_listing_log
                             WHERE created_at > now() - interval '1 day' GROUP BY outcome) x), '{}'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.admin_set_live_checks(p_enabled boolean)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.analytics_assert_admin();
  UPDATE public.listing_check_settings SET enabled = coalesce(p_enabled, true), updated_at = now() WHERE id;
  RETURN coalesce(p_enabled, true);
END $$;

-- ── 3. status_check_requests: the queue for listings with no stored page ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.status_check_requests (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  user_id        uuid REFERENCES auth.users(id) ON DELETE CASCADE,        -- null = a visitor without an account
  created_at     timestamptz NOT NULL DEFAULT now(),
  handled_at     timestamptz
);
CREATE INDEX IF NOT EXISTS status_check_requests_open_idx ON public.status_check_requests (opportunity_id, created_at DESC) WHERE handled_at IS NULL;
CREATE INDEX IF NOT EXISTS status_check_requests_user_idx ON public.status_check_requests (user_id, opportunity_id, created_at DESC) WHERE user_id IS NOT NULL;

ALTER TABLE public.status_check_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS status_check_requests_owner_select ON public.status_check_requests;
CREATE POLICY status_check_requests_owner_select ON public.status_check_requests
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS status_check_requests_owner_insert ON public.status_check_requests;
CREATE POLICY status_check_requests_owner_insert ON public.status_check_requests
  FOR INSERT TO authenticated WITH CHECK (
    user_id = (SELECT auth.uid())
    AND NOT EXISTS (
      SELECT 1 FROM public.status_check_requests r
      WHERE r.user_id = (SELECT auth.uid()) AND r.opportunity_id = status_check_requests.opportunity_id
        AND r.created_at > now() - interval '14 days'));
REVOKE ALL ON public.status_check_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.status_check_requests TO authenticated;
GRANT INSERT (opportunity_id, user_id) ON public.status_check_requests TO authenticated;

-- One tap, with or without an account. Signed in: one request per place per 14 days (a repeat answers "already").
-- Signed out: 3 per place per day and 60 per hour overall. Stores nothing about the visitor.
CREATE OR REPLACE FUNCTION public.request_status_check(p_opportunity_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF p_opportunity_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.opportunities o WHERE o.id = p_opportunity_id) THEN
    RAISE EXCEPTION 'We could not find that place.' USING ERRCODE = '22023', HINT = 'unknown_listing';
  END IF;
  IF uid IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.status_check_requests r
               WHERE r.user_id = uid AND r.opportunity_id = p_opportunity_id AND r.created_at > now() - interval '14 days') THEN
      RETURN jsonb_build_object('ok', true, 'already', true);
    END IF;
    IF (SELECT count(*) FROM public.status_check_requests r WHERE r.user_id = uid AND r.created_at > now() - interval '1 day') >= 30 THEN
      RAISE EXCEPTION 'That is a lot of requests for one day. Please try again tomorrow.' USING ERRCODE = 'P0001', HINT = 'rate_limited';
    END IF;
  ELSE
    -- Per place first (a repeat is "already" and costs nothing), then the global hourly cap. Nothing client-supplied (no header,
    -- no address) is used as a key, so the caps are global and per listing only.
    IF (SELECT count(*) FROM public.status_check_requests r
        WHERE r.user_id IS NULL AND r.opportunity_id = p_opportunity_id AND r.created_at > now() - interval '1 day') >= 3 THEN
      RETURN jsonb_build_object('ok', true, 'already', true);
    END IF;
    IF (SELECT count(*) FROM public.status_check_requests r WHERE r.user_id IS NULL AND r.created_at > now() - interval '1 hour') >= 60 THEN
      RAISE EXCEPTION 'Lots of people are asking right now. Please try again in a little while.' USING ERRCODE = 'P0001', HINT = 'rate_limited';
    END IF;
  END IF;
  INSERT INTO public.status_check_requests (opportunity_id, user_id) VALUES (p_opportunity_id, uid);
  RETURN jsonb_build_object('ok', true, 'already', false);
END $$;

-- Crawler side (read-only): listings people asked us to check, most-asked first, then most recent. Service role only.
-- Hook: see docs/crawler/future-scope.md ("Student check requests").
CREATE OR REPLACE FUNCTION public.crawl_priority_requests(p_limit int DEFAULT 200, p_days int DEFAULT 60)
RETURNS TABLE (opportunity_id uuid, slug text, requests int, last_requested_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT r.opportunity_id, o.slug, count(*)::int, max(r.created_at)
  FROM public.status_check_requests r
  JOIN public.opportunities o ON o.id = r.opportunity_id
  WHERE r.handled_at IS NULL
    AND r.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 60), 365)))
  GROUP BY r.opportunity_id, o.slug
  ORDER BY count(*) DESC, max(r.created_at) DESC
  LIMIT least(greatest(coalesce(p_limit, 200), 1), 2000)
$$;

CREATE OR REPLACE FUNCTION public.crawl_requests_mark_handled(p_opportunity_ids uuid[])
RETURNS int
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH u AS (
    UPDATE public.status_check_requests SET handled_at = now()
    WHERE opportunity_id = ANY (p_opportunity_ids) AND handled_at IS NULL RETURNING 1)
  SELECT count(*)::int FROM u
$$;

CREATE OR REPLACE FUNCTION public.admin_check_requests(p_limit int DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();
  SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.requests DESC, t.last_requested_at DESC), '[]'::jsonb) INTO r
  FROM (
    SELECT c.opportunity_id, o.name, o.slug, c.requests, c.last_requested_at,
           (SELECT count(*) FROM crawl.page_opportunities po WHERE po.opportunity_id = c.opportunity_id) AS stored_pages
    FROM public.crawl_priority_requests(least(greatest(coalesce(p_limit, 50), 1), 200), 60) c
    JOIN public.opportunities o ON o.id = c.opportunity_id
  ) t;
  RETURN r;
END $$;

-- ── 4. listing_reports: the student survey (private) ─────────────────────────────────────────────────────────────────
-- One row per student + place + question; a student may change an answer. Never readable by anyone but the owner and the admin RPCs.
CREATE TABLE IF NOT EXISTS public.listing_reports (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  opportunity_id uuid NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  question       text NOT NULL CHECK (question IN ('taking_volunteers', 'how_applied')),
  answer         text NOT NULL CHECK (length(answer) BETWEEN 1 AND 40),
  note           text CHECK (note IS NULL OR length(note) <= 200),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, opportunity_id, question)
);
CREATE INDEX IF NOT EXISTS listing_reports_opp_idx ON public.listing_reports (opportunity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS listing_reports_created_idx ON public.listing_reports (created_at DESC);

-- Validates the answer for its question and cleans text: control characters and angle brackets removed, trimmed, capped.
CREATE OR REPLACE FUNCTION public.listing_reports_validate()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  clean text := btrim(regexp_replace(regexp_replace(coalesce(NEW.answer, ''), '[[:cntrl:]]+', ' ', 'g'), '[<>]', '', 'g'));
BEGIN
  NEW.note := nullif(left(btrim(regexp_replace(regexp_replace(coalesce(NEW.note, ''), '[[:cntrl:]]+', ' ', 'g'), '[<>]', '', 'g')), 200), '');
  IF NEW.question = 'taking_volunteers' AND clean NOT IN ('yes', 'no', 'not_sure') THEN RAISE EXCEPTION 'invalid answer' USING ERRCODE = '23514'; END IF;
  IF NEW.question = 'how_applied' AND clean NOT IN ('online_form', 'email', 'phone', 'in_person', 'school', 'other') THEN RAISE EXCEPTION 'invalid answer' USING ERRCODE = '23514'; END IF;
  IF clean = '' THEN RAISE EXCEPTION 'invalid answer' USING ERRCODE = '23514'; END IF;
  NEW.answer := clean;
  IF TG_OP = 'INSERT' THEN NEW.created_at := now(); END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS listing_reports_validate ON public.listing_reports;
CREATE TRIGGER listing_reports_validate BEFORE INSERT OR UPDATE ON public.listing_reports
  FOR EACH ROW EXECUTE FUNCTION public.listing_reports_validate();

ALTER TABLE public.listing_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS listing_reports_owner_select ON public.listing_reports;
CREATE POLICY listing_reports_owner_select ON public.listing_reports
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS listing_reports_owner_insert ON public.listing_reports;
CREATE POLICY listing_reports_owner_insert ON public.listing_reports
  FOR INSERT TO authenticated WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (SELECT count(*) FROM public.listing_reports r WHERE r.user_id = (SELECT auth.uid()) AND r.created_at > now() - interval '1 day') < 100);
DROP POLICY IF EXISTS listing_reports_owner_update ON public.listing_reports;
CREATE POLICY listing_reports_owner_update ON public.listing_reports
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
REVOKE ALL ON public.listing_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.listing_reports TO authenticated;
GRANT INSERT (user_id, opportunity_id, question, answer, note) ON public.listing_reports TO authenticated;
GRANT UPDATE (answer, note) ON public.listing_reports TO authenticated;      -- no delete, no other column

-- Admin: every answer, with what the directory stores for that place (so "disagrees with the crawler" can be filtered).
CREATE OR REPLACE FUNCTION public.admin_listing_reports(p_limit int DEFAULT 1000)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp AS $$
DECLARE r jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();
  WITH rep AS (
    SELECT s.* FROM public.listing_reports s ORDER BY s.updated_at DESC LIMIT least(greatest(coalesce(p_limit, 1000), 1), 5000)),
  st AS (
    SELECT o.id, o.name, o.slug,
           CASE WHEN o.slug ~ '^[a-z0-9-]{3,120}$' THEN public.mcp_get_opportunity(o.slug) -> 'opportunity' -> 'application' END AS app
    FROM public.opportunities o WHERE o.id IN (SELECT opportunity_id FROM rep))
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', rep.id, 'user_id', rep.user_id, 'student', coalesce(nullif(p.full_name, ''), u.email::text),
           'opportunity_id', rep.opportunity_id, 'name', st.name, 'slug', st.slug,
           'question', rep.question, 'answer', rep.answer, 'note', rep.note,
           'created_at', rep.created_at, 'updated_at', rep.updated_at,
           'stored_status', st.app ->> 'status', 'stored_checked_on', st.app ->> 'checked_on', 'stored_scope', st.app ->> 'scope')
         ORDER BY rep.updated_at DESC), '[]'::jsonb) INTO r
  FROM rep JOIN st ON st.id = rep.opportunity_id
  LEFT JOIN public.profiles p ON p.id = rep.user_id
  LEFT JOIN auth.users u ON u.id = rep.user_id;
  RETURN r;
END $$;

-- Admin: one student's answers, grouped by place in the page (student detail / workspace).
CREATE OR REPLACE FUNCTION public.admin_student_survey(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r jsonb;
BEGIN
  PERFORM public.analytics_assert_admin();
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'opportunity_id', s.opportunity_id, 'name', o.name, 'slug', o.slug,
           'question', s.question, 'answer', s.answer, 'note', s.note, 'created_at', s.created_at, 'updated_at', s.updated_at)
         ORDER BY o.name, s.created_at), '[]'::jsonb) INTO r
  FROM public.listing_reports s JOIN public.opportunities o ON o.id = s.opportunity_id
  WHERE s.user_id = p_user_id;
  RETURN r;
END $$;

-- ── 5. Weekly retention: the check log keeps 30 days ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.run_retention()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_checks bigint := 0;
  v_cron bigint := 0;
  v_rate bigint := 0;
  v_live bigint := 0;
  v_req bigint := 0;
BEGIN
  IF to_regclass('crawl.page_checks') IS NOT NULL THEN
    DELETE FROM crawl.page_checks
     WHERE checked_at < now() - interval '180 days'
       AND (
         (error IS NULL
          AND new_status IS NOT NULL
          AND prev_status IS NOT NULL
          AND prev_status <> 'unknown'
          AND prev_status <> new_status) IS NOT TRUE
       );
    GET DIAGNOSTICS v_checks = ROW_COUNT;
  END IF;

  IF to_regclass('cron.job_run_details') IS NOT NULL THEN
    DELETE FROM cron.job_run_details WHERE end_time < now() - interval '7 days';
    GET DIAGNOSTICS v_cron = ROW_COUNT;
  END IF;

  IF to_regclass('public.edge_function_rate_limits') IS NOT NULL THEN
    DELETE FROM public.edge_function_rate_limits WHERE updated_at < now() - interval '1 day';
    GET DIAGNOSTICS v_rate = ROW_COUNT;
  END IF;

  IF to_regclass('public.check_listing_log') IS NOT NULL THEN
    DELETE FROM public.check_listing_log WHERE created_at < now() - interval '30 days';
    GET DIAGNOSTICS v_live = ROW_COUNT;
  END IF;

  -- Handled queue requests older than 90 days. Open ones stay until the crawler handles them.
  -- listing_reports (the private survey) is deliberately NOT pruned here: the owner wants to keep those answers.
  IF to_regclass('public.status_check_requests') IS NOT NULL THEN
    DELETE FROM public.status_check_requests WHERE handled_at IS NOT NULL AND handled_at < now() - interval '90 days';
    GET DIAGNOSTICS v_req = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'page_checks', v_checks,
    'cron_job_run_details', v_cron,
    'edge_function_rate_limits', v_rate,
    'check_listing_log', v_live,
    'status_check_requests', v_req
  );
END;
$$;

-- ── 6. Privileges ─────────────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION
  public.listing_check_limits(), public.check_listing_result(uuid), public.claim_listing_check(uuid, text),
  public.finish_listing_check(bigint, text, int), public.check_listing_save(bigint, jsonb, jsonb, jsonb, text),
  public.check_listing_save_host(text, text, timestamptz, int, boolean, boolean), public.check_listing_queue(uuid, uuid),
  public.admin_listing_checks_usage(), public.admin_set_live_checks(boolean),
  public.request_status_check(uuid), public.crawl_priority_requests(int, int), public.crawl_requests_mark_handled(uuid[]),
  public.admin_check_requests(int), public.listing_reports_validate(),
  public.admin_listing_reports(int), public.admin_student_survey(uuid)
  FROM PUBLIC, anon, authenticated;

-- The check-listing edge function and the crawler (service role) only.
GRANT EXECUTE ON FUNCTION public.listing_check_limits(), public.check_listing_result(uuid), public.claim_listing_check(uuid, text),
  public.finish_listing_check(bigint, text, int), public.check_listing_save(bigint, jsonb, jsonb, jsonb, text),
  public.check_listing_save_host(text, text, timestamptz, int, boolean, boolean), public.check_listing_queue(uuid, uuid),
  public.crawl_priority_requests(int, int), public.crawl_requests_mark_handled(uuid[]) TO service_role;
-- Visitors and students: the queue request (rate limited inside).
GRANT EXECUTE ON FUNCTION public.request_status_check(uuid) TO anon, authenticated;
-- Admin pages (each guards itself with analytics_assert_admin()).
GRANT EXECUTE ON FUNCTION public.admin_listing_checks_usage(), public.admin_set_live_checks(boolean), public.admin_check_requests(int),
  public.admin_listing_reports(int), public.admin_student_survey(uuid) TO authenticated, service_role;
