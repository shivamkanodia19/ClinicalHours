-- Reliability audit, batch C (M17, M19).
--
-- M17: the list's state filter matched location text ending ", XX", which dropped about 3,000 listings whose
--      location has no state. Expose opportunities.state_code on the ratings view so the client can filter on it.
-- M19: directory.suppressions (duplicates, correctional sites) was honoured by the connector and SEO pages but not by
--      Explore. Expose a `suppressed` flag on the view (the listing page keeps resolving suppressed places, so the
--      view still returns them) and skip suppressed places in the distance search.
--
-- directory.suppressions is not readable by anon/authenticated and the view is security_invoker, so the flag comes
-- from a small SECURITY DEFINER function that returns only ids (public listing ids already).
-- Idempotent. New view columns go at the end (CREATE OR REPLACE VIEW rule).

CREATE OR REPLACE FUNCTION public.suppressed_listing_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$ SELECT s.opportunity_id FROM directory.suppressions s $$;
REVOKE ALL ON FUNCTION public.suppressed_listing_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.suppressed_listing_ids() TO anon, authenticated, service_role;

CREATE OR REPLACE VIEW public.opportunities_with_ratings AS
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
    (o.id IN (SELECT public.suppressed_listing_ids())) AS suppressed
   FROM public.opportunities o
     LEFT JOIN public.reviews r ON o.id = r.opportunity_id
  GROUP BY o.id;
ALTER VIEW public.opportunities_with_ratings SET (security_invoker = true);

-- Distance search: same body as before, plus the suppression filter in the candidate CTE.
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
            OR (o.latitude BETWEEN v_lat - v_dlat AND v_lat + v_dlat
                AND o.longitude BETWEEN v_lon - v_dlon AND v_lon + v_dlon))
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
