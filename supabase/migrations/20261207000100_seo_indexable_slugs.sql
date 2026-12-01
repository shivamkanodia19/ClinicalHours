-- Slugs of listings that have data of their own, so their pages may be indexed (see src/lib/seo/indexable.ts):
--   * the best program has a confirmed (not unknown) effective application status, or
--   * the crawler extracted applicant requirements (directory._requirements, same source mcp_get_opportunity uses).
-- Reviews and opportunities.requirements are checked by the build itself.
-- Returns one text[] (not SETOF) so PostgREST's max-rows cap can't truncate it.
-- Read once per production build by scripts/prerender-seo.ts. Same status logic and suppression check as
-- mcp_directory_stats; exposes nothing the MCP tools don't already return (slugs only). This is the fifth
-- anon-callable RPC next to the four mcp_* ones (docs/directory/read-api.md).
CREATE OR REPLACE FUNCTION public.seo_indexable_slugs()
RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce(array_agg(e.slug ORDER BY e.slug), '{}'::text[])
  FROM directory.entries_mv e
  LEFT JOIN LATERAL (
    SELECT f.status FROM (SELECT 1 WHERE e.raw_status IS NOT NULL LIMIT 1) gate
    CROSS JOIN LATERAL directory.effective_status(e.raw_status, e.opens_on, e.closes_on, e.checked_at, e.confidence, directory._today()) f
  ) es ON true
  WHERE e.slug IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM directory.suppressions s WHERE s.opportunity_id = e.id)
    AND (
      coalesce(es.status, 'unknown'::public.application_status) <> 'unknown'::public.application_status
      OR EXISTS (SELECT 1 FROM jsonb_object_keys(directory._requirements(e.id)) k
                 WHERE k NOT IN ('checked_on', 'source_url'))
    )
$$;

REVOKE ALL ON FUNCTION public.seo_indexable_slugs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seo_indexable_slugs() TO anon, authenticated;
