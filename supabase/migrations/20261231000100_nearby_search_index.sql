-- Nearby search reads only the listings in the box, not the whole directory (same signature, same rows).
-- Every listing page asks for places within 60 miles. The box test compared numeric columns with float8 bounds, which no index
-- can serve, so each call read all 26k rows (about 75 ms). With search engine traffic this ran the free-tier database out of
-- room: 1,330 statement timeouts on 2026-12-30, and failed cron jobs on 10 of the 13 days up to then.
-- Now the bounds are numeric and a btree on latitude serves them. Idempotent.
BEGIN;

CREATE INDEX IF NOT EXISTS idx_opportunities_latitude ON public.opportunities USING btree (latitude) WHERE latitude IS NOT NULL;

CREATE OR REPLACE FUNCTION public.get_opportunities_by_distance(user_lat numeric, user_lon numeric, filter_type text DEFAULT NULL::text, search_term text DEFAULT NULL::text, page_limit integer DEFAULT 20, page_offset integer DEFAULT 0, max_distance_miles numeric DEFAULT NULL::numeric)
 RETURNS TABLE(id uuid, name text, type text, location text, address text, latitude numeric, longitude numeric, hours_required text, acceptance_likelihood text, description text, requirements text[], phone text, email text, website text, avg_rating numeric, review_count bigint, distance_miles numeric, logo_url text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  safe_search_term text;
  v_lat float8 := user_lat::float8;
  v_lon float8 := user_lon::float8;
  v_limit int := least(100, greatest(1, coalesce(page_limit, 20)));
  v_offset int := least(5000, greatest(0, coalesce(page_offset, 0)));
  v_dlat float8;
  v_dlon float8;
BEGIN
  safe_search_term := CASE
    WHEN search_term IS NULL OR search_term = '' THEN NULL
    ELSE left(search_term, 100)
  END;
  IF safe_search_term IS NOT NULL THEN
    safe_search_term := replace(replace(replace(safe_search_term, '\', '\\'), '%', '\%'), '_', '\_');
  END IF;

  IF max_distance_miles IS NOT NULL THEN
    v_dlat := max_distance_miles::float8 / 69.0;
    v_dlon := max_distance_miles::float8 / (69.0 * greatest(cos(radians(v_lat)), 0.05));
  END IF;

  RETURN QUERY
  WITH cand AS (
    SELECT o.id AS oid,
           (o.latitude IS NULL OR o.longitude IS NULL) AS no_geo,
           3959.0 * 2 * asin(sqrt(
             power(sin(radians(o.latitude::float8 - v_lat) / 2), 2) +
             cos(radians(v_lat)) * cos(radians(o.latitude::float8)) *
             power(sin(radians(o.longitude::float8 - v_lon) / 2), 2))) AS d,
           o.name AS oname
      FROM opportunities o
     WHERE NOT EXISTS (SELECT 1 FROM directory.suppressions sp WHERE sp.opportunity_id = o.id)
       AND (filter_type IS NULL OR o.type::text = filter_type)
       AND (safe_search_term IS NULL
            OR o.name ILIKE '%' || safe_search_term || '%'
            OR o.location ILIKE '%' || safe_search_term || '%')
       AND (max_distance_miles IS NULL
            OR (o.latitude BETWEEN (v_lat - v_dlat)::numeric AND (v_lat + v_dlat)::numeric
                AND o.longitude BETWEEN (v_lon - v_dlon)::numeric AND (v_lon + v_dlon)::numeric))
  ),
  page AS (
    SELECT c.oid, c.no_geo, c.d, c.oname
      FROM cand c
     WHERE max_distance_miles IS NULL OR c.d <= max_distance_miles::float8
     ORDER BY c.no_geo, c.d NULLS LAST, c.oname
     LIMIT v_limit OFFSET v_offset
  )
  SELECT
    o.id, o.name, o.type::text, o.location, o.address,
    o.latitude, o.longitude, o.hours_required,
    o.acceptance_likelihood::text, o.description, o.requirements,
    o.phone, o.email, o.website,
    coalesce(rv.avg_rating, 0::numeric), coalesce(rv.review_count, 0::bigint),
    calculate_distance_miles(user_lat, user_lon, o.latitude, o.longitude),
    o.logo_url
  FROM page p
  JOIN opportunities o ON o.id = p.oid
  LEFT JOIN LATERAL (
    SELECT avg(r.rating) AS avg_rating, count(r.id) AS review_count
      FROM reviews r WHERE r.opportunity_id = o.id
  ) rv ON true
  ORDER BY p.no_geo, p.d NULLS LAST, p.oname;
END;
$function$;

COMMIT;
