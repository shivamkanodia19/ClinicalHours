-- Live-catalog security lint. Read-only: it only reads pg_catalog, so any role can run it.
-- It raises an exception (non-zero exit with psql -v ON_ERROR_STOP=1) listing every finding.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/security-lint.sql
--
-- CI runs it when the repository secret CRAWLER_DATABASE_URL is set (see .github/workflows/ci.yml).
-- Allow-list entries go in the arrays near the top, with a reason.

do $lint$
declare
  findings text[] := '{}';
  r record;
  -- public buckets that are meant to be public (no private user content)
  public_buckets constant text[] := array['email-assets'];
  -- policies allowed to read the email claim: the audit log only records the actor's own address, it grants nothing
  email_claim_ok constant text[] := array['Hospital admins can insert own activity'];
begin
  -- 1. Writes with a constant-true condition for client roles (service_role-only policies are fine).
  for r in
    select schemaname, tablename, policyname, cmd, roles::text as roles
      from pg_policies
     where schemaname in ('public', 'storage')
       and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
       and (coalesce(qual, '') ~ '^\(?true\)?$' or coalesce(with_check, '') ~ '^\(?true\)?$')
       and roles::text <> '{service_role}'
  loop
    findings := findings || format('constant-true %s policy "%s" on %s.%s for %s', r.cmd, r.policyname, r.schemaname, r.tablename, r.roles);
  end loop;

  -- 2. Policies named "Service role ..." that are not scoped to service_role and do not test the role.
  for r in
    select schemaname, tablename, policyname, roles::text as roles
      from pg_policies
     where policyname ilike '%service role%'
       and roles::text not like '%service_role%'
       and coalesce(qual, '') || coalesce(with_check, '') not like '%service_role%'
       and coalesce(qual, '') <> 'false'
  loop
    findings := findings || format('"%s" on %s.%s is named for service_role but granted to %s', r.policyname, r.schemaname, r.tablename, r.roles);
  end loop;

  -- 3. Authorization keyed on the (possibly unverified) email claim.
  for r in
    select schemaname, tablename, policyname
      from pg_policies
     where schemaname in ('public', 'storage')
       and (coalesce(qual, '') || coalesce(with_check, '')) ~* '(auth\.email\(\)|auth\.jwt\(\)\s*->>\s*''email'')'
       and not (policyname = any (email_claim_ok))
  loop
    findings := findings || format('policy "%s" on %s.%s authorizes on the email claim (use auth.uid())', r.policyname, r.schemaname, r.tablename);
  end loop;

  -- 4. Tables in public without row level security.
  for r in
    select c.relname
      from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity
  loop
    findings := findings || format('table public.%s has row level security disabled', r.relname);
  end loop;

  -- 5. Public storage buckets that are not on the allow-list, and buckets without a size limit.
  -- (skipped when the connecting role cannot read the storage schema, e.g. the crawler role in CI)
  if has_schema_privilege(current_user, 'storage', 'usage') then
    for r in execute 'select id, public, file_size_limit from storage.buckets' loop
      if r.public and not (r.id = any (public_buckets)) then
        findings := findings || format('storage bucket %s is public', r.id);
      end if;
      if r.file_size_limit is null and not (r.id = any (public_buckets)) and r.id not like 'database_export%' then
        findings := findings || format('storage bucket %s has no file size limit', r.id);
      end if;
    end loop;
  end if;

  -- 6. Storage policies for the public/anon role that write to a bucket.
  for r in
    select policyname
      from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
       and (roles::text like '%public%' or roles::text like '%anon%')
  loop
    findings := findings || format('storage.objects policy "%s" lets anon/public write', r.policyname);
  end loop;

  -- 7. SECURITY DEFINER functions in public without a pinned search_path.
  for r in
    select p.oid::regprocedure::text as sig
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prosecdef
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
  loop
    findings := findings || format('security definer function %s has no search_path', r.sig);
  end loop;

  -- 8. Secrets must not be selectable by client roles.
  if to_regclass('public.hospital_pages') is not null
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'hospital_pages' and column_name = 'gmail_refresh_token') then
    if has_column_privilege('anon', 'public.hospital_pages', 'gmail_refresh_token', 'select')
       or has_column_privilege('authenticated', 'public.hospital_pages', 'gmail_refresh_token', 'select') then
      findings := findings || 'public.hospital_pages.gmail_refresh_token is selectable by anon/authenticated';
    end if;
  end if;
  for r in
    select t.t
      from (values ('public.password_reset_tokens'), ('public.email_verification_tokens'), ('public.hospital_page_secrets')) as t(t)
     where to_regclass(t.t) is not null
       and (has_table_privilege('anon', t.t, 'select, insert, update, delete')
         or has_table_privilege('authenticated', t.t, 'select, insert, update, delete'))
  loop
    findings := findings || format('%s is accessible to anon/authenticated', r.t);
  end loop;

  if array_length(findings, 1) is not null then
    raise exception E'security-lint found % issue(s):\n - %', array_length(findings, 1), array_to_string(findings, E'\n - ');
  end if;
  raise notice 'security-lint: clean';
end
$lint$;
