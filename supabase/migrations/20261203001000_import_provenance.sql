-- Directory expansion provenance (additive). Rows added from directory.facility_candidates carry
--   source        = 'cms_hospice' | 'hrsa_health_center' | 'va_facility'   (existing column)
--   external_id   = the federal id (CCN, BPHC site number, VA station number) (existing column;
--                   UNIQUE (source, external_id) makes a re-run idempotent)
--   import_batch  = batch id, e.g. 'expansion-2026-12-03-cms_hospice-01'     (new)
--   imported_at   = timestamp of the import transaction                        (new)
-- A batch is removed with: DELETE FROM public.opportunities WHERE import_batch = '<id>';
-- Also allows the tag 'medicare_volunteer_program' (42 CFR 418.78: hospices must use volunteers).
-- No existing row or user-facing column is changed.
BEGIN;

ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS import_batch text,
  ADD COLUMN IF NOT EXISTS imported_at  timestamptz;

CREATE INDEX IF NOT EXISTS idx_opportunities_import_batch
  ON public.opportunities (import_batch) WHERE import_batch IS NOT NULL;

COMMENT ON COLUMN public.opportunities.import_batch IS 'Set only on rows added by scripts/directory/import-candidates.ts; DELETE ... WHERE import_batch = <id> removes a whole batch.';
COMMENT ON COLUMN public.opportunities.imported_at  IS 'Time of the import transaction that created the row.';

ALTER TABLE public.opportunities DROP CONSTRAINT IF EXISTS opportunities_tags_valid;
ALTER TABLE public.opportunities
  ADD CONSTRAINT opportunities_tags_valid CHECK (
    tags IS NULL OR tags <@ ARRAY['va','pediatric','behavioral','rehab_ltc','academic','critical_access','rural','medicare_volunteer_program']::text[]
  ) NOT VALID;

INSERT INTO supabase_migrations.schema_migrations(version, name) VALUES ('20261203001000', 'import_provenance') ON CONFLICT DO NOTHING;
COMMIT;
