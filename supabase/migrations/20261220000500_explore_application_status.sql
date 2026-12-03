-- Reliability audit, batch C (M20): Explore can filter and sort by application status.
--
-- Explore reads public.opportunities_with_ratings. Application status lives in directory.entries_mv (a view over the
-- materialized view plus the live overlay), which anon cannot read. Same pattern as suppressed_listing_ids(): a small
-- SECURITY DEFINER function returns only (public listing id, effective status) for places whose status is known,
-- using the same directory.effective_status() the listing page, the connector and mcp_directory_stats() use.
-- Places with no status (about 26,000) are not returned; the view shows them as NULL.
--
-- New view columns go at the end: app_status (accepting, rolling, opening_soon, closed or NULL) and
-- status_rank (0 = taking applications now or soon, 1 = everything else) for "known-open first".
-- The map is built once per statement (uncorrelated scalar subquery, only when a column is selected).
-- Idempotent.

CREATE OR REPLACE FUNCTION public.listing_status_rows()
RETURNS TABLE (opportunity_id uuid, status text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT e.id, es.status::text
    FROM directory.entries_mv e
    CROSS JOIN LATERAL directory.effective_status(e.raw_status, e.opens_on, e.closes_on, e.checked_at, e.confidence, directory._today()) es
   WHERE e.raw_status IS NOT NULL
     -- a raw 'unknown' can only become 'closed' (window ended); skip evaluating the other ~4,500 rows
     AND (e.raw_status <> 'unknown' OR e.closes_on < directory._today())
     AND es.status IS NOT NULL
     AND es.status <> 'unknown'
$$;
REVOKE ALL ON FUNCTION public.listing_status_rows() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.listing_status_rows() TO anon, authenticated, service_role;

-- One jsonb object {listing id: status}, so the view can look a status up per row without re-running the function.
CREATE OR REPLACE FUNCTION public.listing_status_map()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$ SELECT coalesce(jsonb_object_agg(r.opportunity_id::text, r.status), '{}'::jsonb) FROM public.listing_status_rows() r $$;
REVOKE ALL ON FUNCTION public.listing_status_map() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.listing_status_map() TO anon, authenticated, service_role;

-- The inner query holds the existing columns plus app_status (one lookup, so the map is built once per statement);
-- the outer query derives status_rank from it.
CREATE OR REPLACE VIEW public.opportunities_with_ratings AS
 SELECT b.id, b.type, b.latitude, b.longitude, b.acceptance_likelihood, b.created_by, b.created_at, b.updated_at,
    b.hospital_id, b.name, b.slug, b.location, b.address, b.description, b.hours_required, b.phone, b.email,
    b.website, b.requirements, b.source, b.logo_url, b.avg_rating, b.review_count, b.state_code, b.suppressed,
    b.app_status,
    (CASE WHEN b.app_status IN ('accepting', 'rolling', 'opening_soon') THEN 0 ELSE 1 END)::smallint AS status_rank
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
        ((SELECT public.listing_status_map()) ->> (o.id)::text) AS app_status
       FROM public.opportunities o
         LEFT JOIN public.reviews r ON o.id = r.opportunity_id
      GROUP BY o.id
   ) b;
ALTER VIEW public.opportunities_with_ratings SET (security_invoker = true);

-- M23: which of MY saved places has no crawled page at all (no row in crawl.page_opportunities), so no status
-- alert can ever fire for it. Returns only the caller's own saved listing ids. Authenticated only.
CREATE OR REPLACE FUNCTION public.my_uncheckable_saved_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.opportunity_id
    FROM public.saved_opportunities s
   WHERE s.user_id = auth.uid()
     AND s.opportunity_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM crawl.page_opportunities po WHERE po.opportunity_id = s.opportunity_id)
$$;
REVOKE ALL ON FUNCTION public.my_uncheckable_saved_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_uncheckable_saved_ids() TO authenticated, service_role;
