-- Round 5 fixes (docs/research/2026-12-persona-usability-round5.md). Idempotent. Both sections were APPLIED to production by hand;
-- this file makes the repo match.

------------------------------------------------------------------------------
-- (a) APPLIED: listing_reports insert policy recursed on its own table (HTTP 500 on every survey answer).
-- The daily cap now reads through a SECURITY DEFINER helper, which does not re-enter the table's RLS.
------------------------------------------------------------------------------
create or replace function public.listing_reports_recent_count(p_user uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select count(*) from public.listing_reports r where r.user_id = p_user and r.created_at > now() - interval '1 day'
$$;
revoke all on function public.listing_reports_recent_count(uuid) from public, anon;
grant execute on function public.listing_reports_recent_count(uuid) to authenticated, service_role;

drop policy if exists listing_reports_owner_insert on public.listing_reports;
create policy listing_reports_owner_insert on public.listing_reports
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.listing_reports_recent_count((select auth.uid())) < 100);

------------------------------------------------------------------------------
-- (b) APPLIED: import junk in opportunities.location ("Batch CSV 5 (Raghav)", "Texas Hospitals", "West Coast Hospitals",
-- "Batch 3 (Mid)", "Batch 4 (Central/South)"). 83 rows were set to "City, ST" from the city and state_code columns.
-- Re-running only touches rows that still carry a label, and only when both columns exist.
-- NOTE: the loose pattern '(^batch |raghav|csv)' also matches "Mechanicsville" (me-chani-CSV-ille). The 6 rows that still matched
-- it after the first run are all "Mechanicsville, VA" and are correct; do not "fix" them. This pattern uses word boundaries.
------------------------------------------------------------------------------
update public.opportunities
   set location = city || ', ' || state_code
 where location ~* '(\mbatch\M|\mcsv\M|raghav|hospitals$|\([^)]*\))'
   and city is not null and btrim(city) <> ''
   and state_code is not null and btrim(state_code) <> '';
