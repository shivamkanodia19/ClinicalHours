-- Volunteer-office email read from a page by the crawler (crawler/src/classify/contact.ts). Additive and idempotent:
-- two nullable columns on crawl.pages, one helper that picks the best stored address for a listing, and
-- mcp_get_opportunity gains a 'volunteer_email' field (the rest of its body is the live definition, unchanged).
-- Only addresses the crawler accepted are stored; the helper re-checks the shape so a bad row can never reach the API.
BEGIN;

ALTER TABLE crawl.pages ADD COLUMN IF NOT EXISTS volunteer_email text;
ALTER TABLE crawl.pages ADD COLUMN IF NOT EXISTS volunteer_email_source text
  CHECK (volunteer_email_source IS NULL OR volunteer_email_source IN ('mailto', 'text'));

-- crawler_writer already has table-wide UPDATE on crawl.pages; the explicit column grant keeps the intent visible.
GRANT UPDATE (volunteer_email, volunteer_email_source) ON crawl.pages TO crawler_writer, service_role;

CREATE OR REPLACE FUNCTION directory._volunteer_email(p_opportunity uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.volunteer_email
    FROM crawl.page_opportunities po
    JOIN crawl.pages p ON p.id = po.page_id
   WHERE po.opportunity_id = p_opportunity
     AND p.volunteer_email ~ '^[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9.-]{3,100}\.[a-z]{2,24}$'
     AND p.checked_at IS NOT NULL
   ORDER BY (po.scope = 'facility') DESC, (p.volunteer_email_source = 'mailto') DESC NULLS LAST, p.checked_at DESC, p.id
   LIMIT 1
$$;
REVOKE ALL ON FUNCTION directory._volunteer_email(uuid) FROM PUBLIC, anon, authenticated;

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
           'apply_url', directory._safe_url(ep.apply_url),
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

INSERT INTO supabase_migrations.schema_migrations(version, name)
VALUES ('20261221000200', 'page_volunteer_email') ON CONFLICT DO NOTHING;
COMMIT;
