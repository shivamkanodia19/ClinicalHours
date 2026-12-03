-- MCP connector usage record + AI-assistant channel for utm_medium=mcp. Idempotent.
--
-- 1. public.mcp_tool_calls: one small row per successful connector tool call (Privacy page section 2.6 lists exactly these fields).
--    No IP, no user id, no request headers. RLS on with no policies; the only write path is log_mcp_tool_call().
-- 2. log_mcp_tool_call(): SECURITY DEFINER, granted to anon because the MCP server connects with the public anon key (see mcp/directory-server/src/env.ts).
--    Because anon can call it, it validates and truncates every field and drops inserts past a global cap
--    (120 per minute, 3000 per hour), so a caller holding the public key cannot fill the free-tier database.
-- 3. mcp_usage_summary(p_days): super admins only (public.is_super_admin()).
-- 4. run_retention(): rebuilt from the live definition (checked 2026-12-03, identical to 20261220000400) plus a 180-day delete for mcp_tool_calls.
-- 5. analytics_classify_channel(): utm_medium = 'mcp' is an ai_assistant visit (mirrors supabase/functions/track/index.ts).

create table if not exists public.mcp_tool_calls (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  tool text not null,
  client_name text,
  client_version text,
  filters jsonb not null default '{}'::jsonb,
  query_prefix text,
  result_count int,
  duration_ms int
);
create index if not exists mcp_tool_calls_created_at_idx on public.mcp_tool_calls (created_at desc);
alter table public.mcp_tool_calls enable row level security;
revoke all on public.mcp_tool_calls from public, anon, authenticated;

create or replace function public.log_mcp_tool_call(
  p_tool text,
  p_client_name text default null,
  p_client_version text default null,
  p_filters jsonb default null,
  p_query_prefix text default null,
  p_result_count int default null,
  p_duration_ms int default null
) returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_f jsonb := case when jsonb_typeof(p_filters) = 'object' then p_filters else '{}'::jsonb end;
begin
  if p_tool is null or p_tool not in ('search_opportunities','get_opportunity','list_upcoming_openings','get_directory_stats','search','fetch') then
    return;
  end if;
  -- Global cap: silently drop instead of erroring, so the caller never sees a failure.
  if (select count(*) from public.mcp_tool_calls where created_at > now() - interval '1 minute') >= 120
     or (select count(*) from public.mcp_tool_calls where created_at > now() - interval '1 hour') >= 3000 then
    return;
  end if;
  insert into public.mcp_tool_calls (tool, client_name, client_version, filters, query_prefix, result_count, duration_ms)
  values (
    p_tool,
    left(p_client_name, 60),
    left(p_client_version, 30),
    jsonb_strip_nulls(jsonb_build_object(
      'state', case when jsonb_typeof(v_f->'state') = 'string' then to_jsonb(left(v_f->>'state', 10)) end,
      'city',  case when jsonb_typeof(v_f->'city') = 'string' then to_jsonb(left(v_f->>'city', 80)) end,
      'type',  case when jsonb_typeof(v_f->'type') in ('string','array') and length((v_f->'type')::text) <= 160 then v_f->'type' end,
      'status', case when jsonb_typeof(v_f->'status') in ('string','array') and length((v_f->'status')::text) <= 160 then v_f->'status' end
    )),
    left(p_query_prefix, 80),
    case when p_result_count between 0 and 100000 then p_result_count end,
    case when p_duration_ms between 0 and 600000 then p_duration_ms end
  );
end;
$$;
revoke all on function public.log_mcp_tool_call(text, text, text, jsonb, text, int, int) from public;
grant execute on function public.log_mcp_tool_call(text, text, text, jsonb, text, int, int) to anon, authenticated, service_role;

create or replace function public.mcp_usage_summary(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_days int := least(greatest(coalesce(p_days, 30), 1), 180);
  v_since timestamptz;
begin
  if not public.is_super_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  v_since := date_trunc('day', now()) - make_interval(days => v_days - 1);
  return jsonb_build_object(
    'days', v_days,
    'total_calls', (select count(*) from public.mcp_tool_calls where created_at >= v_since),
    'by_day_tool', coalesce((
      select jsonb_agg(jsonb_build_object('day', d, 'tool', tool, 'calls', n) order by d desc, n desc)
        from (select created_at::date d, tool, count(*) n from public.mcp_tool_calls where created_at >= v_since group by 1, 2) x), '[]'::jsonb),
    'by_day_client', coalesce((
      select jsonb_agg(jsonb_build_object('day', d, 'client', client, 'calls', n) order by d desc, n desc)
        from (select created_at::date d, coalesce(client_name, 'unknown') client, count(*) n from public.mcp_tool_calls where created_at >= v_since group by 1, 2) x), '[]'::jsonb),
    'top_queries', coalesce((
      select jsonb_agg(jsonb_build_object('query_prefix', q, 'calls', n) order by n desc, q)
        from (select lower(query_prefix) q, count(*) n from public.mcp_tool_calls
               where created_at >= v_since and query_prefix is not null and query_prefix <> ''
               group by 1 order by 2 desc, 1 limit 20) x), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.mcp_usage_summary(int) from public, anon;
grant execute on function public.mcp_usage_summary(int) to authenticated, service_role;

-- run_retention(): live body plus mcp_tool_calls (180 days).
create or replace function public.run_retention()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_checks bigint := 0;
  v_cron bigint := 0;
  v_rate bigint := 0;
  v_live bigint := 0;
  v_req bigint := 0;
  v_mcp bigint := 0;
begin
  if to_regclass('crawl.page_checks') is not null then
    delete from crawl.page_checks
     where checked_at < now() - interval '180 days'
       and (
         (error is null
          and new_status is not null
          and prev_status is not null
          and prev_status <> 'unknown'
          and prev_status <> new_status) is not true
       );
    get diagnostics v_checks = row_count;
  end if;

  if to_regclass('cron.job_run_details') is not null then
    delete from cron.job_run_details where end_time < now() - interval '30 days';
    get diagnostics v_cron = row_count;
  end if;

  if to_regclass('public.edge_function_rate_limits') is not null then
    delete from public.edge_function_rate_limits where updated_at < now() - interval '1 day';
    get diagnostics v_rate = row_count;
  end if;

  if to_regclass('public.check_listing_log') is not null then
    delete from public.check_listing_log where created_at < now() - interval '30 days';
    get diagnostics v_live = row_count;
  end if;

  -- Handled queue requests older than 90 days. Open ones stay until the crawler handles them.
  -- listing_reports (the private survey) is deliberately NOT pruned here: the owner wants to keep those answers.
  if to_regclass('public.status_check_requests') is not null then
    delete from public.status_check_requests where handled_at is not null and handled_at < now() - interval '90 days';
    get diagnostics v_req = row_count;
  end if;

  if to_regclass('public.mcp_tool_calls') is not null then
    delete from public.mcp_tool_calls where created_at < now() - interval '180 days';
    get diagnostics v_mcp = row_count;
  end if;

  return jsonb_build_object(
    'page_checks', v_checks,
    'cron_job_run_details', v_cron,
    'edge_function_rate_limits', v_rate,
    'check_listing_log', v_live,
    'status_check_requests', v_req,
    'mcp_tool_calls', v_mcp
  );
end;
$$;
revoke all on function public.run_retention() from public, anon, authenticated;
grant execute on function public.run_retention() to service_role;

-- utm_medium=mcp (links returned by the connector) is an AI-assistant visit, whatever the client name in utm_source.
create or replace function public.analytics_classify_channel(p_ref_host text, p_utm_source text, p_utm_medium text)
returns text
language sql
immutable parallel safe
set search_path = public, pg_temp
as $fn$
  select case
    when public.analytics_ai_assistant(p_ref_host, p_utm_source) is not null or coalesce(p_utm_medium, '') = 'mcp' then 'ai_assistant'
    when coalesce(p_utm_medium, '') in ('email', 'e-mail', 'newsletter')
      or coalesce(p_utm_source, '') ~ '(email|newsletter|mailchimp|sendgrid|resend|klaviyo)'
      or coalesce(p_ref_host, '') ~ '(^|\.)(mail\.google\.com|outlook\.live\.com|outlook\.office\.com|outlook\.office365\.com|mail\.yahoo\.com|mail\.aol\.com)$'
      then 'email'
    when coalesce(p_utm_medium, '') in ('social', 'social-media', 'social_media', 'paid_social')
      or coalesce(p_utm_source, '') ~ '^(facebook|fb|instagram|ig|linkedin|twitter|x|tiktok|reddit|youtube|pinterest|snapchat|discord|threads)$'
      or coalesce(p_ref_host, '') ~ '(^|\.)(facebook\.com|fb\.com|instagram\.com|linkedin\.com|lnkd\.in|t\.co|twitter\.com|x\.com|reddit\.com|tiktok\.com|youtube\.com|youtu\.be|pinterest\.com|snapchat\.com|discord\.com|threads\.net|quora\.com)$'
      then 'social'
    when coalesce(p_utm_medium, '') in ('organic', 'cpc', 'ppc', 'paid_search', 'search')
      or coalesce(p_utm_source, '') ~ '^(google|bing|duckduckgo|yahoo|ecosia|brave)$'
      or coalesce(p_ref_host, '') ~ '(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.com|yahoo\.co\.[a-z]+|baidu\.com|yandex\.[a-z]+|ecosia\.org|search\.brave\.com|startpage\.com|aol\.com|qwant\.com)$'
      then 'organic_search'
    when p_ref_host is null and p_utm_source is null then 'direct'
    else 'referral'
  end
$fn$;
