-- Wrap auth.uid()/auth.jwt()/auth.role() in (select ...) so Postgres evaluates them once per query, not per row.
DO $$
DECLARE
  p record; q text; w text; stmt text;
  rx text := '(?<!select )auth\.(uid|jwt|role)\(\)';
BEGIN
  FOR p IN SELECT schemaname, tablename, policyname, qual, with_check FROM pg_policies
           WHERE schemaname = 'public'
             AND (coalesce(qual,'') ~* rx OR coalesce(with_check,'') ~* rx)
  LOOP
    q := regexp_replace(p.qual, rx, '(select auth.\1())', 'gi');
    w := regexp_replace(p.with_check, rx, '(select auth.\1())', 'gi');
    stmt := format('ALTER POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
    IF q IS NOT NULL THEN stmt := stmt || format(' USING (%s)', q); END IF;
    IF w IS NOT NULL THEN stmt := stmt || format(' WITH CHECK (%s)', w); END IF;
    EXECUTE stmt;
  END LOOP;
END $$;
