-- Security review fixes (docs/security/2026-12-security-review.md).
-- Idempotent. Sections marked "APPLIED" were also run against production; the
-- section at the bottom marked "NOT APPLIED" is intentionally left for review.

------------------------------------------------------------------------------
-- C1 (APPLIED): token tables closed to every client role. service_role bypasses RLS.
------------------------------------------------------------------------------
drop policy if exists "Service role can insert tokens" on public.password_reset_tokens;
drop policy if exists "Service role can select tokens" on public.password_reset_tokens;
drop policy if exists "Service role can update tokens" on public.password_reset_tokens;
drop policy if exists "Service role can insert tokens" on public.email_verification_tokens;
drop policy if exists "Service role can update tokens" on public.email_verification_tokens;
drop policy if exists "Users can view own tokens"      on public.email_verification_tokens;
revoke all on public.password_reset_tokens, public.email_verification_tokens from anon, authenticated;
delete from public.password_reset_tokens;
update public.email_verification_tokens set expires_at = now() where verified_at is null and expires_at > now();

------------------------------------------------------------------------------
-- C2 (APPLIED): resumes bucket private, 5 MB, PDF/Word only, no public policies.
------------------------------------------------------------------------------
update storage.buckets
   set public = false,
       file_size_limit = 5242880,
       allowed_mime_types = array['application/pdf','application/msword',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
 where id = 'resumes';
drop policy if exists "Allow public reads from resumes" on storage.objects;
drop policy if exists "Allow public uploads to resumes" on storage.objects;

------------------------------------------------------------------------------
-- H1 (APPLIED): authorize by user id, not by the (auto-confirmed) JWT email.
-- platform_super_admins is seeded out of band (one row, by user id). The seed is
-- deliberately not in this file so no address or id lands in git:
--   insert into public.platform_super_admins(user_id) values ('<uuid>') on conflict do nothing;
------------------------------------------------------------------------------
create table if not exists public.platform_super_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.platform_super_admins enable row level security;
revoke all on public.platform_super_admins from anon, authenticated;

create or replace function public.is_super_admin()
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.platform_super_admins where user_id = (select auth.uid()));
$$;

-- No more "sign up with this address and become admin" on account re-creation.
-- Admin roles live in user_roles (see add_admin_by_email).
create or replace function public.handle_new_user_admin_check()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  return new;
end;
$$;

alter table public.hospital_pages add column if not exists admin_user_id uuid references auth.users(id) on delete set null;
update public.hospital_pages hp
   set admin_user_id = u.id
  from auth.users u
 where hp.admin_user_id is null and hp.admin_email is not null and lower(u.email) = lower(hp.admin_email);
create index if not exists hospital_pages_admin_user_id_idx on public.hospital_pages(admin_user_id);

-- Server-side pages (service role) are created with an admin_email; map it to a user id once, at insert.
-- A client insert only passes the policy if the mapped id is the caller's own.
create or replace function public.hospital_pages_set_admin_user()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if new.admin_user_id is null and new.admin_email is not null then
    select id into new.admin_user_id from auth.users where lower(email) = lower(new.admin_email) limit 1;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_hospital_pages_set_admin_user on public.hospital_pages;
create trigger trg_hospital_pages_set_admin_user before insert on public.hospital_pages
  for each row execute function public.hospital_pages_set_admin_user();

-- "Any signed-in user may insert any hospital page" policy.
drop policy if exists "Admin insert hospital_pages" on public.hospital_pages;

-- Rewrite every policy that compares hospital_pages.admin_email to the caller's email.
do $$
declare
  r record;
  pat constant text := '(?:lower\()?((?:[a-z_]+\.)?)admin_email\)? = (?:lower\(auth\.email\(\)\)|lower\(\(auth\.jwt\(\) ->> ''email''::text\)\)|\(auth\.jwt\(\) ->> ''email''::text\)|auth\.email\(\))';
  nq text; nw text; stmt text;
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check
      from pg_policies
     where schemaname in ('public','storage')
       and (coalesce(qual,'') || coalesce(with_check,'')) like '%admin_email%'
  loop
    nq := case when r.qual is null then null else regexp_replace(r.qual, pat, '\1admin_user_id = auth.uid()', 'g') end;
    nw := case when r.with_check is null then null else regexp_replace(r.with_check, pat, '\1admin_user_id = auth.uid()', 'g') end;
    if coalesce(nq,'') like '%admin_email%' or coalesce(nw,'') like '%admin_email%' then
      raise exception 'could not rewrite policy % on %.%', r.policyname, r.schemaname, r.tablename;
    end if;
    stmt := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    if nq is not null then stmt := stmt || format(' using (%s)', nq); end if;
    if nw is not null then stmt := stmt || format(' with check (%s)', nw); end if;
    execute stmt;
  end loop;
end $$;

-- Log rows may only be written as yourself.
drop policy if exists "Hospital admins can insert own activity" on public.admin_activity_log;
create policy "Hospital admins can insert own activity" on public.admin_activity_log
  for insert to authenticated
  with check (
    lower(actor_email) = lower((select auth.email()))
    and (public.is_super_admin() or hospital_page_id in (
      select hp.id from public.hospital_pages hp where hp.admin_user_id = (select auth.uid())))
  );

------------------------------------------------------------------------------
-- H2 (APPLIED): Gmail secrets leave the publicly readable row.
------------------------------------------------------------------------------
create table if not exists public.hospital_page_secrets (
  hospital_page_id uuid primary key references public.hospital_pages(id) on delete cascade,
  gmail_refresh_token text,
  gmail_email text,
  gmail_connected_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.hospital_page_secrets enable row level security;   -- no policies: service_role only
revoke all on public.hospital_page_secrets from anon, authenticated;

insert into public.hospital_page_secrets (hospital_page_id, gmail_refresh_token, gmail_email, gmail_connected_at)
select id, gmail_refresh_token, gmail_email, gmail_connected_at
  from public.hospital_pages
 where gmail_refresh_token is not null or gmail_email is not null
on conflict (hospital_page_id) do nothing;

-- Column-level SELECT: only non-sensitive columns for client roles. admin_user_id is a plain uuid and
-- must stay readable because RLS policies on other tables test it as the calling role.
revoke select on public.hospital_pages from anon, authenticated;
grant select (id, hospital_id, is_claimed, claimed_at, created_at, created_by, interview_booking_url,
              is_showcase, cloned_from_page_id, clone_version, cloned_at, page_status, admin_user_id)
  on public.hospital_pages to anon, authenticated;

-- Private fields (admin_email, gmail_email, gmail_connected_at) for the owner / platform admins only.
create or replace function public.hospital_pages_private(p_ids uuid[])
returns table (id uuid, admin_email text, gmail_email text, gmail_connected_at timestamptz)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select hp.id, hp.admin_email, s.gmail_email, s.gmail_connected_at
    from public.hospital_pages hp
    left join public.hospital_page_secrets s on s.hospital_page_id = hp.id
   where hp.id = any(p_ids)
     and (hp.admin_user_id = (select auth.uid())
          or public.is_super_admin()
          or public.has_role((select auth.uid()), 'admin'));
$$;
revoke execute on function public.hospital_pages_private(uuid[]) from public, anon;
grant execute on function public.hospital_pages_private(uuid[]) to authenticated, service_role;

-- Token columns: dropped once the edge functions read hospital_page_secrets (shipped in the same PR).
-- Kept empty-safe here: no row had a token when this ran.
update public.hospital_pages set gmail_refresh_token = null, gmail_email = null, gmail_connected_at = null
 where gmail_refresh_token is not null or gmail_email is not null or gmail_connected_at is not null;

------------------------------------------------------------------------------
-- H3 (APPLIED): no unauthenticated direct inserts.
------------------------------------------------------------------------------
drop policy if exists "Allow anonymous tracking inserts"            on public.tracking_events;
drop policy if exists "Any role can insert account deletion events" on public.account_deletion_events;
drop policy if exists "Allow anonymous insert"                      on public.guest_sessions;
drop policy if exists "Service role can insert notification log"    on public.admin_notification_log;
drop policy if exists "Service role can insert activity"            on public.admin_activity_log;
drop policy if exists "Anyone can create applications"              on public.applications;

drop policy if exists "Authenticated users can insert hospitals" on public.hospitals;
create policy "Authenticated users can insert hospitals" on public.hospitals
  for insert to authenticated
  with check (submitted_by_user_id = (select auth.uid()));

-- A hospital account can only be created for a hospital the caller submitted.
drop policy if exists "Authenticated users can create hospital accounts" on public.hospital_accounts;
create policy "Authenticated users can create hospital accounts" on public.hospital_accounts
  for insert to authenticated
  with check (exists (select 1 from public.hospitals h where h.id = hospital_id and h.submitted_by_user_id = (select auth.uid())));

-- Waitlist: the public /waitlist/:slug form stays open, but only for a real clinic, with capped fields
-- and a per-email and per-clinic hourly limit enforced in a trigger.
drop policy if exists "Anyone can submit waitlist form" on public.waitlist_submissions;
create policy "Anyone can submit waitlist form" on public.waitlist_submissions
  for insert to anon, authenticated
  with check (
    exists (select 1 from public.hospital_pages hp where hp.id = clinic_id)
    and converted_to_application_id is null and converted_at is null
    and char_length(full_name) between 1 and 200
    and char_length(email) between 3 and 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    and (phone is null or char_length(phone) <= 40)
    and (university is null or char_length(university) <= 200)
    and (major is null or char_length(major) <= 200)
    and (message is null or char_length(message) <= 2000)
    and (waitlist_id is null or exists (select 1 from public.waitlists w where w.id = waitlist_id and w.clinic_id = waitlist_submissions.clinic_id))
  );

create index if not exists waitlist_submissions_clinic_submitted_idx on public.waitlist_submissions (clinic_id, submitted_at);
create or replace function public.waitlist_insert_guard()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if (select count(*) from public.waitlist_submissions
       where clinic_id = new.clinic_id and lower(email) = lower(new.email)
         and submitted_at > now() - interval '1 hour') >= 3 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if (select count(*) from public.waitlist_submissions
       where clinic_id = new.clinic_id and submitted_at > now() - interval '1 hour') >= 300 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_waitlist_insert_guard on public.waitlist_submissions;
create trigger trg_waitlist_insert_guard before insert on public.waitlist_submissions
  for each row execute function public.waitlist_insert_guard();

------------------------------------------------------------------------------
-- H4 (APPLIED): the public directory is writable by platform admins only.
-- Two pre-existing user-created rows are left in place for the owner to review.
------------------------------------------------------------------------------
drop policy if exists "Authenticated users can create opportunities" on public.opportunities;
drop policy if exists "Users can update own opportunities"           on public.opportunities;
drop policy if exists "Users can delete own opportunities"           on public.opportunities;
drop policy if exists "Admins manage opportunities"                  on public.opportunities;
create policy "Admins manage opportunities" on public.opportunities
  for all to authenticated
  using (public.has_role((select auth.uid()), 'admin'))
  with check (public.has_role((select auth.uid()), 'admin'));

------------------------------------------------------------------------------
-- H5 (APPLIED): clinic-files is private, size/type limited, and writable only by platform admins or the
-- owner of the position an application document belongs to. Layout: application-documents/<application_id>/<file>,
-- avatars/<student_id>.<ext>.
------------------------------------------------------------------------------
drop policy if exists "Clinic admins can delete files" on storage.objects;
drop policy if exists "Clinic admins can upload files" on storage.objects;
drop policy if exists "Clinic admins can read files"   on storage.objects;
drop policy if exists "Public read clinic files"       on storage.objects;
drop policy if exists "Clinic files read"   on storage.objects;
drop policy if exists "Clinic files insert" on storage.objects;
drop policy if exists "Clinic files update" on storage.objects;
drop policy if exists "Clinic files delete" on storage.objects;

update storage.buckets
   set public = false,
       file_size_limit = 10485760,
       allowed_mime_types = array['application/pdf','application/msword',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'image/png','image/jpeg','image/webp']
 where id = 'clinic-files';

create or replace function public.clinic_file_access(p_name text)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select public.is_super_admin()
      or public.has_role((select auth.uid()), 'admin')
      or (
        (storage.foldername(p_name))[1] = 'application-documents'
        and exists (
          select 1
            from public.student_applications sa
            join public.hospital_positions hp on hp.id = sa.position_id
            join public.hospital_pages hpg on hpg.id = hp.hospital_page_id
           where sa.id::text = (storage.foldername(p_name))[2]
             and hpg.admin_user_id = (select auth.uid())
        )
      );
$$;
revoke execute on function public.clinic_file_access(text) from public, anon;
grant execute on function public.clinic_file_access(text) to authenticated, service_role;

create policy "Clinic files read"   on storage.objects for select to authenticated
  using (bucket_id = 'clinic-files' and public.clinic_file_access(name));
create policy "Clinic files insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'clinic-files' and public.clinic_file_access(name));
create policy "Clinic files update" on storage.objects for update to authenticated
  using (bucket_id = 'clinic-files' and public.clinic_file_access(name))
  with check (bucket_id = 'clinic-files' and public.clinic_file_access(name));
create policy "Clinic files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'clinic-files' and public.clinic_file_access(name));

-- Resumes: platform admins and the owner of the position the student applied to can read; owners keep theirs.
drop policy if exists "Clinic admins read applicant resumes" on storage.objects;
create policy "Clinic admins read applicant resumes" on storage.objects for select to authenticated
  using (bucket_id = 'resumes' and exists (
    select 1
      from public.student_applications sa
      join public.hospital_positions hp on hp.id = sa.position_id
      join public.hospital_pages hpg on hpg.id = hp.hospital_page_id
     where sa.student_id::text = (storage.foldername(name))[1]
       and hpg.admin_user_id = (select auth.uid())));

------------------------------------------------------------------------------
-- M2 (APPLIED): clinic admins cannot rewrite applicant profiles; users cannot self-verify.
------------------------------------------------------------------------------
drop policy if exists "Hospital admins can update applicant avatar" on public.profiles;

create or replace function public.profiles_preserve_premium_and_billing_columns()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if (select auth.role()) = 'authenticated' then
    new.is_premium := old.is_premium;
    new.premium_expires_at := old.premium_expires_at;
    new.stripe_customer_id := old.stripe_customer_id;
    new.stripe_subscription_id := old.stripe_subscription_id;
    new.email_verified := old.email_verified;
    new.premium_source := old.premium_source;
  end if;
  return new;
end;
$$;

------------------------------------------------------------------------------
-- M3 (APPLIED): RPCs nobody calls from the client, or that only make sense signed in.
------------------------------------------------------------------------------
revoke execute on function public.submit_guest_hospital_application(uuid,text,text,jsonb,uuid,uuid) from public, anon, authenticated;
grant  execute on function public.submit_guest_hospital_application(uuid,text,text,jsonb,uuid,uuid) to service_role;

do $$
declare f text;
begin
  foreach f in array array[
    'public.delete_user_account()',
    'public.deploy_hospital_opportunity(uuid)',
    'public.link_opportunity_to_hospital(uuid,uuid)',
    'public.hospital_confirm_interview_ha(uuid,timestamptz)',
    'public.hospital_list_applications(uuid,text,text)',
    'public.hospital_request_interview_ha(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

------------------------------------------------------------------------------
-- M4 (APPLIED): a linked Google identity only verifies the account when it is the account's own address.
------------------------------------------------------------------------------
create or replace function public.mark_google_email_verified()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.provider = 'google'
     and coalesce((new.identity_data->>'email_verified')::boolean, false)
     and lower(coalesce(new.identity_data->>'email','')) = lower(coalesce((select u.email from auth.users u where u.id = new.user_id), '')) then
    update public.profiles set email_verified = true
    where id = new.user_id and coalesce(email_verified, false) = false;
  end if;
  return new;
end;
$$;

------------------------------------------------------------------------------
-- L1 (APPLIED): persona flag is server-controlled (app_metadata), not user-editable user_metadata.
------------------------------------------------------------------------------
update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"test_persona": true}'::jsonb
 where raw_user_meta_data ? 'test_persona' and not coalesce(raw_app_meta_data, '{}'::jsonb) ? 'test_persona';

create or replace function public.is_internal_user(p_user_id uuid)
returns boolean
language sql stable security definer
set search_path = public, auth
as $$
  select p_user_id is not null and (
       exists (select 1 from public.analytics_excluded_users e where e.user_id = p_user_id)
    or exists (select 1 from public.user_roles r where r.user_id = p_user_id and r.role in ('admin', 'moderator'))
    or exists (select 1 from public.hospital_members m where m.user_id = p_user_id)
    or exists (select 1 from public.clinic_members c where c.user_id = p_user_id and c.onboarding_source = 'existing_staff')
    or exists (select 1 from auth.users u
                where u.id = p_user_id
                  and (public.analytics_is_internal_email(u.email)
                       or u.raw_app_meta_data ? 'test_persona'))
  )
$$;

------------------------------------------------------------------------------
-- L2 / L3 / L7 (APPLIED): trim the API surface.
------------------------------------------------------------------------------
alter view public.opportunities_with_ratings set (security_invoker = true);
do $$
declare v record;
begin
  for v in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' loop
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from anon, authenticated', v.relname);
  end loop;
end $$;
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'public.handle_new_user()',
    'public.handle_new_user_admin_check()',
    'public.sync_premium_status()',
    'public.trg_log_admin_note_added()',
    'public.trg_log_application_status_changed()',
    'public.trg_log_application_submitted()',
    'public.update_updated_at_column()',
    'public.seed_default_email_templates()',
    'public.profiles_preserve_premium_and_billing_columns()',
    'public.mark_google_email_verified()',
    'public.hospital_pages_set_admin_user()',
    'public.waitlist_insert_guard()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;

------------------------------------------------------------------------------
-- NOT APPLIED (needs a signed-in delete-account test, or a policy decision first)
------------------------------------------------------------------------------
-- M7: make delete_user_account honor the Privacy page. Resume objects are removed by the client through the
-- storage API before calling the RPC (direct deletes from storage.objects are blocked by protect_delete).
--   alter table public.clinic_files drop constraint clinic_files_uploaded_by_fkey,
--     add constraint clinic_files_uploaded_by_fkey foreign key (uploaded_by) references auth.users(id) on delete set null;
--   -- inside delete_user_account(), before the profile delete:
--   --   update applications set student_name = null, student_email = null, student_phone = null,
--   --          essay_responses = null, resume_url = null where student_id = v_user_id;
--   --   and store encode(sha256(convert_to(lower(v_email),'utf8')),'hex') instead of v_email.
--
-- L5: has_role(uuid, app_role) and get_user_hospital_account_ids(uuid) are anon-callable. RLS policies on other
-- tables call them as the invoking role, so revoking from anon can turn anon reads into 42501 errors. Test each
-- public read path first, then:
--   revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
--   revoke execute on function public.get_user_hospital_account_ids(uuid) from public, anon;
--
-- Final cleanup once the new edge functions are deployed (they now read hospital_page_secrets):
--   alter table public.hospital_pages drop column gmail_refresh_token, drop column gmail_email, drop column gmail_connected_at;
--
-- Owner steps: turn on Auth "Confirm email" and leaked-password protection when email sending is live; set CRON_SECRET.
