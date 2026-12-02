-- Crawler accuracy: a system-wide page only speaks for the facilities it is about (audit 2026-12-02).
--
-- Problem: crawl.page_opportunities fans every system-level page out to ALL member facilities, and directory.program_status_v
-- handed that page's status and apply link to each of them. A 96-listing audit found only 24 of 71 shown statuses supported
-- (34%); 66 of the 71 came from a system page. Fix, in the data model:
--   * crawl.page_opportunities.coverage says whether the page is about that facility (set by the crawler from the page text,
--     crawler/src/coverage.ts; backfilled below from what is already stored).
--   * directory.program_status_v shows status, dates, evidence and apply link only for covered rows. An unverified row reads
--     'unknown' but keeps source_url, so the listing can link to the system's page labelled as system-wide.
--   * Each program carries scope (facility | system_wide | unverified); the MCP shows it with the checked date.
--
-- Writes only crawl.* and directory.* objects (never public.* tables). Backups first: crawl.backup_20261202_*.
-- Rollback: page_opportunities keeps all its rows and only gains two columns, so to return to the old behaviour re-create
-- program_status_v and status_history_v from 20261203000010_status_views.sql, then refresh. pages.next_check_at and tier of
-- the pages touched are restorable from crawl.backup_20261202_pages_schedule.
BEGIN;

-- ---------------------------------------------------------------- 0. backups (small)
CREATE TABLE IF NOT EXISTS crawl.backup_20261202_page_opportunities (
  page_id bigint NOT NULL, opportunity_id uuid NOT NULL, scope text NOT NULL, PRIMARY KEY (page_id, opportunity_id));
INSERT INTO crawl.backup_20261202_page_opportunities (page_id, opportunity_id, scope)
  SELECT page_id, opportunity_id, scope FROM crawl.page_opportunities ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS crawl.backup_20261202_pages_schedule (
  page_id bigint PRIMARY KEY, tier smallint, next_check_at timestamptz);
INSERT INTO crawl.backup_20261202_pages_schedule (page_id, tier, next_check_at)
  SELECT id, tier, next_check_at FROM crawl.pages
   WHERE raw_status IN ('accepting', 'opening_soon', 'rolling') AND tier IS NOT NULL
  ON CONFLICT DO NOTHING;

REVOKE ALL ON crawl.backup_20261202_page_opportunities, crawl.backup_20261202_pages_schedule FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- 1. coverage column
ALTER TABLE crawl.page_opportunities
  ADD COLUMN IF NOT EXISTS coverage   text NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS covered_at timestamptz;
DO $$ BEGIN
  ALTER TABLE crawl.page_opportunities ADD CONSTRAINT page_opportunities_coverage_chk
    CHECK (coverage IN ('facility_page', 'sole_member', 'named', 'all_locations', 'unverified'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- crawler needs the city to tell whether a page names a facility
CREATE OR REPLACE VIEW crawl.opportunity_sites AS
  SELECT o.id, o.name, o.website, o.website_host, o.system_key, o.state_code, o.city
    FROM public.opportunities o
   WHERE o.website_host IS NOT NULL AND o.system_key IS NOT NULL;

-- Pages to re-check first and at least weekly: saved by a student (read-only look at public.saved_opportunities, ids only)
-- or currently showing a positive status. Owner view, so crawler_writer needs no grant on the public table.
CREATE OR REPLACE VIEW crawl.priority_pages AS
  SELECT page_id, min(reason) AS reason FROM (
    SELECT po.page_id, 'saved'::text AS reason
      FROM crawl.page_opportunities po
     WHERE EXISTS (SELECT 1 FROM public.saved_opportunities s WHERE s.opportunity_id = po.opportunity_id)
    UNION ALL
    SELECT p.id, 'positive'::text FROM crawl.pages p WHERE p.raw_status IN ('accepting', 'opening_soon', 'rolling')
  ) u GROUP BY page_id;
REVOKE ALL ON crawl.priority_pages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON crawl.priority_pages, crawl.opportunity_sites TO crawler_writer, service_role;

-- ---------------------------------------------------------------- 2. backfill from what is stored
-- facility_page: a facility-scope page must live on the facility's own domain (Huntsville TX had a Canadian auxiliary page).
-- sole_member:   the system has exactly one listing and the page belongs to that system.
-- named:         the stored quote names the facility's city (weak; the crawler recomputes from the full page text on its next fetch).
-- everything else stays 'unverified' and shows as unknown with a system-page link.
WITH calc AS (
  SELECT po.page_id, po.opportunity_id,
         CASE
           WHEN po.scope = 'facility'
                AND regexp_replace(lower(p.host), '^(.*\.)?([^.]+\.[^.]+)$', '\2')
                  = regexp_replace(lower(s.website_host), '^(.*\.)?([^.]+\.[^.]+)$', '\2') THEN 'facility_page'
           -- the page must belong to the member's own system: seed links also attach pages of other organisations
           WHEN po.scope = 'system' AND sy.member_count = 1
                AND (p.system_key = s.system_key
                     OR regexp_replace(lower(p.host), '^(.*\.)?([^.]+\.[^.]+)$', '\2')
                      = regexp_replace(lower(s.website_host), '^(.*\.)?([^.]+\.[^.]+)$', '\2')) THEN 'sole_member'
           WHEN p.evidence IS NOT NULL AND length(s.city) >= 4
                AND lower(p.evidence) ~ ('\m' || regexp_replace(lower(s.city), '[^a-z0-9 ]', '', 'g') || '\M') THEN 'named'
           ELSE 'unverified'
         END AS cov
    FROM crawl.page_opportunities po
    JOIN crawl.pages p ON p.id = po.page_id
    JOIN crawl.opportunity_sites s ON s.id = po.opportunity_id
    LEFT JOIN crawl.systems sy ON sy.system_key = s.system_key
)
UPDATE crawl.page_opportunities po
   SET coverage = calc.cov, covered_at = now()
  FROM calc
 WHERE calc.page_id = po.page_id AND calc.opportunity_id = po.opportunity_id AND po.coverage IS DISTINCT FROM calc.cov;

-- Pages that show a positive status are re-read now, so the crawler can confirm or drop their coverage within days.
UPDATE crawl.pages p SET next_check_at = now()
 WHERE p.raw_status IN ('accepting', 'opening_soon', 'rolling') AND p.tier IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM crawl.hosts h WHERE h.host = p.host AND h.blocked_until > now());

-- ---------------------------------------------------------------- 3. views: only covered rows speak for a facility
-- Same columns, types and order as before; `scope` is appended.
CREATE OR REPLACE VIEW directory.program_status_v AS
SELECT DISTINCT ON (q.opportunity_id, q.page_kind)
       q.opportunity_id,
       q.page_kind,
       CASE WHEN q.unv THEN 'unknown'::public.application_status ELSE q.raw_status END AS raw_status,
       CASE WHEN q.unv THEN NULL::date ELSE q.opens_on END                              AS opens_on,
       CASE WHEN q.unv THEN NULL::date ELSE q.closes_on END                             AS closes_on,
       CASE WHEN q.unv THEN NULL::text ELSE q.apply_url END                             AS apply_url,
       CASE WHEN q.unv THEN NULL::text ELSE q.evidence END                              AS evidence,
       CASE WHEN q.unv THEN NULL::public.status_confidence ELSE q.confidence END        AS confidence,
       q.source,
       q.checked_at,
       CASE WHEN q.unv THEN NULL::text ELSE q.closed_reason END                         AS closed_reason,
       q.source_url,
       CASE WHEN q.unv THEN 'unverified' WHEN q.coverage = 'all_locations' THEN 'system_wide' ELSE 'facility' END AS scope
  FROM (
    SELECT po.opportunity_id, p.page_kind, p.raw_status, p.opens_on, p.closes_on, p.apply_url, p.evidence, p.confidence,
           p.source, p.checked_at, p.closed_reason, coalesce(p.final_url, p.url) AS source_url, po.scope AS po_scope, po.coverage,
           p.id AS page_id,
           -- partner feeds and manual locks are human-verified for the facility they name: never masked
           (po.coverage = 'unverified' AND p.source NOT IN ('hospital_partner', 'manual_review') AND NOT p.manual_lock) AS unv
      FROM crawl.page_opportunities po
      JOIN crawl.pages p ON p.id = po.page_id
     WHERE p.page_kind IS NOT NULL AND p.checked_at IS NOT NULL
  ) q
 ORDER BY q.opportunity_id, q.page_kind,
          q.unv,                                  -- a covered page beats an unverified one
          (q.po_scope = 'facility') DESC,
          -- among unverified pages the shortest URL is the most general one: it becomes the link labelled as system-wide
          CASE WHEN q.unv THEN length(q.source_url) END NULLS LAST,
          q.confidence NULLS LAST,
          q.checked_at DESC NULLS LAST,
          q.page_id;

CREATE OR REPLACE VIEW directory.status_history_v AS
SELECT DISTINCT
       po.opportunity_id                   AS opportunity_id,
       (pc.checked_at AT TIME ZONE 'UTC')::date AS changed_on,
       pc.new_status                       AS status
  FROM crawl.page_checks pc
  JOIN crawl.page_opportunities po ON po.page_id = pc.page_id
 WHERE pc.error IS NULL
   AND pc.new_status IS NOT NULL
   AND pc.prev_status IS NOT NULL
   AND pc.prev_status <> 'unknown'
   AND pc.prev_status <> pc.new_status
   AND po.coverage <> 'unverified';

REVOKE ALL ON directory.program_status_v, directory.status_history_v FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- 4. entries_mv: programs carry scope
-- A materialized view cannot gain a jsonb key in place, so it is rebuilt with the same columns, indexes and grants.
-- Nothing else depends on it (checked with pg_depend); the RPCs read it by column name.
DROP MATERIALIZED VIEW IF EXISTS directory.entries_mv;
CREATE MATERIALIZED VIEW directory.entries_mv AS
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
  AND NOT EXISTS (SELECT 1 FROM directory.suppressions s WHERE s.opportunity_id = o.id)
WITH DATA;

CREATE UNIQUE INDEX entries_mv_slug_uq     ON directory.entries_mv (slug);
CREATE INDEX        entries_mv_state_cat   ON directory.entries_mv (state_code, category);
CREATE INDEX        entries_mv_lat         ON directory.entries_mv (latitude);
CREATE INDEX        entries_mv_search_trgm ON directory.entries_mv USING gin (search_text extensions.gin_trgm_ops);
CREATE INDEX        entries_mv_tags        ON directory.entries_mv USING gin (tags);
REVOKE ALL ON directory.entries_mv FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- 5. RPC output: scope + system page link
-- A hub page such as /volunteer or /about-us/volunteering (two path segments or fewer). A page deeper than that is usually one
-- location's own page (Ascension's Waco listing must not link to a Kansas hospital), so it is never offered as "the system page".
CREATE OR REPLACE FUNCTION directory._is_generic_url(u text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = ''
AS $$
  SELECT u IS NOT NULL AND
         length(regexp_replace(regexp_replace(regexp_replace(u, '[?#].*$', ''), '^https?://[^/]+', ''), '/+$', ''))
         - length(replace(regexp_replace(regexp_replace(regexp_replace(u, '[?#].*$', ''), '^https?://[^/]+', ''), '/+$', ''), '/', '')) <= 2
$$;
REVOKE ALL ON FUNCTION directory._is_generic_url(text) FROM PUBLIC, anon, authenticated;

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

-- applicant requirements and apply-ready text only from pages that speak for the facility
CREATE OR REPLACE FUNCTION directory._requirements(p_opportunity uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
           'ages',          CASE WHEN jsonb_typeof(r->'ages') = 'array' AND jsonb_array_length(r->'ages') > 0
                                 THEN (SELECT jsonb_agg(a::int) FROM jsonb_array_elements_text(r->'ages') a WHERE a ~ '^\d{1,2}$') END,
           'hours',         directory._safe_text(r->>'hours', 120),
           'shift',         directory._safe_text(r->>'shift', 90),
           'references',    CASE WHEN r->>'references' ~ '^\d$' THEN (r->>'references')::int END,
           'screening',     CASE WHEN jsonb_array_length(coalesce(r->'screening', '[]')) > 0 THEN r->'screening' END,
           'immunizations', CASE WHEN jsonb_array_length(coalesce(r->'immunizations', '[]')) > 0 THEN r->'immunizations' END,
           'fee',           directory._safe_text(r->>'fee', 60),
           'checked_on',    checked_on,
           'source_url',    directory._safe_url(src)))
    FROM (SELECT p.requirements AS r, (p.checked_at AT TIME ZONE 'UTC')::date AS checked_on,
                 coalesce(p.final_url, p.url) AS src
            FROM crawl.page_opportunities po
            JOIN crawl.pages p ON p.id = po.page_id
           WHERE po.opportunity_id = p_opportunity
             AND po.coverage <> 'unverified'
             AND p.requirements IS NOT NULL AND jsonb_typeof(p.requirements) = 'object'
             AND p.checked_at IS NOT NULL
           ORDER BY (po.scope = 'facility') DESC, p.checked_at DESC, p.id
           LIMIT 1) best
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

-- ---------------------------------------------------------------- 6. refresh the normal way
SELECT directory.refresh_entries();

INSERT INTO supabase_migrations.schema_migrations(version, name)
VALUES ('20261212000600', 'crawler_scope_coverage') ON CONFLICT DO NOTHING;
COMMIT;
