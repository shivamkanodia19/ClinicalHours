// student-analytics: read-only, token-gated analytics API for external agents.
//
// Security model (v2):
//   - Token ONLY via header: `x-api-token: <ANALYTICS_API_TOKEN>` or
//     `Authorization: Bearer <ANALYTICS_API_TOKEN>`. Query-string tokens are rejected.
//   - Never logs request parameters or tokens.
//   - Only allowlisted reports (admin RPCs over the clean analytics views) and
//     allowlisted datasets with explicit column lists. No raw profiles, phone
//     numbers, Stripe ids, notes, essays or tokens are reachable.
//
// Usage:
//   GET ?report=_list
//   GET ?report=overview&since=ISO&until=ISO
//   GET ?report=timeseries&metric=visitors&granularity=day&since=ISO&until=ISO
//   GET ?report=acquisition|funnel|content&since=ISO&until=ISO
//   GET ?report=students&search=&segment=active&sort=last_seen&limit=50&offset=0
//   GET ?report=student&user_id=UUID
//   GET ?report=retention&weeks=12
//   GET ?report=health
//   GET ?dataset=_list
//   GET ?dataset=students&limit=100&offset=0&order=created_at.desc&state=eq.TX
// (`analytics=` and `table=` are accepted as aliases of `report=` / `dataset=`.)

import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "x-api-token, authorization, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const MAX_LIMIT = 500;

type ReportDef = {
  rpc: string;
  args: (p: URLSearchParams) => Record<string, unknown>;
  usage: string;
};

const range = (p: URLSearchParams) => ({
  p_since: p.get("since") ?? undefined,
  p_until: p.get("until") ?? undefined,
});

const REPORTS: Record<string, ReportDef> = {
  overview: { rpc: "get_student_overview", args: range, usage: "since=ISO&until=ISO" },
  timeseries: {
    rpc: "get_student_timeseries",
    args: (p) => ({
      p_metric: p.get("metric") ?? "visitors",
      ...range(p),
      p_granularity: p.get("granularity") ?? "day",
    }),
    usage:
      "metric=visitors|sessions|page_views|signups|active_students|opportunity_views|outbound_apply_clicks|searches|saves|hours_logged|applications|wau|mau&granularity=hour|day|week|month&since=ISO&until=ISO",
  },
  acquisition: { rpc: "get_acquisition", args: range, usage: "since=ISO&until=ISO" },
  funnel: { rpc: "get_signup_funnel", args: range, usage: "since=ISO&until=ISO" },
  content: { rpc: "get_content_engagement", args: range, usage: "since=ISO&until=ISO" },
  students: {
    rpc: "get_student_list",
    args: (p) => ({
      p_search: p.get("search") ?? undefined,
      p_segment: p.get("segment") ?? undefined,
      p_sort: p.get("sort") ?? undefined,
      p_limit: Math.min(Number(p.get("limit") ?? 50) || 50, 200),
      p_offset: Math.max(Number(p.get("offset") ?? 0) || 0, 0),
    }),
    usage: "search=&segment=new|active|cooling|dormant|never&sort=last_seen|joined|name|saves|hours|sessions|apply_clicks|applications&limit=50&offset=0",
  },
  student: {
    rpc: "get_student_detail",
    args: (p) => ({ p_user_id: p.get("user_id") }),
    usage: "user_id=UUID",
  },
  retention: {
    rpc: "get_retention_cohorts",
    args: (p) => ({ p_weeks: Number(p.get("weeks") ?? 12) || 12 }),
    usage: "weeks=12",
  },
  health: { rpc: "get_data_health", args: () => ({}), usage: "" },
};

// Legacy report names from v1 map onto the clean v2 reports.
const REPORT_ALIASES: Record<string, string> = {
  kpis: "overview",
  cohort: "students",
};

// Datasets: table/view + explicit column allowlist (also the filterable columns).
const DATASETS: Record<string, { source: string; columns: string[]; defaultOrder: string }> = {
  students: {
    source: "analytics_students",
    columns: [
      "id", "full_name", "email", "university", "graduation_year", "pre_med_track", "major", "city", "state",
      "clinical_hours", "is_premium", "premium_source", "created_at", "last_sign_in_at", "email_confirmed_at",
    ],
    defaultOrder: "created_at",
  },
  events: {
    source: "analytics_clean_events",
    columns: [
      "id", "created_at", "event_type", "page_url", "user_id", "anon_id", "session_key", "metadata",
      "device_type", "browser", "os", "country", "source_channel", "first_referrer_host", "landing_path",
      "utm_source", "utm_medium", "utm_campaign",
    ],
    defaultOrder: "created_at",
  },
  saved_opportunities: {
    source: "saved_opportunities",
    columns: ["id", "user_id", "opportunity_id", "status", "applied", "heard_back", "scheduled_interview", "created_at", "updated_at"],
    defaultOrder: "created_at",
  },
  experience_entries: {
    source: "experience_entries",
    columns: ["id", "user_id", "opportunity_id", "hours", "entry_date", "activity_type", "created_at"],
    defaultOrder: "created_at",
  },
  student_applications: {
    source: "student_applications",
    columns: ["id", "position_id", "student_id", "status", "submitted_at", "reviewed_at"],
    defaultOrder: "submitted_at",
  },
  opportunities: {
    source: "opportunities",
    columns: ["id", "name", "type", "location", "slug", "website", "created_at", "updated_at"],
    defaultOrder: "created_at",
  },
};

const DATASET_ALIASES: Record<string, string> = {
  profiles: "students",
  student: "students",
  users: "students",
  admin_student_summary: "students",
  tracking_events: "events",
  saved: "saved_opportunities",
  experiences: "experience_entries",
  applications: "student_applications",
};

const FILTER_OPS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "ilike", "in", "is"]);
const RESERVED = new Set(["dataset", "table", "report", "analytics", "select", "limit", "offset", "order", "count_only"]);

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  const len = Math.max(ab.length, bb.length);
  for (let i = 0; i < len; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });

  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const expected = Deno.env.get("ANALYTICS_API_TOKEN");
  if (!expected) return json({ error: "Server not configured" }, 500);

  const url = new URL(req.url);
  const params = url.searchParams;
  if (params.has("token")) {
    return json({ error: "Send the token in the x-api-token header, not the URL." }, 400);
  }
  const provided = req.headers.get("x-api-token") ??
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!provided || !timingSafeEqual(provided, expected)) return json({ error: "Unauthorized" }, 401);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  try {
    // ---- Reports (admin RPCs) ----
    const reportParam = (params.get("report") ?? params.get("analytics"))?.toLowerCase();
    if (reportParam) {
      if (reportParam === "_list") {
        return json({
          reports: Object.fromEntries(Object.entries(REPORTS).map(([k, v]) => [k, `?report=${k}${v.usage ? "&" + v.usage : ""}`])),
          datasets: Object.keys(DATASETS),
          definitions: "See docs/revamp/tracking.md (metric definitions).",
        });
      }
      const key = REPORT_ALIASES[reportParam] ?? reportParam;
      const def = REPORTS[key];
      if (!def) return json({ error: `Unknown report '${reportParam}'. Use report=_list.` }, 400);

      const args = def.args(params);
      for (const k of Object.keys(args)) if (args[k] === undefined || args[k] === null) delete args[k];
      if (key === "student" && !args.p_user_id) return json({ error: "report=student requires user_id" }, 400);

      const { data, error } = await supabase.rpc(def.rpc, args);
      if (error) return json({ error: error.message }, 400);
      return json({ report: key, data });
    }

    // ---- Datasets (allowlisted columns only) ----
    const datasetParam = (params.get("dataset") ?? params.get("table"))?.toLowerCase();
    if (!datasetParam || datasetParam === "_list") {
      return json({
        datasets: Object.fromEntries(Object.entries(DATASETS).map(([k, v]) => [k, v.columns])),
        reports: Object.keys(REPORTS),
      });
    }
    const dsKey = DATASET_ALIASES[datasetParam] ?? datasetParam;
    const ds = DATASETS[dsKey];
    if (!ds) return json({ error: `Unknown dataset '${datasetParam}'. Use dataset=_list.`, datasets: Object.keys(DATASETS) }, 400);

    const requested = (params.get("select") ?? "")
      .split(",")
      .map((c) => c.trim())
      .filter((c) => c && ds.columns.includes(c));
    const select = (requested.length ? requested : ds.columns).join(",");
    const limit = Math.min(Math.max(Number(params.get("limit") ?? 100) || 100, 1), MAX_LIMIT);
    const offset = Math.max(Number(params.get("offset") ?? 0) || 0, 0);
    const countOnly = params.get("count_only") === "true";

    let query = countOnly
      ? supabase.from(ds.source).select("id", { count: "exact", head: true })
      : supabase.from(ds.source).select(select, { count: "exact" }).range(offset, offset + limit - 1);

    const [orderCol, orderDir] = (params.get("order") ?? `${ds.defaultOrder}.desc`).split(/[.\s]+/);
    if (!countOnly && ds.columns.includes(orderCol)) {
      query = query.order(orderCol, { ascending: (orderDir ?? "asc").toLowerCase() !== "desc", nullsFirst: false });
    }

    const ignored: string[] = [];
    for (const [col, raw] of params.entries()) {
      if (RESERVED.has(col)) continue;
      const m = raw.match(/^([a-z]+)\.(.*)$/i);
      if (!ds.columns.includes(col) || !m || !FILTER_OPS.has(m[1].toLowerCase())) {
        ignored.push(col);
        continue;
      }
      const op = m[1].toLowerCase();
      const val = m[2];
      if (op === "in") {
        query = query.in(col, val.replace(/^\(|\)$/g, "").split(",").map((s) => s.trim()).filter(Boolean));
      } else if (op === "is") {
        const v = val.toLowerCase();
        query = query.is(col, v === "null" ? null : v === "true" ? true : v === "false" ? false : null);
      } else {
        // deno-lint-ignore no-explicit-any
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        query = (query as any)[op](col, val);
      }
    }

    const { data, error, count } = await query;
    if (error) return json({ error: error.message }, 400);
    return json({
      dataset: dsKey,
      returned: Array.isArray(data) ? data.length : 0,
      total: count ?? null,
      data: countOnly ? undefined : data,
      ignored_params: ignored.length ? ignored : undefined,
    });
  } catch (err) {
    console.error("student-analytics: unexpected error", err instanceof Error ? err.message : "unknown");
    return json({ error: "Internal error" }, 500);
  }
});
