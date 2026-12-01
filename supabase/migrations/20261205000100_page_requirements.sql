-- Applicant requirements (age, time commitment, references, screening, immunizations, fee) extracted
-- deterministically by the crawler (crawler/src/classify/requirements.ts). Additive: one nullable column, and
-- mcp_get_opportunity gains a 'requirements' field read straight from crawl.pages, so entries_mv and
-- program_status_v are untouched. Free-text phrases pass through directory._safe_text like evidence does.
BEGIN;

ALTER TABLE crawl.pages ADD COLUMN IF NOT EXISTS requirements jsonb;

CREATE OR REPLACE FUNCTION directory._requirements(p_opportunity uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
           'ages',          CASE WHEN jsonb_typeof(r->'ages') = 'array' AND jsonb_array_length(r->'ages') > 0
                                 THEN (SELECT jsonb_agg(a::int) FROM jsonb_array_elements_text(r->'ages') a WHERE a ~ '^\d{1,2}$') END,
           'hours',         directory._safe_text(r->>'hours', 120),
           'shift',         directory._safe_text(r->>'shift', 90),
           'references',    CASE WHEN r->>'references' ~ '^\d$' THEN (r->>'references')::int END,
           'screening',     CASE WHEN jsonb_array_length(coalesce(r->'screening', '[]')) > 0 THEN r->'screening' END,
           'immunizations', CASE WHEN jsonb_array_length(coalesce(r->'immunizations', '[]')) > 0 THEN r->'immunizations' END,
           'fee',           directory._safe_text(r->>'fee', 60),
           'checked_on',    checked_on,
           'source_url',    directory._safe_url(src)))
    FROM (SELECT p.requirements AS r, (p.checked_at AT TIME ZONE 'UTC')::date AS checked_on,
                 coalesce(p.final_url, p.url) AS src
            FROM crawl.page_opportunities po
            JOIN crawl.pages p ON p.id = po.page_id
           WHERE po.opportunity_id = p_opportunity
             AND p.requirements IS NOT NULL AND jsonb_typeof(p.requirements) = 'object'
             AND p.checked_at IS NOT NULL
           ORDER BY (po.scope = 'facility') DESC, p.checked_at DESC, p.id
           LIMIT 1) best
$$;
REVOKE ALL ON FUNCTION directory._requirements(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mcp_get_opportunity(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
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
           'confidence', ep.conf, 'source', ep.source,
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
        'requirements', directory._requirements(v_id)),
    'as_of', v_today,
    'data_version', directory._data_version());
END $$;

INSERT INTO supabase_migrations.schema_migrations(version, name)
VALUES ('20261205000100', 'page_requirements') ON CONFLICT DO NOTHING;
COMMIT;
