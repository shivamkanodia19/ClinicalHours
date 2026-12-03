-- Phase 1 of docs/seo/listing-indexing-plan.md (owner approved 2026-12-03). Idempotent.
-- seo_requirement_slugs() is read once per production build by scripts/prerender-seo.ts; with seo_directory_statuses()
-- it decides which listing pages are indexable (src/lib/seo/indexable.ts). It was written in 20261207000100 but never
-- applied. This version also counts the other facts we read from the facility's own page: a crawled volunteer contact
-- email or a direct application link. Suppressed facilities excluded. Slugs only.
CREATE OR REPLACE FUNCTION public.seo_requirement_slugs()
RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce(array_agg(e.slug ORDER BY e.slug), '{}'::text[])
  FROM directory.entries_mv e
  WHERE e.slug IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM directory.suppressions s WHERE s.opportunity_id = e.id)
    AND (
      e.apply_url IS NOT NULL
      OR directory._volunteer_email(e.id) IS NOT NULL
      OR EXISTS (SELECT 1 FROM jsonb_object_keys(directory._requirements(e.id)) k WHERE k NOT IN ('checked_on', 'source_url'))
    )
$$;
REVOKE ALL ON FUNCTION public.seo_requirement_slugs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seo_requirement_slugs() TO anon, authenticated;
