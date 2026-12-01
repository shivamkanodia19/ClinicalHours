-- MCP search ranking (spec 2.4, task: ranking).
-- Order: exact city match > distance band (when a location is known) > facility type > application status > name.
-- Replaces public.mcp_search_opportunities only; signature, grants and output shape are unchanged.
-- Type priority: hospital, community_health_center, clinic, free_clinic, hospice, ems, then other.
-- Status priority: accepting, opening_soon, rolling, unknown, closed (unknown ahead of closed, unlike directory._status_rank).
BEGIN;

CREATE OR REPLACE FUNCTION directory._category_priority(c public.facility_category) RETURNS int
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = ''
AS $$ SELECT CASE c WHEN 'hospital' THEN 1 WHEN 'community_health_center' THEN 2 WHEN 'clinic' THEN 3
                    WHEN 'free_clinic' THEN 4 WHEN 'hospice' THEN 5 WHEN 'ems' THEN 6 ELSE 7 END $$;

CREATE OR REPLACE FUNCTION directory._status_priority(s public.application_status) RETURNS int
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = ''
AS $$ SELECT CASE s WHEN 'accepting' THEN 1 WHEN 'opening_soon' THEN 2 WHEN 'rolling' THEN 3
                    WHEN 'unknown' THEN 4 ELSE 5 END $$;

REVOKE ALL ON FUNCTION directory._category_priority(public.facility_category), directory._status_priority(public.application_status)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mcp_search_opportunities(
  p_query text DEFAULT NULL, p_state char(2) DEFAULT NULL, p_city text DEFAULT NULL,
  p_zip char(5) DEFAULT NULL, p_radius_miles int DEFAULT 25,
  p_categories public.facility_category[] DEFAULT NULL, p_statuses public.application_status[] DEFAULT NULL,
  p_programs public.program_kind[] DEFAULT NULL, p_max_min_age smallint DEFAULT NULL,
  p_limit int DEFAULT 10, p_offset int DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_today  date := directory._today();
  v_state  text := directory._valid_state(p_state::text);
  v_city   text := nullif(btrim(coalesce(p_city, '')), '');
  v_q      text := nullif(btrim(left(coalesce(p_query, ''), 80)), '');
  v_zip    text := nullif(btrim(coalesce(p_zip::text, '')), '');
  v_radius int  := least(100, greatest(1, coalesce(p_radius_miles, 25)));
  v_limit  int  := least(25, greatest(1, coalesce(p_limit, 10)));
  v_offset int  := least(100, greatest(0, coalesce(p_offset, 0)));
  v_lat    float8;
  v_lng    float8;
  v_total  int;
  v_res    jsonb;
  v_sugg   jsonb := '[]'::jsonb;
  v_n      int;
  v_geo    boolean;
  v_cm     text;
BEGIN
  IF v_city IS NOT NULL AND length(v_city) > 60 THEN
    RAISE EXCEPTION '''city'' must be 60 characters or fewer.' USING ERRCODE = '22023';
  END IF;
  IF v_zip IS NOT NULL AND v_zip !~ '^[0-9]{5}$' THEN
    RAISE EXCEPTION '''zip'' must be exactly 5 digits, for example ''78701''.' USING ERRCODE = '22023';
  END IF;
  IF v_city IS NOT NULL AND v_zip IS NULL AND v_state IS NULL THEN
    RAISE EXCEPTION '''city'' requires ''state'' (for example city ''Austin'' with state ''TX'').' USING ERRCODE = '22023';
  END IF;
  IF p_max_min_age IS NOT NULL AND p_max_min_age NOT BETWEEN 13 AND 21 THEN
    RAISE EXCEPTION '''max_min_age'' must be between 13 and 21.' USING ERRCODE = '22023';
  END IF;
  IF cardinality(p_categories) > 10 OR cardinality(p_statuses) > 10 OR cardinality(p_programs) > 10 THEN
    RAISE EXCEPTION 'Filter arrays accept at most 10 values.' USING ERRCODE = '22023';
  END IF;
  IF v_zip IS NULL AND v_state IS NULL AND regexp_replace(lower(coalesce(v_q, '')), '[^a-z0-9]', '', 'g') = '' THEN
    RAISE EXCEPTION 'Provide a location: ''state'' (e.g. ''TX'') or a 5-digit ''zip'', or a facility name in ''query''.' USING ERRCODE = '22023';
  END IF;

  IF v_zip IS NOT NULL THEN
    SELECT z.lat, z.lng INTO v_lat, v_lng FROM directory.zip_centroids z WHERE z.zip = v_zip;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ZIP % was not found. Try a nearby ZIP, or search by ''state'' and ''city''.', v_zip USING ERRCODE = '22023';
    END IF;
    v_city := NULL;                       -- ZIP wins over city
  ELSIF v_city IS NOT NULL THEN
    SELECT p.lat, p.lng INTO v_lat, v_lng FROM directory.place_centroids p
     WHERE p.name_lower = directory.norm_place(v_city) AND p.state_code = v_state;
    IF NOT FOUND THEN
      SELECT avg(e.latitude), avg(e.longitude) INTO v_lat, v_lng FROM directory.entries_mv e
       WHERE e.city_lower = lower(v_city) AND e.state_code = v_state AND e.latitude IS NOT NULL;
    END IF;
  END IF;
  v_geo := v_lat IS NOT NULL;
  v_cm := directory.norm_place(coalesce(v_city, v_q));

  WITH m AS MATERIALIZED (
    SELECT h FROM directory._search(v_q, v_state, v_city, v_lat, v_lng, v_radius, p_categories, p_statuses,
                                    p_programs, p_max_min_age, NULL, v_today) h),
  ranked AS (
    SELECT h, row_number() OVER (ORDER BY
             -- 1. exact city match (city argument, or a query that is exactly a city name)
             CASE WHEN v_cm IS NOT NULL AND directory.norm_place((h).city) = v_cm THEN 0 ELSE 1 END,
             -- 2. distance, in 10-mile bands so that facility type and status still order sites in the same area
             CASE WHEN v_geo AND (h).distance_miles IS NOT NULL THEN floor((h).distance_miles / 10.0) END NULLS LAST,
             -- 2b. a clear name match beats a loose one when searching by name
             CASE WHEN v_q IS NOT NULL AND v_city IS NULL AND coalesce((h).sim, 0) >= 0.5 THEN 0 ELSE 1 END,
             -- 3. facility type, 4. application status, 5. name
             directory._category_priority((h).category),
             directory._status_priority((h).status),
             (h).name, (h).slug) AS rn
    FROM m),
  sc AS (SELECT (h).status AS st, count(*)::int AS n FROM m GROUP BY 1)
  SELECT jsonb_build_object(
           'results', coalesce((SELECT jsonb_agg(directory._summary(r.h) ORDER BY r.rn)
                                FROM ranked r WHERE r.rn > v_offset AND r.rn <= v_offset + v_limit), '[]'::jsonb),
           'total', (SELECT count(*)::int FROM m),
           'status_counts', jsonb_build_object(
              'accepting',    coalesce((SELECT n FROM sc WHERE st = 'accepting'), 0),
              'opening_soon', coalesce((SELECT n FROM sc WHERE st = 'opening_soon'), 0),
              'rolling',      coalesce((SELECT n FROM sc WHERE st = 'rolling'), 0),
              'closed',       coalesce((SELECT n FROM sc WHERE st = 'closed'), 0),
              'unknown',      coalesce((SELECT n FROM sc WHERE st = 'unknown'), 0))),
         (SELECT count(*)::int FROM m)
  INTO v_res, v_total;

  -- Opaque cursors are encoded by the MCP layer around this offset; the SQL cap (offset <= 100) is the hard limit.
  v_res := v_res || jsonb_build_object(
    'next_offset', CASE WHEN v_offset + v_limit < v_total AND v_offset + v_limit <= 100 THEN v_offset + v_limit END,
    'as_of', v_today,
    'data_version', directory._data_version());

  IF v_total = 0 THEN
    IF v_geo AND v_radius < 100 THEN
      SELECT count(*) INTO v_n FROM directory._search(v_q, v_state, v_city, v_lat, v_lng, least(100, GREATEST(v_radius * 2, 50)),
             p_categories, p_statuses, p_programs, p_max_min_age, NULL, v_today);
      IF v_n > 0 THEN
        v_sugg := v_sugg || jsonb_build_array(jsonb_build_object('type', 'widen_radius',
                   'radius_miles', least(100, GREATEST(v_radius * 2, 50)), 'total', v_n));
      END IF;
    END IF;
    IF p_statuses IS NOT NULL THEN
      SELECT count(*) INTO v_n FROM directory._search(v_q, v_state, v_city, v_lat, v_lng, v_radius,
             p_categories, NULL, p_programs, p_max_min_age, NULL, v_today);
      IF v_n > 0 THEN v_sugg := v_sugg || jsonb_build_array(jsonb_build_object('type', 'drop_filter', 'filter', 'statuses', 'total', v_n)); END IF;
    END IF;
    IF p_categories IS NOT NULL THEN
      SELECT count(*) INTO v_n FROM directory._search(v_q, v_state, v_city, v_lat, v_lng, v_radius,
             NULL, p_statuses, p_programs, p_max_min_age, NULL, v_today);
      IF v_n > 0 THEN v_sugg := v_sugg || jsonb_build_array(jsonb_build_object('type', 'drop_filter', 'filter', 'categories', 'total', v_n)); END IF;
    END IF;
    IF p_programs IS NOT NULL THEN
      SELECT count(*) INTO v_n FROM directory._search(v_q, v_state, v_city, v_lat, v_lng, v_radius,
             p_categories, p_statuses, NULL, p_max_min_age, NULL, v_today);
      IF v_n > 0 THEN v_sugg := v_sugg || jsonb_build_array(jsonb_build_object('type', 'drop_filter', 'filter', 'programs', 'total', v_n)); END IF;
    END IF;
    IF p_max_min_age IS NOT NULL THEN
      SELECT count(*) INTO v_n FROM directory._search(v_q, v_state, v_city, v_lat, v_lng, v_radius,
             p_categories, p_statuses, p_programs, NULL, NULL, v_today);
      IF v_n > 0 THEN v_sugg := v_sugg || jsonb_build_array(jsonb_build_object('type', 'drop_filter', 'filter', 'max_min_age', 'total', v_n)); END IF;
    END IF;
  END IF;
  RETURN v_res || jsonb_build_object('suggestions', v_sugg);
END $$;

REVOKE ALL ON FUNCTION
  public.mcp_search_opportunities(text, char, text, char, int, public.facility_category[], public.application_status[], public.program_kind[], smallint, int, int)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.mcp_search_opportunities(text, char, text, char, int, public.facility_category[], public.application_status[], public.program_kind[], smallint, int, int)
  TO anon, authenticated;

INSERT INTO supabase_migrations.schema_migrations(version, name) VALUES ('20261203000020', 'directory_ranking') ON CONFLICT DO NOTHING;
COMMIT;
