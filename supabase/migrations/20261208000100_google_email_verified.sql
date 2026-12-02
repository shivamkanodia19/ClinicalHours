-- Google sign-ins arrive with a provider-verified email, but profiles.email_verified was only ever
-- set by our own verify-email link, so ~700 Google users were treated as unverified (blocked from
-- saving, reviews, Q&A). Backfill them and keep new Google sign-ins in sync.

update public.profiles p
set email_verified = true
where coalesce(p.email_verified, false) = false
  and exists (select 1 from auth.identities i where i.user_id = p.id and i.provider = 'google');

create or replace function public.mark_google_email_verified()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.provider = 'google' then
    update public.profiles set email_verified = true
    where id = new.user_id and coalesce(email_verified, false) = false;
  end if;
  return new;
end;
$$;

revoke all on function public.mark_google_email_verified() from public, anon, authenticated;

drop trigger if exists on_google_identity_verified on auth.identities;
create trigger on_google_identity_verified
  after insert on auth.identities
  for each row execute function public.mark_google_email_verified();
