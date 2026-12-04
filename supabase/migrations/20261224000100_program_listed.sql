-- "Program listed": a listing whose status is unknown but that is linked to a crawled volunteer program page.
-- Unknown still means "their page never says whether applications are open"; this only adds that we DID find their program.
-- Idempotent. The `status` enum is unchanged everywhere (connector schema, tracker, alerts).
--
--  1. directory._listed_program(programs, kind): the page that counts, or NULL. Only pages the crawler read (checked), where the
--     page itself is about this facility or says it covers every location (scope facility / system_wide), the stored status is
--     'unknown', and the page URL reads like a volunteer or student program page. A system page that does not name the facility
--     (scope unverified) does NOT count.
--  2. directory._volunteer_apply_url(url): the apply link we are willing to show beside an unknown status. The crawler keeps the
--     first "Apply" style anchor on the page, which is sometimes an employment form or a loan program; those are dropped here.
--  3. directory._summary: application gets program_found; links gets volunteer_page. application.apply_url for an unknown status
--     goes through (2). Every connector tool and mcp_get_opportunity (listing page, tracker) read this, so they all change together.
--  4. mcp_get_opportunity: programs[].apply_url goes through (2) when that program's status is unknown. Rest of the body unchanged.
--  5. Explore: opportunities_with_ratings.app_status is 'program_listed' for those listings when no real status exists, and
--     status_rank becomes 0 open, 1 program listed, 2 everything else. listing_status_rows()/listing_status_map() are untouched
--     (the admin dashboard counts real statuses with them).
BEGIN;

-- ── 1 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION directory._listed_program(p_programs jsonb, p_kind text DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = ''
AS $$
  SELECT x
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_programs) = 'array' THEN p_programs ELSE '[]'::jsonb END) x
   WHERE x ->> 'raw_status' = 'unknown'
     AND x ->> 'scope' IN ('facility', 'system_wide')
     AND x ->> 'checked_at' IS NOT NULL
     -- The page we ended on must look like a volunteer or student program page. Path probes (/volunteer) sometimes redirect to a
     -- home, error or unrelated page; about 1 in 8 pages linked this way were not volunteer pages at all.
     AND x ->> 'source_url' ~* '(volunt|shadow|student|teen|junior|youth|ride-?along|intern(ship)?s?([^a-z]|$)|auxiliary|pre-?health|pre-?med)'
   ORDER BY (x ->> 'program' = p_kind) DESC NULLS LAST, (x ->> 'scope' = 'facility') DESC, x ->> 'checked_at' DESC
   LIMIT 1
$$;

-- ── 2 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION directory._volunteer_apply_url(u text)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = ''
AS $$
  SELECT CASE
    WHEN directory._safe_url(u) IS NULL THEN NULL
    WHEN u ~* '(employ|career|/jobs?(/|$|\?)|recruit|loan|nurse-corps|subscribe)' THEN NULL
    WHEN u ~* '(volunt|shadow|volgistics|vsys|givepulse|galaxydigital|getconnected|betterimpact|myimpactpage|samaritan|appform)' THEN u
  END
$$;

-- ── 3 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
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
      'apply_url', CASE WHEN h.status = 'unknown'
                        THEN coalesce(directory._volunteer_apply_url(h.apply_url), directory._volunteer_apply_url(lp.p ->> 'apply_url'))
                        ELSE directory._safe_url(h.apply_url) END,
      -- unknown status, but we read their volunteer program page (it just never says whether applications are open)
      'program_found', lp.p IS NOT NULL),
    'min_age', h.min_age,
    'links', jsonb_build_object(
      'facility_website', directory._safe_url(h.website),
      'volunteer_page', CASE WHEN lp.p IS NOT NULL THEN directory._safe_url(lp.p ->> 'source_url') END,
      'system_volunteer_page', CASE WHEN h.status = 'unknown' THEN directory._safe_url(
          (SELECT x ->> 'source_url' FROM directory.entries_mv e, LATERAL jsonb_array_elements(e.programs) x
            WHERE e.slug = h.slug AND x ->> 'program' = h.program::text AND x ->> 'scope' = 'unverified'
              AND directory._is_generic_url(x ->> 'source_url') LIMIT 1)) END))
  FROM (SELECT CASE WHEN h.status = 'unknown'
                    THEN (SELECT directory._listed_program(e.programs, h.program::text) FROM directory.entries_mv e WHERE e.slug = h.slug LIMIT 1)
               END AS p) lp
$$;

-- ── 4 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.mcp_get_opportunity(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
           'apply_url', CASE WHEN ep.status = 'unknown' THEN directory._volunteer_apply_url(ep.apply_url) ELSE directory._safe_url(ep.apply_url) END,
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
        'requirements', directory._requirements(v_id),
        'volunteer_email', directory._volunteer_email(v_id)),
    'as_of', v_today,
    'data_version', directory._data_version());
END $function$;

-- ── 5 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Listings that read as unknown but have a program page. Same "unknown" test as listing_status_rows(): a raw 'unknown' whose
-- window has not ended (a raw unknown with an ended window reads as closed and is handled there).
CREATE OR REPLACE FUNCTION public.listing_program_listed_rows()
RETURNS TABLE (opportunity_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT e.id
    FROM directory.entries_mv e
   WHERE e.raw_status = 'unknown'
     AND (e.closes_on IS NULL OR e.closes_on >= directory._today())
     AND directory._listed_program(e.programs, e.program::text) IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.listing_program_listed_rows() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.listing_program_listed_rows() TO anon, authenticated, service_role;

-- {listing id: status} for Explore: real statuses win; the rest of the program-listed places get 'program_listed'.
CREATE OR REPLACE FUNCTION public.listing_explore_status_map()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce((SELECT jsonb_object_agg(r.opportunity_id::text, 'program_listed') FROM public.listing_program_listed_rows() r), '{}'::jsonb)
         || public.listing_status_map()
$$;
REVOKE ALL ON FUNCTION public.listing_explore_status_map() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.listing_explore_status_map() TO anon, authenticated, service_role;

-- Same columns as 20261220000500; only app_status's source and status_rank change.
CREATE OR REPLACE VIEW public.opportunities_with_ratings AS
 SELECT b.id, b.type, b.latitude, b.longitude, b.acceptance_likelihood, b.created_by, b.created_at, b.updated_at,
    b.hospital_id, b.name, b.slug, b.location, b.address, b.description, b.hours_required, b.phone, b.email,
    b.website, b.requirements, b.source, b.logo_url, b.avg_rating, b.review_count, b.state_code, b.suppressed,
    b.app_status,
    (CASE WHEN b.app_status IN ('accepting', 'rolling', 'opening_soon') THEN 0
          WHEN b.app_status = 'program_listed' THEN 1
          ELSE 2 END)::smallint AS status_rank
   FROM (
     SELECT o.id,
        o.type,
        o.latitude,
        o.longitude,
        o.acceptance_likelihood,
        o.created_by,
        o.created_at,
        o.updated_at,
        o.hospital_id,
        o.name,
        o.slug,
        o.location,
        o.address,
        o.description,
        o.hours_required,
        o.phone,
        o.email,
        o.website,
        o.requirements,
        o.source,
        o.logo_url,
        COALESCE(avg(r.rating), 0::numeric) AS avg_rating,
        count(r.id) AS review_count,
        o.state_code,
        (o.id IN (SELECT public.suppressed_listing_ids())) AS suppressed,
        ((SELECT public.listing_explore_status_map()) ->> (o.id)::text) AS app_status
       FROM public.opportunities o
         LEFT JOIN public.reviews r ON o.id = r.opportunity_id
      GROUP BY o.id
   ) b;
ALTER VIEW public.opportunities_with_ratings SET (security_invoker = true);

INSERT INTO supabase_migrations.schema_migrations(version, name)
VALUES ('20261224000100', 'program_listed') ON CONFLICT DO NOTHING;
COMMIT;
