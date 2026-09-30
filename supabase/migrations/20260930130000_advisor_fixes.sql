-- Advisor fixes: pin function search_path, add missing FK indexes

ALTER FUNCTION public.is_super_admin() SET search_path = public;
ALTER FUNCTION public.seed_default_clinic_roles(uuid) SET search_path = public;
ALTER FUNCTION public.seed_default_onboarding_steps(uuid) SET search_path = public;
ALTER FUNCTION public.set_hospital_name_lower() SET search_path = public;
ALTER FUNCTION public.sync_premium_status() SET search_path = public;
ALTER FUNCTION public.update_clinic_members_updated_at() SET search_path = public;

-- Index every public foreign key that has no index starting with its columns
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass AS tbl, c.conname,
           (SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY k.ord)
              FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)
              JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS cols
    FROM pg_constraint c
    WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
      AND NOT EXISTS (
        SELECT 1 FROM pg_index i
        WHERE i.indrelid = c.conrelid
          AND (i.indkey::int2[])[0:array_length(c.conkey,1)-1] = c.conkey)
  LOOP
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %s (%s)', 'idx_' || left(r.conname, 55), r.tbl, r.cols);
  END LOOP;
END $$;
