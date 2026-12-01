-- Slugs of listings whose best program has a confirmed (not unknown) effective application status.
-- Returns one text[] (not SETOF) so PostgREST's max-rows cap can't truncate it.
-- Read once per production build by scripts/prerender-seo.ts to decide which listing pages are indexable.
-- Same status logic and suppression check as mcp_directory_stats; exposes nothing the MCP tools don't already return.
CREATE OR REPLACE FUNCTION public.seo_indexable_slugs()
RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce(array_agg(e.slug ORDER BY e.slug), '{}'::text[])
  FROM directory.entries_mv e
  CROSS JOIN LATERAL directory.effective_status(e.raw_status, e.opens_on, e.closes_on, e.checked_at, e.confidence, directory._today()) es
  WHERE e.raw_status IS NOT NULL
    AND e.slug IS NOT NULL
    AND es.status IS NOT NULL
    AND es.status <> 'unknown'::public.application_status
    AND NOT EXISTS (SELECT 1 FROM directory.suppressions s WHERE s.opportunity_id = e.id)
$$;

REVOKE ALL ON FUNCTION public.seo_indexable_slugs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seo_indexable_slugs() TO anon, authenticated;
