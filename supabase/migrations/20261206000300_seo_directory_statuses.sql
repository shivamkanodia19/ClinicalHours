-- Bulk, read-only snapshot of confirmed application statuses for the build-time SEO prerender.
-- Same data mcp_get_opportunity already serves publicly (one slug at a time); 'unknown' is left out.
-- Returns one jsonb object keyed by slug (a scalar, so PostgREST's 1000-row cap does not apply).
CREATE OR REPLACE FUNCTION public.seo_directory_statuses()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH best AS (
    SELECT DISTINCT ON (e.slug)
      e.slug, ep.program, ep.status, ep.opens_on, ep.closes_on,
      (ep.checked_at AT TIME ZONE 'UTC')::date AS checked_on,
      directory._safe_url(ep.apply_url) AS apply_url,
      directory._safe_text(ep.evidence, 200) AS evidence
    FROM directory.entries_mv e,
         LATERAL directory._eff_programs(e.programs, directory._today()) ep
    WHERE e.slug IS NOT NULL AND ep.status <> 'unknown'
    ORDER BY e.slug, ep.status_rank, directory._source_rank(ep.source), ep.checked_at DESC NULLS LAST
  )
  SELECT coalesce(jsonb_object_agg(slug, jsonb_strip_nulls(jsonb_build_object(
    'program', program, 'status', status, 'opens_on', opens_on, 'closes_on', closes_on,
    'checked_on', checked_on, 'apply_url', apply_url, 'evidence', evidence))), '{}'::jsonb)
  FROM best;
$$;
REVOKE ALL ON FUNCTION public.seo_directory_statuses() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.seo_directory_statuses() TO anon, authenticated, service_role;
