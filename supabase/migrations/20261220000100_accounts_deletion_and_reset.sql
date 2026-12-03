-- Accounts: deletion that works, password-reset lookup, orphan rows (docs/research/2026-12-reliability-audit-second-pass.md).
-- Idempotent: safe to re-run. Applied by hand:
--   supabase db query --linked --project-ref txtzthvqbmcfciujrbpk -f supabase/migrations/20261220000100_accounts_deletion_and_reset.sql
-- Then deploy the send-password-reset edge function.
--
--   C1  Account deletion never worked: delete_user_account() and cleanup_unverified_accounts() ended in auth.delete_user(),
--       which does not exist. Both now call purge_user_account_data(): one transaction that removes every row keyed by
--       the user and then the auth user itself. delete_user_account() keeps its name and signature, so Settings is unchanged.
--   M1  Rows left behind by past deletions are removed and the missing user foreign keys are added (ON DELETE CASCADE).
--   H1  auth_user_id_by_email(): direct lookup for the password-reset function (it used to read only the first 1,000 users).
--   Not here: the M2 pre-hijack trigger (clears a password when Google proves the address). It changes sign-in behaviour
--   and needs an owner decision.

-- ============================================================================================================
-- 0. Deletion log: keep a hash of the address (not the address) and a free-text note for follow-ups.
-- ============================================================================================================
alter table public.account_deletion_events add column if not exists email_hash text;
alter table public.account_deletion_events add column if not exists notes text;

-- ============================================================================================================
-- 1. H1: direct address lookup. Service role only. Uses the unique email index, never pages through users.
-- ============================================================================================================
create or replace function public.auth_user_id_by_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select u.id
  from auth.users u
  where lower(u.email) = lower(btrim(p_email))
  order by u.created_at
  limit 1
$$;
revoke all on function public.auth_user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.auth_user_id_by_email(text) to service_role;

-- ============================================================================================================
-- 2. M1: remove rows that already point at users who no longer exist (8 saved places, their baselines, 26 tokens,
--    11 applications at the time of writing), then add the foreign keys that were missing.
-- ============================================================================================================
delete from public.saved_opportunities s where not exists (select 1 from auth.users u where u.id = s.user_id);
delete from public.saved_status_baseline s where not exists (select 1 from auth.users u where u.id = s.user_id);
delete from public.reminders s where not exists (select 1 from auth.users u where u.id = s.user_id);
delete from public.email_verification_tokens s where not exists (select 1 from auth.users u where u.id = s.user_id);
delete from public.password_reset_tokens s where not exists (select 1 from auth.users u where u.id = s.user_id);
delete from public.student_applications s where not exists (select 1 from auth.users u where u.id = s.student_id);
delete from public.application_documents s where not exists (select 1 from auth.users u where u.id = s.student_id);
delete from public.person_notes s where s.student_id is not null and not exists (select 1 from auth.users u where u.id = s.student_id);
delete from public.volunteer_tracker_entries s where s.volunteer_user_id is not null and not exists (select 1 from auth.users u where u.id = s.volunteer_user_id);
-- Analytics events keep their row but lose the dead user id.
update public.platform_events s set user_id = null where s.user_id is not null and not exists (select 1 from auth.users u where u.id = s.user_id);

do $$
declare
  f record;
begin
  for f in
    select * from (values
      ('saved_opportunities',          'user_id',            'saved_opportunities_user_id_fkey'),
      ('saved_status_baseline',        'user_id',            'saved_status_baseline_user_id_fkey'),
      ('reminders',                    'user_id',            'reminders_user_id_fkey'),
      ('email_verification_tokens',    'user_id',            'email_verification_tokens_user_id_fkey'),
      ('password_reset_tokens',        'user_id',            'password_reset_tokens_user_id_fkey'),
      ('student_applications',         'student_id',         'student_applications_student_id_fkey'),
      ('application_documents',        'student_id',         'application_documents_student_id_fkey'),
      ('person_notes',                 'student_id',         'person_notes_student_id_fkey'),
      ('volunteer_tracker_entries',    'volunteer_user_id',  'volunteer_tracker_entries_volunteer_user_id_fkey')
    ) as t(tbl, col, conname)
  loop
    if not exists (
      select 1 from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
      where c.contype = 'f' and c.conrelid = format('public.%I', f.tbl)::regclass
        and c.confrelid = 'auth.users'::regclass and a.attname = f.col
    ) then
      execute format('alter table public.%I add constraint %I foreign key (%I) references auth.users(id) on delete cascade not valid',
                     f.tbl, f.conname, f.col);
      execute format('alter table public.%I validate constraint %I', f.tbl, f.conname);
    end if;
  end loop;

  -- Events keep their row when the user goes (analytics); same for the two hospital review columns.
  if not exists (
    select 1 from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.contype = 'f' and c.conrelid = 'public.platform_events'::regclass and a.attname = 'user_id'
  ) then
    alter table public.platform_events add constraint platform_events_user_id_fkey
      foreign key (user_id) references auth.users(id) on delete set null not valid;
    alter table public.platform_events validate constraint platform_events_user_id_fkey;
  end if;
end $$;

-- ============================================================================================================
-- 3. C1: the one purge. Service role only (the delete-account edge function and the unverified-account cron).
--    Removes everything keyed by the user, writes the audit row, then deletes the auth user (which cascades to profiles,
--    hours, journal, shifts, tracker, email preferences and log, feedback, survey answers, reviews, questions, votes,
--    subscriptions row, listing reports, status checks and the auth sessions). One transaction: any failure rolls back
--    and the account stays exactly as it was.
-- ============================================================================================================
create or replace function public.purge_user_account_data(p_user uuid, p_reason text default 'user_requested')
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text;
  r record;
begin
  if p_user is null then
    raise exception 'user id required' using errcode = '22023';
  end if;

  select u.email into v_email from auth.users u where u.id = p_user;
  if not found then
    raise exception 'user not found' using errcode = 'P0002';
  end if;

  -- Staff accounts are removed by hand, not through the student path.
  if exists (select 1 from public.platform_super_admins a where a.user_id = p_user)
     or exists (select 1 from public.user_roles ur where ur.user_id = p_user and ur.role = 'admin') then
    raise exception 'staff accounts cannot be deleted here' using errcode = 'P0001';
  end if;

  -- Tables with no foreign key to auth.users (rows would otherwise stay behind).
  delete from public.email_verification_tokens where user_id = p_user;
  delete from public.password_reset_tokens where user_id = p_user;
  delete from public.saved_opportunities where user_id = p_user;     -- also removes the status baselines through saved_id
  delete from public.saved_status_baseline where user_id = p_user;
  delete from public.reminders where user_id = p_user;
  delete from public.student_applications where student_id = p_user;
  delete from public.application_documents where student_id = p_user;
  delete from public.person_notes where student_id = p_user;
  delete from public.volunteer_tracker_entries where volunteer_user_id = p_user;
  delete from public.tracking_events where user_id = p_user;
  delete from public.hospital_members where user_id = p_user;
  update public.platform_events set user_id = null where user_id = p_user;
  update public.hospitals set submitted_by_user_id = null where submitted_by_user_id = p_user;
  update public.hospitals set reviewed_by_user_id = null where reviewed_by_user_id = p_user;

  -- Every other "who did this" column that points at auth.users with NO ACTION (admin and hospital audit columns,
  -- converted guest sessions): keep the row, drop the link. Found from the catalog so new tables are covered too.
  for r in
    select quote_ident(n.nspname) || '.' || quote_ident(cl.relname) as tbl, quote_ident(a.attname) as col
    from pg_constraint c
    join pg_class cl on cl.oid = c.conrelid
    join pg_namespace n on n.oid = cl.relnamespace
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass and c.confdeltype in ('a', 'r')
      and n.nspname = 'public' and not a.attnotnull
  loop
    execute format('update %s set %s = null where %s = $1', r.tbl, r.col, r.col) using p_user;
  end loop;

  insert into public.account_deletion_events (user_id, email, email_hash, reason)
  values (p_user, null, encode(sha256(convert_to(lower(coalesce(v_email, '')), 'utf8')), 'hex'), coalesce(nullif(p_reason, ''), 'user_requested'));

  -- Cascades to profiles and everything with ON DELETE CASCADE.
  delete from auth.users where id = p_user;
end;
$$;
revoke all on function public.purge_user_account_data(uuid, text) from public, anon, authenticated;
grant execute on function public.purge_user_account_data(uuid, text) to service_role;

-- The signed-in student's own deletion. Same name and signature as before, so the app keeps calling it.
create or replace function public.delete_user_account()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  perform public.purge_user_account_data(v_user_id, 'user_requested');
end;
$$;
revoke all on function public.delete_user_account() from public, anon;
grant execute on function public.delete_user_account() to authenticated, service_role;

-- Unverified-account cleanup (cron) uses the same purge, so it can no longer leave rows behind or fail on auth.delete_user.
create or replace function public.cleanup_unverified_accounts()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  rec record;
begin
  for rec in
    select id from auth.users
    where email_confirmed_at is null
      and last_sign_in_at is null   -- never remove someone who has used the account
      and created_at < timezone('utc', now()) - interval '24 hours'
  loop
    begin
      perform public.purge_user_account_data(rec.id, 'unverified_cleanup');
    exception when others then
      raise warning 'cleanup_unverified_accounts: skipped %: %', rec.id, sqlerrm;
    end;
  end loop;
end;
$$;
revoke all on function public.cleanup_unverified_accounts() from public, anon, authenticated;
grant execute on function public.cleanup_unverified_accounts() to service_role;
