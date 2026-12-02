-- Follow-up: most Google accounts (698) have no auth.identities row, so the first backfill missed
-- them. app_metadata (not user-editable) still records the provider, so backfill from that too.
update public.profiles p
set email_verified = true
from auth.users u
where u.id = p.id
  and coalesce(p.email_verified, false) = false
  and (u.raw_app_meta_data->>'provider' = 'google' or (u.raw_app_meta_data->'providers') ? 'google');
