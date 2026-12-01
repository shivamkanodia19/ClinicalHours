-- Slugs of listings where the crawler extracted applicant requirements (directory._requirements, the same source
-- mcp_get_opportunity's 'requirements' field uses). Read once per production build by scripts/prerender-seo.ts:
-- together with seo_directory_statuses (confirmed status), it decides which listing pages are indexable
-- (src/lib/seo/indexable.ts). Suppressed facilities excluded. Exposes slugs only.
-- Returns one text[] (a scalar, so PostgREST's 1000-row cap does not apply).
CREATE OR REPLACE FUNCTION public.seo_requirement_slugs()
RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce(array_agg(e.slug ORDER BY e.slug), '{}'::text[])
  FROM directory.entries_mv e
  WHERE e.slug IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM directory.suppressions s WHERE s.opportunity_id = e.id)
    AND EXISTS (SELECT 1 FROM jsonb_object_keys(directory._requirements(e.id)) k
                WHERE k NOT IN ('checked_on', 'source_url'))
$$;

REVOKE ALL ON FUNCTION public.seo_requirement_slugs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seo_requirement_slugs() TO anon, authenticated;
