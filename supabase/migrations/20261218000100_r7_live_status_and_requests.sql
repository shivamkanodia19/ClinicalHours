-- Round 7 (docs/research/2026-12-persona-usability-round7.md, top fixes 1 and 2).
-- APPLIED 2026-12-02 (tested as authenticated in a rolled-back transaction first). Idempotent, no destructive change, one transaction-safe file (no BEGIN/COMMIT: run it inside your own).
--
-- A. A live "Ask us to check" result is now what EVERY reader returns, immediately and durably.
--    Root cause of "result, then 'Not confirmed yet' after reload": check_listing_save() writes the page (crawl.pages and
--    crawl.page_opportunities), the page shows the function's answer, but every reader (mcp_get_opportunity behind the listing page,
--    tracker_directory_status, the dashboard cards, mcp_search_opportunities, saved-place alerts) reads directory.entries_mv, which
--    only refreshes every 6 h. So for up to 6 h the listing said the old thing.
--
--    Design (cheapest correct one, no reader function is edited except to add a timestamp):
--      1. the materialized view is renamed directory.entries_base_mv (indexes keep their names; REFRESH CONCURRENTLY keeps working);
--      2. directory.entries_src_v is the same SELECT the materialized view was built from, as a plain view;
--      3. directory.entries_dirty holds the ids of listings whose page was rewritten by a live check (at most 80 per check);
--      4. a NEW VIEW named directory.entries_mv = base rows that are not dirty UNION ALL entries_src_v rows for the dirty ids.
--         Every existing reader names directory.entries_mv, so all of them see the live row with no change. The live row goes through
--         the same directory.program_status_v (coverage masking: an unverified system page can only read "unknown") and the same
--         directory.effective_status(), so an unverified page can never produce a positive status;
--      5. directory.refresh_entries() (the 6 h cron) refreshes the base view and then forgets dirty ids marked before the refresh
--         started, because the refresh has absorbed them. After a refresh the two paths return the same row.
--    Cost: one indexed anti-join against a table that holds a handful of rows; a live row is computed only for the dirty ids.
--    NOTE for future migrations: directory.entries_mv is now a VIEW. Rebuild the materialized view as directory.entries_base_mv.
--
--    Dates: the RPCs only gave `checked_on` as a UTC date ("Checked Dec 3" on Dec 2 evening, local time). They now also give
--    `checked_at` (the instant); the site formats it in the viewer's time zone. `checked_on` is unchanged.
--
-- B. Requests have a lifecycle.
--    * request_status_check() no longer files a request for a place with no website and no stored page (nothing could ever be read):
--      it answers {ok:false, no_site:true} and stores nothing. After 7 days an open request no longer blocks a new one ("Ask again").
--    * status_requests_mark_covered() marks open requests handled once a covered page of that listing was read after the request.
--      It runs after every live check (for that page's listings) and at the end of every directory refresh (all open requests).
--      The crawler does not call crawl_requests_mark_handled() yet (docs/crawler/future-scope.md), so the refresh is the hook.
--    * my_listing_check_state() also returns has_site, so the page can say "We don't have a website for this place" right away.

SET lock_timeout = '5s';

-- ── A1. the dirty list ──────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS directory.entries_dirty (
  opportunity_id uuid PRIMARY KEY,
  marked_at      timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE directory.entries_dirty ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON directory.entries_dirty FROM PUBLIC, anon, authenticated;

-- ── A2. rename the materialized view once; `directory.entries_mv` becomes the overlay view ──────────────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_matviews WHERE schemaname = 'directory' AND matviewname = 'entries_mv') THEN
    ALTER MATERIALIZED VIEW directory.entries_mv RENAME TO entries_base_mv;
  END IF;
END $$;

-- The SELECT directory.entries_base_mv is built from (20261212000600_crawler_scope_coverage.sql), for any listing, live.
CREATE OR REPLACE VIEW directory.entries_src_v AS
SELECT o.id,
       o.slug,
       o.name,
       coalesce(o.category, 'other'::public.facility_category)                AS category,
       coalesce(o.tags, '{}'::text[])                                          AS tags,
       o.city,
       lower(o.city)                                                           AS city_lower,
       o.state_code,
       CASE WHEN o.latitude  BETWEEN -90  AND 90  THEN o.latitude::float8  END AS latitude,
       CASE WHEN o.longitude BETWEEN -180 AND 180 THEN o.longitude::float8 END AS longitude,
       CASE WHEN o.website ~* '^https?://' THEN o.website END                  AS website,
       o.phone,
       o.min_age,
       btrim(regexp_replace(lower(o.name || ' ' || coalesce(o.city, '')), '[^a-z0-9 ]', ' ', 'g')) AS search_text,
       best.page_kind     AS program,
       best.raw_status,
       best.opens_on,
       best.closes_on,
       best.apply_url,
       best.evidence,
       best.confidence,
       best.source,
       best.checked_at,
       best.closed_reason,
       coalesce(pr.programs, '[]'::jsonb)                                      AS programs
FROM public.opportunities o
LEFT JOIN LATERAL (
  SELECT ps.*
  FROM directory.program_status_v ps
  CROSS JOIN LATERAL directory.effective_status(ps.raw_status, ps.opens_on, ps.closes_on,
                                                ps.checked_at, ps.confidence, directory._today()) es
  WHERE ps.opportunity_id = o.id
  ORDER BY directory._source_rank(ps.source), directory._status_rank(es.status), ps.checked_at DESC NULLS LAST
  LIMIT 1
) best ON true
LEFT JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_object(
           'program', ps.page_kind, 'raw_status', ps.raw_status, 'opens_on', ps.opens_on,
           'closes_on', ps.closes_on, 'apply_url', ps.apply_url, 'evidence', ps.evidence,
           'confidence', ps.confidence, 'source', ps.source, 'checked_at', ps.checked_at,
           'closed_reason', ps.closed_reason, 'source_url', ps.source_url, 'scope', ps.scope)) AS programs
  FROM directory.program_status_v ps
  WHERE ps.opportunity_id = o.id
) pr ON true
WHERE o.slug IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM directory.suppressions s WHERE s.opportunity_id = o.id);

CREATE OR REPLACE VIEW directory.entries_mv AS
SELECT b.* FROM directory.entries_base_mv b
 WHERE NOT EXISTS (SELECT 1 FROM directory.entries_dirty d WHERE d.opportunity_id = b.id)
UNION ALL
SELECT s.* FROM directory.entries_src_v s
 WHERE s.id IN (SELECT d.opportunity_id FROM directory.entries_dirty d);

REVOKE ALL ON directory.entries_src_v, directory.entries_mv FROM PUBLIC, anon, authenticated;

-- ── A3. marking, refreshing ─────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION directory.mark_entries_dirty(p_opportunity_ids uuid[])
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO directory.entries_dirty (opportunity_id, marked_at)
  SELECT u, clock_timestamp() FROM (SELECT DISTINCT unnest(p_opportunity_ids) AS u LIMIT 200) t WHERE u IS NOT NULL
  ON CONFLICT (opportunity_id) DO UPDATE SET marked_at = EXCLUDED.marked_at
$$;
REVOKE ALL ON FUNCTION directory.mark_entries_dirty(uuid[]) FROM PUBLIC, anon, authenticated;

-- Marks open requests handled once a covered page of that listing was read after the request was filed. NULL = all open requests.
CREATE OR REPLACE FUNCTION public.status_requests_mark_covered(p_opportunity_ids uuid[] DEFAULT NULL)
RETURNS int
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH u AS (
    UPDATE public.status_check_requests r SET handled_at = now()
     WHERE r.handled_at IS NULL
       AND (p_opportunity_ids IS NULL OR r.opportunity_id = ANY (p_opportunity_ids))
       AND EXISTS (SELECT 1 FROM crawl.page_opportunities po JOIN crawl.pages p ON p.id = po.page_id
                    WHERE po.opportunity_id = r.opportunity_id AND po.coverage <> 'unverified' AND p.checked_at > r.created_at)
    RETURNING 1)
  SELECT count(*)::int FROM u
$$;
REVOKE ALL ON FUNCTION public.status_requests_mark_covered(uuid[]) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION directory.refresh_entries() RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_start timestamptz := clock_timestamp();
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY directory.entries_base_mv;
  INSERT INTO directory.meta (id, refreshed_at) VALUES (1, now())
  ON CONFLICT (id) DO UPDATE SET refreshed_at = excluded.refreshed_at;
  -- The refresh has absorbed every live result written before it started. The 2 minute margin covers a write that was still
  -- committing (a live save has a 5 s timeout). A dirty id kept a little longer returns the same row either way.
  DELETE FROM directory.entries_dirty WHERE marked_at < v_start - interval '2 minutes';
  PERFORM public.status_requests_mark_covered(NULL);
  RETURN now();
END $$;

-- ── A4. a live check marks its listings and settles their requests ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.check_listing_save(p_page_id bigint, p_patch jsonb, p_check jsonb, p_coverage jsonb, p_review text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET statement_timeout = '5s' AS $$
DECLARE
  r      crawl.pages;
  has_status boolean := p_patch ?| ARRAY['raw_status', 'closed_reason', 'opens_on', 'closes_on', 'apply_url', 'platform', 'min_age', 'evidence', 'confidence'];
  v_members uuid[];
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

  -- Round 7: every reader sees this write now (see section A), and requests it answers are settled.
  SELECT coalesce(array_agg(po.opportunity_id), '{}') INTO v_members FROM crawl.page_opportunities po WHERE po.page_id = p_page_id;
  PERFORM directory.mark_entries_dirty(v_members);
  PERFORM public.status_requests_mark_covered(v_members);
END $$;

-- ── A5. `checked_at` (the instant) beside `checked_on` (a UTC date) ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION directory._summary(h directory.hit) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'slug', h.slug,
    'name', h.name,
    'category', h.category,
    'tags', to_jsonb(coalesce(h.tags, '{}'::text[])),
    'city', h.city,
    'state', h.state_code,
    'distance_miles', CASE WHEN h.distance_miles IS NULL THEN NULL ELSE round(h.distance_miles::numeric, 1) END,
    'application', jsonb_build_object(
      'status', h.status,
      'program', h.program,
      'opens_on',  CASE WHEN h.status <> 'unknown' THEN h.opens_on END,
      'closes_on', CASE WHEN h.status <> 'unknown' THEN h.closes_on END,
      'closed_reason', CASE WHEN h.status = 'closed' THEN h.closed_reason END,
      'checked_on', (h.checked_at AT TIME ZONE 'UTC')::date,
      'checked_at', h.checked_at,
      'stale', coalesce(h.stale, false),
      'confidence', h.conf,
      'source', h.source,
      -- facility: the page is about this facility; system_wide: a system page that says it covers every location;
      -- unverified: a system page that does not name this facility, so no status is shown (see links.system_volunteer_page)
      'scope', (SELECT x ->> 'scope' FROM directory.entries_mv e, LATERAL jsonb_array_elements(e.programs) x
                 WHERE e.slug = h.slug AND x ->> 'program' = h.program::text LIMIT 1),
      'evidence', CASE WHEN h.status <> 'unknown' THEN directory._safe_text(h.evidence, 200) END,
      'apply_url', directory._safe_url(h.apply_url)),
    'min_age', h.min_age,
    'links', jsonb_build_object(
      'facility_website', directory._safe_url(h.website),
      'system_volunteer_page', CASE WHEN h.status = 'unknown' THEN directory._safe_url(
          (SELECT x ->> 'source_url' FROM directory.entries_mv e, LATERAL jsonb_array_elements(e.programs) x
            WHERE e.slug = h.slug AND x ->> 'program' = h.program::text AND x ->> 'scope' = 'unverified'
              AND directory._is_generic_url(x ->> 'source_url') LIMIT 1)) END))
$$;

CREATE OR REPLACE FUNCTION public.mcp_get_opportunity(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_today date := directory._today();
  v_h     directory.hit;
  v_progs jsonb;
  v_hist  jsonb;
  v_phone text;
  v_id    uuid;
BEGIN
  IF p_slug IS NULL OR p_slug !~ '^[a-z0-9-]{3,120}$' THEN
    RAISE EXCEPTION '''slug'' must be 3-120 characters of lowercase letters, digits and hyphens.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_h FROM directory._search(NULL, NULL, NULL, NULL, NULL, 25, NULL, NULL, NULL, NULL, p_slug, v_today);
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT e.phone, e.id INTO v_phone, v_id FROM directory.entries_mv e WHERE e.slug = p_slug;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'program', ep.program, 'status', ep.status,
           'opens_on',  CASE WHEN ep.status <> 'unknown' THEN ep.opens_on END,
           'closes_on', CASE WHEN ep.status <> 'unknown' THEN ep.closes_on END,
           'checked_on', (ep.checked_at AT TIME ZONE 'UTC')::date,
           'checked_at', ep.checked_at,
           'confidence', ep.conf, 'source', ep.source,
           'scope', (SELECT x ->> 'scope' FROM jsonb_array_elements(e.programs) x WHERE x ->> 'program' = ep.program::text LIMIT 1),
           'evidence', CASE WHEN ep.status <> 'unknown' THEN directory._safe_text(ep.evidence, 200) END,
           'apply_url', directory._safe_url(ep.apply_url),
           'source_url', directory._safe_url(ep.source_url))
         ORDER BY ep.status_rank, directory._source_rank(ep.source), ep.checked_at DESC NULLS LAST), '[]'::jsonb)
    INTO v_progs
    FROM directory.entries_mv e, LATERAL directory._eff_programs(e.programs, v_today) ep
   WHERE e.slug = p_slug;

  SELECT coalesce(jsonb_agg(jsonb_build_object('date', t.changed_on, 'status', t.status) ORDER BY t.changed_on DESC), '[]'::jsonb)
    INTO v_hist
    FROM (SELECT hv.changed_on, hv.status FROM directory.status_history_v hv
           WHERE hv.opportunity_id = v_id
           ORDER BY hv.changed_on DESC LIMIT 6) t;

  RETURN jsonb_build_object(
    'opportunity', directory._summary(v_h) || jsonb_build_object(
        'programs', v_progs, 'status_history', v_hist, 'phone', directory._safe_phone(v_phone),
        'requirements', directory._requirements(v_id)),
    'as_of', v_today,
    'data_version', directory._data_version());
END $$;

-- The live check's own answer (what check-listing returns after a save) carries the instant too.
CREATE OR REPLACE FUNCTION public.check_listing_result(p_opportunity_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' SET statement_timeout = '5s' AS $$
  SELECT coalesce(
    (SELECT jsonb_build_object(
        'status',     es.status,
        'stale',      coalesce(es.stale, false),
        'checked_on', (ps.checked_at AT TIME ZONE 'UTC')::date,
        'checked_at', ps.checked_at,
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
    jsonb_build_object('status', 'unknown', 'stale', false, 'checked_on', NULL, 'checked_at', NULL, 'scope', NULL, 'evidence', NULL, 'apply_url', NULL))
$$;

-- ── B1. a place with no website and no stored page cannot be checked ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.listing_has_site(p_opportunity_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.opportunities o WHERE o.id = p_opportunity_id AND o.website ~* '^https?://')
      OR EXISTS (SELECT 1 FROM crawl.page_opportunities po JOIN crawl.pages p ON p.id = po.page_id
                  WHERE po.opportunity_id = p_opportunity_id AND p.url ~ '^https://' AND p.tier IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION public.listing_has_site(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.request_status_check(p_opportunity_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF p_opportunity_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.opportunities o WHERE o.id = p_opportunity_id) THEN
    RAISE EXCEPTION 'We could not find that place.' USING ERRCODE = '22023', HINT = 'unknown_listing';
  END IF;
  -- Nothing to read: no website and no stored page. Filing a request would make the page say "we're looking" forever.
  IF NOT public.listing_has_site(p_opportunity_id) THEN
    RETURN jsonb_build_object('ok', false, 'no_site', true);
  END IF;
  IF uid IS NOT NULL THEN
    -- An open request blocks a new one for 7 days; after that the student can ask again (the old one is closed).
    IF EXISTS (SELECT 1 FROM public.status_check_requests r
               WHERE r.user_id = uid AND r.opportunity_id = p_opportunity_id AND r.handled_at IS NULL AND r.created_at > now() - interval '7 days') THEN
      RETURN jsonb_build_object('ok', true, 'already', true);
    END IF;
    IF (SELECT count(*) FROM public.status_check_requests r WHERE r.user_id = uid AND r.created_at > now() - interval '1 day') >= 30 THEN
      RAISE EXCEPTION 'That is a lot of requests for one day. Please try again tomorrow.' USING ERRCODE = 'P0001', HINT = 'rate_limited';
    END IF;
    UPDATE public.status_check_requests r SET handled_at = now()
     WHERE r.user_id = uid AND r.opportunity_id = p_opportunity_id AND r.handled_at IS NULL;
  ELSE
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

-- The insert policy still said 14 days; the RPC (SECURITY DEFINER) is the only writer the site uses, and it now owns the rule.
-- A direct insert by a student follows the same 7 day window so the two paths cannot disagree.
DROP POLICY IF EXISTS status_check_requests_owner_insert ON public.status_check_requests;
CREATE POLICY status_check_requests_owner_insert ON public.status_check_requests
  FOR INSERT TO authenticated WITH CHECK (
    user_id = (SELECT auth.uid())
    AND NOT EXISTS (
      SELECT 1 FROM public.status_check_requests r
      WHERE r.user_id = (SELECT auth.uid()) AND r.opportunity_id = status_check_requests.opportunity_id
        AND r.handled_at IS NULL AND r.created_at > now() - interval '7 days'));

-- ── B2. what the page needs for the request lifecycle ───────────────────────────────────────────────────────────────────
-- checked_at / requested_at as before, plus has_site (false = nothing to read: no website, no stored page).
-- A request that is not handled and is at most 14 days old is returned; the page words it by age (under 7 days: "usually 1-3
-- days"; older: "we couldn't find their volunteer page", with Ask again).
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
    RETURN jsonb_build_object('checked_at', NULL, 'requested_at', NULL, 'has_site', NULL);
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

  RETURN jsonb_build_object('checked_at', v_checked, 'requested_at', v_req, 'has_site', public.listing_has_site(p_opportunity_id));
END $$;

REVOKE ALL ON FUNCTION public.my_listing_check_state(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_listing_check_state(uuid) TO authenticated;
