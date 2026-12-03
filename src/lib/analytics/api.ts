/**
 * Student analytics v2: typed client for the admin RPCs.
 *
 * Every number shown in /analytics comes from one of these server-side
 * functions (SECURITY DEFINER, admin-only, computed over the clean views
 * analytics_clean_events / analytics_students). Nothing here aggregates rows
 * client-side. Definitions: docs/revamp/tracking.md section 3.
 *
 * The RPCs are added by supabase/migrations/20261130000001_analytics_v2.sql.
 * Until that migration is applied (and types regenerated) calls fail with
 * "function does not exist"; those errors surface as
 * AnalyticsRpcError.kind === "missing" so the UI can show a banner.
 */

import { supabase } from "@/integrations/supabase/client";

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export type AnalyticsErrorKind = "missing" | "forbidden" | "other";

export class AnalyticsRpcError extends Error {
  kind: AnalyticsErrorKind;
  code?: string;

  constructor(message: string, kind: AnalyticsErrorKind, code?: string) {
    super(message);
    this.name = "AnalyticsRpcError";
    this.kind = kind;
    this.code = code;
  }
}

interface PgError {
  message: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}

function classify(err: PgError): AnalyticsErrorKind {
  const msg = `${err.message ?? ""} ${err.details ?? ""} ${err.hint ?? ""}`.toLowerCase();
  if (
    err.code === "PGRST202" ||
    err.code === "42883" ||
    err.code === "42P01" ||
    msg.includes("could not find the function") ||
    msg.includes("schema cache") ||
    (msg.includes("function") && msg.includes("does not exist"))
  ) {
    return "missing";
  }
  if (err.code === "42501" || msg.includes("permission denied") || msg.includes("admin")) {
    return "forbidden";
  }
  return "other";
}

export function isBackendMissing(error: unknown): boolean {
  return error instanceof AnalyticsRpcError && error.kind === "missing";
}

export function analyticsErrorMessage(error: unknown): string {
  if (error instanceof AnalyticsRpcError) {
    if (error.kind === "missing") return "The analytics backend has not been migrated yet.";
    if (error.kind === "forbidden") return "Your account does not have admin access to analytics.";
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong loading this report.";
}

// The v2 RPCs are not in the generated Database types until the migration is
// applied and types are regenerated, so call them through an untyped handle.
type UntypedRpc = (
  fn: string,
  args?: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: PgError | null }>;

async function callRpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const client = supabase as unknown as { rpc: UntypedRpc };
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new AnalyticsRpcError(error.message, classify(error), error.code);
  return data as T;
}

const iso = (d: Date) => d.toISOString();
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// ---------------------------------------------------------------------------
// get_student_overview
// ---------------------------------------------------------------------------

export interface OverviewMetrics {
  visitors: number;
  anon_visitors: number;
  sessions: number;
  page_views: number;
  new_signups: number;
  visitor_to_signup_rate: number | null;
  active_students: number;
  returning_students: number;
  opportunity_views: number;
  opportunity_page_views: number;
  searches: number;
  outbound_apply_clicks: number;
  apply_started: number;
  saves: number;
  hours_logged: number;
  hours_entries: number;
  applications: number;
}

export type OverviewMetricKey = keyof OverviewMetrics;

export interface StudentOverview extends OverviewMetrics {
  since: string;
  until: string;
  previous_since: string;
  previous_until: string;
  previous: OverviewMetrics;
}

const OVERVIEW_KEYS: OverviewMetricKey[] = [
  "visitors",
  "anon_visitors",
  "sessions",
  "page_views",
  "new_signups",
  "visitor_to_signup_rate",
  "active_students",
  "returning_students",
  "opportunity_views",
  "opportunity_page_views",
  "searches",
  "outbound_apply_clicks",
  "apply_started",
  "saves",
  "hours_logged",
  "hours_entries",
  "applications",
];

function toMetrics(raw: Record<string, unknown> | null | undefined): OverviewMetrics {
  const out = {} as Record<OverviewMetricKey, number | null>;
  for (const k of OVERVIEW_KEYS) {
    out[k] = k === "visitor_to_signup_rate" ? numOrNull(raw?.[k]) : num(raw?.[k]);
  }
  return out as unknown as OverviewMetrics;
}

export async function fetchStudentOverview(since: Date, until: Date): Promise<StudentOverview> {
  const raw = await callRpc<Record<string, unknown>>("get_student_overview", {
    p_since: iso(since),
    p_until: iso(until),
  });
  return {
    ...toMetrics(raw),
    since: String(raw?.since ?? iso(since)),
    until: String(raw?.until ?? iso(until)),
    previous_since: String(raw?.previous_since ?? ""),
    previous_until: String(raw?.previous_until ?? ""),
    previous: toMetrics(raw?.previous as Record<string, unknown> | undefined),
  };
}

// ---------------------------------------------------------------------------
// get_student_timeseries
// ---------------------------------------------------------------------------

export type TimeseriesMetric =
  | "visitors"
  | "sessions"
  | "page_views"
  | "signups"
  | "active_students"
  | "opportunity_views"
  | "outbound_apply_clicks"
  | "searches"
  | "saves"
  | "hours_logged"
  | "applications"
  | "wau"
  | "mau";

export type Granularity = "hour" | "day" | "week" | "month";

export interface TimeseriesPoint {
  bucket: string;
  value: number;
}

export async function fetchTimeseries(
  metric: TimeseriesMetric,
  since: Date,
  until: Date,
  granularity: Granularity,
): Promise<TimeseriesPoint[]> {
  const rows = await callRpc<{ bucket: string; value: number | string }[] | null>("get_student_timeseries", {
    p_metric: metric,
    p_since: iso(since),
    p_until: iso(until),
    p_granularity: granularity,
  });
  return (rows ?? []).map((r) => ({ bucket: r.bucket, value: num(r.value) }));
}

// ---------------------------------------------------------------------------
// get_acquisition
// ---------------------------------------------------------------------------

export interface AcquisitionRow {
  key: string;
  sessions: number;
  visitors: number;
  signups: number;
}

export type AcquisitionDimension =
  | "channel"
  | "referrer"
  | "utm_source"
  | "utm_campaign"
  | "landing_path"
  | "device"
  | "country"
  | "ai_assistant";

export interface Acquisition {
  since: string;
  until: string;
  totals: {
    sessions: number;
    visitors: number;
    signups: number;
    signups_stitched: number;
    signups_unattributed: number;
  };
  dims: Record<AcquisitionDimension, AcquisitionRow[]>;
}

const ACQ_DIMS: AcquisitionDimension[] = [
  "channel",
  "referrer",
  "utm_source",
  "utm_campaign",
  "landing_path",
  "device",
  "country",
  "ai_assistant",
];

export async function fetchAcquisition(since: Date, until: Date): Promise<Acquisition> {
  const raw = await callRpc<Record<string, unknown>>("get_acquisition", {
    p_since: iso(since),
    p_until: iso(until),
  });
  const t = (raw?.totals ?? {}) as Record<string, unknown>;
  const dims = {} as Record<AcquisitionDimension, AcquisitionRow[]>;
  for (const d of ACQ_DIMS) {
    const rows = Array.isArray(raw?.[d]) ? (raw[d] as Record<string, unknown>[]) : [];
    dims[d] = rows.map((r) => ({
      key: String(r.key ?? "(unknown)"),
      sessions: num(r.sessions),
      visitors: num(r.visitors),
      signups: num(r.signups),
    }));
  }
  return {
    since: String(raw?.since ?? iso(since)),
    until: String(raw?.until ?? iso(until)),
    totals: {
      sessions: num(t.sessions),
      visitors: num(t.visitors),
      signups: num(t.signups),
      signups_stitched: num(t.signups_stitched),
      signups_unattributed: num(t.signups_unattributed),
    },
    dims,
  };
}

// ---------------------------------------------------------------------------
// get_signup_funnel
// ---------------------------------------------------------------------------

export interface FunnelStep {
  key: string;
  label: string;
  count: number;
}

export interface SignupFunnel {
  since: string;
  until: string;
  visitor_steps: FunnelStep[];
  student_steps: FunnelStep[];
  guest: { entered: number; converted: number };
}

const toSteps = (v: unknown): FunnelStep[] =>
  Array.isArray(v)
    ? (v as Record<string, unknown>[]).map((s) => ({
        key: String(s.key ?? ""),
        label: String(s.label ?? s.key ?? ""),
        count: num(s.count),
      }))
    : [];

export async function fetchSignupFunnel(since: Date, until: Date): Promise<SignupFunnel> {
  const raw = await callRpc<Record<string, unknown>>("get_signup_funnel", {
    p_since: iso(since),
    p_until: iso(until),
  });
  const g = (raw?.guest ?? {}) as Record<string, unknown>;
  return {
    since: String(raw?.since ?? iso(since)),
    until: String(raw?.until ?? iso(until)),
    visitor_steps: toSteps(raw?.visitor_steps),
    student_steps: toSteps(raw?.student_steps),
    guest: { entered: num(g.entered), converted: num(g.converted) },
  };
}

// ---------------------------------------------------------------------------
// get_content_engagement
// ---------------------------------------------------------------------------

export interface TopOpportunity {
  opp_id: string;
  name: string | null;
  slug: string | null;
  type: string | null;
  city: string | null;
  state: string | null;
  views: number;
  viewers: number;
  saves: number;
  apply_clicks: number;
}

export interface SearchRow {
  query: string;
  count: number;
  visitors: number;
  avg_results?: number | null;
}

export interface PageRow {
  path: string;
  views: number;
  visitors: number;
}

export interface UsageRow {
  key: string;
  count: number;
  visitors: number;
}

export interface ContentEngagement {
  since: string;
  until: string;
  top_opportunities: TopOpportunity[];
  top_searches: SearchRow[];
  zero_result_searches: SearchRow[];
  top_pages: PageRow[];
  filter_usage: UsageRow[];
  tool_usage: UsageRow[];
}

const arr = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
const strOrNull = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));

export async function fetchContentEngagement(since: Date, until: Date): Promise<ContentEngagement> {
  const raw = await callRpc<Record<string, unknown>>("get_content_engagement", {
    p_since: iso(since),
    p_until: iso(until),
  });
  return {
    since: String(raw?.since ?? iso(since)),
    until: String(raw?.until ?? iso(until)),
    top_opportunities: arr(raw?.top_opportunities).map((o) => ({
      opp_id: String(o.opp_id ?? ""),
      name: strOrNull(o.name),
      slug: strOrNull(o.slug),
      type: strOrNull(o.type),
      city: strOrNull(o.city),
      state: strOrNull(o.state),
      views: num(o.views),
      viewers: num(o.viewers),
      saves: num(o.saves),
      apply_clicks: num(o.apply_clicks),
    })),
    top_searches: arr(raw?.top_searches).map((s) => ({
      query: String(s.query ?? ""),
      count: num(s.count),
      visitors: num(s.visitors),
      avg_results: numOrNull(s.avg_results),
    })),
    zero_result_searches: arr(raw?.zero_result_searches).map((s) => ({
      query: String(s.query ?? ""),
      count: num(s.count),
      visitors: num(s.visitors),
    })),
    top_pages: arr(raw?.top_pages).map((p) => ({
      path: String(p.path ?? ""),
      views: num(p.views),
      visitors: num(p.visitors),
    })),
    filter_usage: arr(raw?.filter_usage).map((f) => ({
      key: String(f.filter ?? "(unknown)"),
      count: num(f.count),
      visitors: num(f.visitors),
    })),
    tool_usage: arr(raw?.tool_usage).map((t) => ({
      key: String(t.tool ?? "(unknown)"),
      count: num(t.count),
      visitors: num(t.visitors),
    })),
  };
}

// ---------------------------------------------------------------------------
// get_student_list
// ---------------------------------------------------------------------------

export type StudentSegment = "new" | "active" | "cooling" | "dormant" | "never";
export type StudentSort =
  | "last_seen"
  | "joined"
  | "name"
  | "saves"
  | "hours"
  | "sessions"
  | "apply_clicks"
  | "applications";

export interface StudentListRow {
  user_id: string;
  full_name: string | null;
  email: string | null;
  university: string | null;
  graduation_year: number | null;
  state: string | null;
  joined_at: string;
  last_seen_at: string | null;
  sessions_30d: number;
  saves: number;
  apply_clicks: number;
  hours_logged: number;
  applications: number;
  is_premium: boolean;
  segment: StudentSegment;
}

export interface StudentListParams {
  search?: string;
  segment?: StudentSegment | "all";
  sort?: StudentSort;
  limit?: number;
  offset?: number;
}

export interface StudentListPage {
  rows: StudentListRow[];
  total: number;
}

export const STUDENT_LIST_MAX_PAGE = 200;

export async function fetchStudentList(params: StudentListParams): Promise<StudentListPage> {
  const rows = await callRpc<Record<string, unknown>[] | null>("get_student_list", {
    p_search: params.search?.trim() || null,
    p_segment: params.segment && params.segment !== "all" ? params.segment : null,
    p_sort: params.sort ?? "last_seen",
    p_limit: Math.min(Math.max(params.limit ?? 50, 1), STUDENT_LIST_MAX_PAGE),
    p_offset: Math.max(params.offset ?? 0, 0),
  });
  const list = rows ?? [];
  return {
    total: list.length > 0 ? num(list[0].total_count) : 0,
    rows: list.map((r) => ({
      user_id: String(r.user_id),
      full_name: strOrNull(r.full_name),
      email: strOrNull(r.email),
      university: strOrNull(r.university),
      graduation_year: numOrNull(r.graduation_year),
      state: strOrNull(r.state),
      joined_at: String(r.joined_at),
      last_seen_at: strOrNull(r.last_seen_at),
      sessions_30d: num(r.sessions_30d),
      saves: num(r.saves),
      apply_clicks: num(r.apply_clicks),
      hours_logged: num(r.hours_logged),
      applications: num(r.applications),
      is_premium: Boolean(r.is_premium),
      segment: (String(r.segment ?? "never") as StudentSegment),
    })),
  };
}

/**
 * Pages through every matching student (200 per request) for CSV export.
 * Stops at `hardCap` rows as a safety net.
 */
export async function fetchAllStudents(
  params: Omit<StudentListParams, "limit" | "offset">,
  onProgress?: (loaded: number, total: number) => void,
  hardCap = 50_000,
): Promise<StudentListRow[]> {
  const all: StudentListRow[] = [];
  let offset = 0;
  let total = Infinity;
  while (offset < total && all.length < hardCap) {
    const page = await fetchStudentList({ ...params, limit: STUDENT_LIST_MAX_PAGE, offset });
    total = page.total;
    all.push(...page.rows);
    onProgress?.(all.length, total);
    if (page.rows.length < STUDENT_LIST_MAX_PAGE) break;
    offset += STUDENT_LIST_MAX_PAGE;
  }
  return all;
}

// ---------------------------------------------------------------------------
// get_student_detail
// ---------------------------------------------------------------------------

export interface FirstTouch {
  first_seen_at: string | null;
  source_channel: string | null;
  first_referrer_host: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  landing_path: string | null;
  device_type: string | null;
  country: string | null;
  ai_assistant: string | null;
  stitched: boolean | null;
}

export interface TimelineItem {
  occurred_at: string | null;
  kind: "event" | "save" | "hours" | "application";
  event_type: string;
  path: string | null;
  detail: Record<string, unknown>;
  pre_signup: boolean;
}

export interface StudentDetail {
  profile: {
    id: string;
    full_name: string | null;
    email: string | null;
    university: string | null;
    graduation_year: number | null;
    pre_med_track: string | null;
    major: string | null;
    city: string | null;
    state: string | null;
    clinical_hours: number | null;
    is_premium: boolean;
    premium_source: string | null;
    created_at: string;
    last_sign_in_at: string | null;
    email_confirmed_at: string | null;
    is_internal: boolean;
  };
  first_touch: FirstTouch | null;
  stats: {
    first_seen_at: string | null;
    last_seen_at: string | null;
    sessions: number;
    sessions_30d: number;
    page_views: number;
    pre_signup_page_views: number;
    opportunity_views: number;
    outbound_apply_clicks: number;
    saves: number;
    hours_logged: number;
    applications: number;
  };
  timeline: TimelineItem[];
  saves: {
    opportunity_id: string;
    name: string | null;
    location: string | null;
    slug: string | null;
    status: string | null;
    applied: boolean | null;
    created_at: string;
  }[];
  experience: {
    id: string;
    hours: number;
    entry_date: string | null;
    activity_type: string | null;
    organization: string | null;
    created_at: string;
  }[];
  applications: {
    id: string;
    position_id: string | null;
    status: string | null;
    submitted_at: string | null;
    reviewed_at: string | null;
  }[];
}

export async function fetchStudentDetail(userId: string): Promise<StudentDetail | null> {
  const raw = await callRpc<Record<string, unknown> | null>("get_student_detail", { p_user_id: userId });
  if (!raw) return null;
  const p = (raw.profile ?? {}) as Record<string, unknown>;
  const s = (raw.stats ?? {}) as Record<string, unknown>;
  const ft = raw.first_touch as Record<string, unknown> | null | undefined;
  return {
    profile: {
      id: String(p.id ?? userId),
      full_name: strOrNull(p.full_name),
      email: strOrNull(p.email),
      university: strOrNull(p.university),
      graduation_year: numOrNull(p.graduation_year),
      pre_med_track: strOrNull(p.pre_med_track),
      major: strOrNull(p.major),
      city: strOrNull(p.city),
      state: strOrNull(p.state),
      clinical_hours: numOrNull(p.clinical_hours),
      is_premium: Boolean(p.is_premium),
      premium_source: strOrNull(p.premium_source),
      created_at: String(p.created_at ?? ""),
      last_sign_in_at: strOrNull(p.last_sign_in_at),
      email_confirmed_at: strOrNull(p.email_confirmed_at),
      is_internal: Boolean(p.is_internal),
    },
    first_touch: ft
      ? {
          first_seen_at: strOrNull(ft.first_seen_at),
          source_channel: strOrNull(ft.source_channel),
          first_referrer_host: strOrNull(ft.first_referrer_host),
          utm_source: strOrNull(ft.utm_source),
          utm_medium: strOrNull(ft.utm_medium),
          utm_campaign: strOrNull(ft.utm_campaign),
          landing_path: strOrNull(ft.landing_path),
          device_type: strOrNull(ft.device_type),
          country: strOrNull(ft.country),
          ai_assistant: strOrNull(ft.ai_assistant),
          stitched: ft.stitched === null || ft.stitched === undefined ? null : Boolean(ft.stitched),
        }
      : null,
    stats: {
      first_seen_at: strOrNull(s.first_seen_at),
      last_seen_at: strOrNull(s.last_seen_at),
      sessions: num(s.sessions),
      sessions_30d: num(s.sessions_30d),
      page_views: num(s.page_views),
      pre_signup_page_views: num(s.pre_signup_page_views),
      opportunity_views: num(s.opportunity_views),
      outbound_apply_clicks: num(s.outbound_apply_clicks),
      saves: num(s.saves),
      hours_logged: num(s.hours_logged),
      applications: num(s.applications),
    },
    timeline: arr(raw.timeline).map((t) => ({
      occurred_at: strOrNull(t.occurred_at),
      kind: (String(t.kind ?? "event") as TimelineItem["kind"]),
      event_type: String(t.event_type ?? ""),
      path: strOrNull(t.path),
      detail: (t.detail && typeof t.detail === "object" ? t.detail : {}) as Record<string, unknown>,
      pre_signup: Boolean(t.pre_signup),
    })),
    saves: arr(raw.saves).map((x) => ({
      opportunity_id: String(x.opportunity_id ?? ""),
      name: strOrNull(x.name),
      location: strOrNull(x.location),
      slug: strOrNull(x.slug),
      status: strOrNull(x.status),
      applied: x.applied === null || x.applied === undefined ? null : Boolean(x.applied),
      created_at: String(x.created_at ?? ""),
    })),
    experience: arr(raw.experience).map((x) => ({
      id: String(x.id ?? ""),
      hours: num(x.hours),
      entry_date: strOrNull(x.entry_date),
      activity_type: strOrNull(x.activity_type),
      organization: strOrNull(x.organization),
      created_at: String(x.created_at ?? ""),
    })),
    applications: arr(raw.applications).map((x) => ({
      id: String(x.id ?? ""),
      position_id: strOrNull(x.position_id),
      status: strOrNull(x.status),
      submitted_at: strOrNull(x.submitted_at),
      reviewed_at: strOrNull(x.reviewed_at),
    })),
  };
}

// ---------------------------------------------------------------------------
// get_retention_cohorts
// ---------------------------------------------------------------------------

export interface RetentionCell {
  cohort_week: string;
  cohort_size: number;
  week_offset: number;
  active_users: number;
  retention: number | null;
}

export async function fetchRetentionCohorts(weeks: number): Promise<RetentionCell[]> {
  const rows = await callRpc<Record<string, unknown>[] | null>("get_retention_cohorts", { p_weeks: weeks });
  return (rows ?? []).map((r) => ({
    cohort_week: String(r.cohort_week),
    cohort_size: num(r.cohort_size),
    week_offset: num(r.week_offset),
    active_users: num(r.active_users),
    retention: numOrNull(r.retention),
  }));
}

// ---------------------------------------------------------------------------
// get_data_health
// ---------------------------------------------------------------------------

export interface DayRange {
  start: string;
  end: string;
  days?: number;
  note?: string;
}

export interface DataHealth {
  generated_at: string | null;
  first_event_at: string | null;
  last_event_at: string | null;
  last_clean_event_at: string | null;
  last_v2_event_at: string | null;
  totals: {
    events: number;
    clean: number;
    bot: number;
    internal: number;
    dup: number;
    v2_events: number;
    unsessionized: number;
  };
  last_7d: {
    total: number;
    clean: number;
    bot: number;
    internal: number;
    dup: number;
    pct_filtered: number | null;
    pct_bot: number | null;
    pct_internal: number | null;
    pct_dup: number | null;
  };
  event_types_7d: Record<string, number>;
  zero_days_90d: number;
  zero_day_ranges: DayRange[];
  known_gaps: DayRange[];
  students: number;
  internal_accounts: number;
}

const toRanges = (v: unknown): DayRange[] =>
  arr(v).map((r) => ({
    start: String(r.start ?? ""),
    end: String(r.end ?? r.start ?? ""),
    days: r.days === undefined ? undefined : num(r.days),
    note: r.note === undefined ? undefined : String(r.note),
  }));

export async function fetchDataHealth(): Promise<DataHealth> {
  const raw = await callRpc<Record<string, unknown>>("get_data_health");
  const t = (raw?.totals ?? {}) as Record<string, unknown>;
  const w = (raw?.last_7d ?? {}) as Record<string, unknown>;
  const et = (raw?.event_types_7d ?? {}) as Record<string, unknown>;
  return {
    generated_at: strOrNull(raw?.generated_at),
    first_event_at: strOrNull(raw?.first_event_at),
    last_event_at: strOrNull(raw?.last_event_at),
    last_clean_event_at: strOrNull(raw?.last_clean_event_at),
    last_v2_event_at: strOrNull(raw?.last_v2_event_at),
    totals: {
      events: num(t.events),
      clean: num(t.clean),
      bot: num(t.bot),
      internal: num(t.internal),
      dup: num(t.dup),
      v2_events: num(t.v2_events),
      unsessionized: num(t.unsessionized),
    },
    last_7d: {
      total: num(w.total),
      clean: num(w.clean),
      bot: num(w.bot),
      internal: num(w.internal),
      dup: num(w.dup),
      pct_filtered: numOrNull(w.pct_filtered),
      pct_bot: numOrNull(w.pct_bot),
      pct_internal: numOrNull(w.pct_internal),
      pct_dup: numOrNull(w.pct_dup),
    },
    event_types_7d: Object.fromEntries(Object.entries(et).map(([k, v]) => [k, num(v)])),
    zero_days_90d: num(raw?.zero_days_90d),
    zero_day_ranges: toRanges(raw?.zero_day_ranges),
    known_gaps: toRanges(raw?.known_gaps),
    students: num(raw?.students),
    internal_accounts: num(raw?.internal_accounts),
  };
}

// ---------------------------------------------------------------------------
// get_growth_overview / get_product_usage / get_listing_health
// (migration 20261210000100_admin_accuracy.sql)
// ---------------------------------------------------------------------------

export interface SignupDay {
  day: string;
  google: number;
  email: number;
}

export interface GrowthOverview {
  signups: { total: number; google: number; email: number; daily: SignupDay[] };
  funnel: {
    signed_up: number;
    onboarded: number;
    saved: number;
    hours: number;
    journal: number;
    returned_eligible: number;
    returned: number;
  };
  wau: { current: number; previous: number };
  heard_about: { answered: number; students_since_launch: number; top: { answer: string; count: number }[] };
  profile_fill: { total: number; fields: { key: string; filled: number }[] };
  premium: {
    viewed_users: number;
    viewed_events: number;
    page_visitors: number;
    checkout_users: number;
    premium_accounts: number;
    paid_accounts: number;
    active_subscriptions: number;
  };
}

export async function fetchGrowthOverview(since: Date, until: Date): Promise<GrowthOverview> {
  const raw = await callRpc<Record<string, unknown>>("get_growth_overview", { p_since: iso(since), p_until: iso(until) });
  const s = (raw?.signups ?? {}) as Record<string, unknown>;
  const f = (raw?.funnel ?? {}) as Record<string, unknown>;
  const w = (raw?.wau ?? {}) as Record<string, unknown>;
  const h = (raw?.heard_about ?? {}) as Record<string, unknown>;
  const pf = (raw?.profile_fill ?? {}) as Record<string, unknown>;
  const p = (raw?.premium ?? {}) as Record<string, unknown>;
  return {
    signups: {
      total: num(s.total),
      google: num(s.google),
      email: num(s.email),
      daily: arr(s.daily).map((d) => ({ day: String(d.day ?? ""), google: num(d.google), email: num(d.email) })),
    },
    funnel: {
      signed_up: num(f.signed_up),
      onboarded: num(f.onboarded),
      saved: num(f.saved),
      hours: num(f.hours),
      journal: num(f.journal),
      returned_eligible: num(f.returned_eligible),
      returned: num(f.returned),
    },
    wau: { current: num(w.current), previous: num(w.previous) },
    heard_about: {
      answered: num(h.answered),
      students_since_launch: num(h.students_since_launch),
      top: arr(h.top).map((t) => ({ answer: String(t.answer ?? ""), count: num(t.count) })),
    },
    profile_fill: {
      total: num(pf.total),
      fields: arr(pf.fields).map((x) => ({ key: String(x.key ?? ""), filled: num(x.filled) })),
    },
    premium: {
      viewed_users: num(p.viewed_users),
      viewed_events: num(p.viewed_events),
      page_visitors: num(p.page_visitors),
      checkout_users: num(p.checkout_users),
      premium_accounts: num(p.premium_accounts),
      paid_accounts: num(p.paid_accounts),
      active_subscriptions: num(p.active_subscriptions),
    },
  };
}

export interface FeatureCount {
  rows: number;
  users: number;
}

export interface RankedListing {
  opp_id: string;
  name: string | null;
  slug: string | null;
  city: string | null;
  state: string | null;
  /** saves (top_saved) or clicks (top_outbound) */
  count: number;
  /** distinct students (top_saved) or visitors (top_outbound) */
  people: number;
}

export interface ProductUsage {
  features: Record<string, FeatureCount>;
  actions: { tool: string; action: string; count: number; users: number }[];
  top_saved: RankedListing[];
  top_outbound: RankedListing[];
}

export async function fetchProductUsage(since: Date, until: Date): Promise<ProductUsage> {
  const raw = await callRpc<Record<string, unknown>>("get_product_usage", { p_since: iso(since), p_until: iso(until) });
  const feats = (raw?.features ?? {}) as Record<string, Record<string, unknown>>;
  const listing = (o: Record<string, unknown>, countKey: string, peopleKey: string): RankedListing => ({
    opp_id: String(o.opp_id ?? ""),
    name: strOrNull(o.name),
    slug: strOrNull(o.slug),
    city: strOrNull(o.city),
    state: strOrNull(o.state),
    count: num(o[countKey]),
    people: num(o[peopleKey]),
  });
  return {
    features: Object.fromEntries(Object.entries(feats).map(([k, v]) => [k, { rows: num(v?.rows), users: num(v?.users) }])),
    actions: arr(raw?.actions).map((a) => ({
      tool: String(a.tool ?? ""),
      action: String(a.action ?? ""),
      count: num(a.count),
      users: num(a.users),
    })),
    top_saved: arr(raw?.top_saved).map((o) => listing(o, "saves", "users")),
    top_outbound: arr(raw?.top_outbound).map((o) => listing(o, "clicks", "visitors")),
  };
}

// get_growth_breakdown (migration 20261214000300_analytics_gaps.sql)
export interface GrowthSegment {
  dim: "all" | "method" | "entry";
  key: string;
  signed_up: number;
  onboarded: number;
  saved: number;
  hours: number;
  journal: number;
  returned_eligible: number;
  returned: number;
  week2_eligible: number;
  week2_returned: number;
}

export interface GrowthBreakdown {
  segments: GrowthSegment[];
}

export async function fetchGrowthBreakdown(since: Date, until: Date): Promise<GrowthBreakdown> {
  const raw = await callRpc<Record<string, unknown>>("get_growth_breakdown", { p_since: iso(since), p_until: iso(until) });
  return {
    segments: arr(raw?.segments).map((s) => ({
      dim: (s.dim === "method" || s.dim === "entry" ? s.dim : "all") as GrowthSegment["dim"],
      key: String(s.key ?? ""),
      signed_up: num(s.signed_up),
      onboarded: num(s.onboarded),
      saved: num(s.saved),
      hours: num(s.hours),
      journal: num(s.journal),
      returned_eligible: num(s.returned_eligible),
      returned: num(s.returned),
      week2_eligible: num(s.week2_eligible),
      week2_returned: num(s.week2_returned),
    })),
  };
}

export interface ListingHealth {
  generated_at: string | null;
  total: number;
  by_status: { status: string; count: number }[];
  verified_age: { never: number; lt_7d: number; d7_30: number; d30_90: number; gt_90d: number };
  newest_verified_at: string | null;
  imported_last_7d: number;
  last_import_job: { job_type: string | null; status: string | null; completed_at: string | null; started_at: string | null } | null;
}

export async function fetchListingHealth(): Promise<ListingHealth> {
  const raw = await callRpc<Record<string, unknown>>("get_listing_health");
  const a = (raw?.verified_age ?? {}) as Record<string, unknown>;
  const j = raw?.last_import_job as Record<string, unknown> | null | undefined;
  return {
    generated_at: strOrNull(raw?.generated_at),
    total: num(raw?.total),
    by_status: arr(raw?.by_status).map((r) => ({ status: String(r.status ?? "unknown"), count: num(r.count) })),
    verified_age: { never: num(a.never), lt_7d: num(a.lt_7d), d7_30: num(a.d7_30), d30_90: num(a.d30_90), gt_90d: num(a.gt_90d) },
    newest_verified_at: strOrNull(raw?.newest_verified_at),
    imported_last_7d: num(raw?.imported_last_7d),
    last_import_job: j
      ? {
          job_type: strOrNull(j.job_type),
          status: strOrNull(j.status),
          completed_at: strOrNull(j.completed_at),
          started_at: strOrNull(j.started_at),
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// get_account_breakdown / get_dashboard_extras / mcp_usage_summary
// (migration 20261222000100_admin_dashboard_accuracy.sql)
// ---------------------------------------------------------------------------

export interface AccountBreakdown {
  accounts: number;
  students: number;
  excluded: number;
  admins_moderators: number;
  hospital_clinic_staff: number;
  excluded_list: number;
  test_or_internal_email: number;
  students_email_confirmed: number;
  students_never_signed_in: number;
  students_onboarded: number;
}

export async function fetchAccountBreakdown(): Promise<AccountBreakdown> {
  const r = await callRpc<Record<string, unknown>>("get_account_breakdown");
  return {
    accounts: num(r?.accounts),
    students: num(r?.students),
    excluded: num(r?.excluded),
    admins_moderators: num(r?.admins_moderators),
    hospital_clinic_staff: num(r?.hospital_clinic_staff),
    excluded_list: num(r?.excluded_list),
    test_or_internal_email: num(r?.test_or_internal_email),
    students_email_confirmed: num(r?.students_email_confirmed),
    students_never_signed_in: num(r?.students_never_signed_in),
    students_onboarded: num(r?.students_onboarded),
  };
}

export interface DashboardExtras {
  signup_sources: { total: number; by_channel: { channel: string; count: number }[]; by_referrer: { host: string; count: number }[] };
  heard_about: {
    answered: number;
    students: number;
    by_category: { category: string; count: number; details: { detail: string; count: number }[] }[];
  };
  activation: { students: number; saved_a_place: number; logged_hours: number; saved_or_logged: number };
  directory: {
    shown: number;
    hidden: number;
    with_apply_link: number;
    with_volunteer_email: number;
    status: Record<string, number>;
  };
}

export async function fetchDashboardExtras(since: Date, until: Date): Promise<DashboardExtras> {
  const r = await callRpc<Record<string, unknown>>("get_dashboard_extras", { p_since: iso(since), p_until: iso(until) });
  const ss = (r?.signup_sources ?? {}) as Record<string, unknown>;
  const h = (r?.heard_about ?? {}) as Record<string, unknown>;
  const a = (r?.activation ?? {}) as Record<string, unknown>;
  const d = (r?.directory ?? {}) as Record<string, unknown>;
  const st = (d.status ?? {}) as Record<string, unknown>;
  return {
    signup_sources: {
      total: num(ss.total),
      by_channel: arr(ss.by_channel).map((x) => ({ channel: String(x.channel ?? "unknown"), count: num(x.count) })),
      by_referrer: arr(ss.by_referrer).map((x) => ({ host: String(x.host ?? ""), count: num(x.count) })),
    },
    heard_about: {
      answered: num(h.answered),
      students: num(h.students),
      by_category: arr(h.by_category).map((x) => ({
        category: String(x.category ?? "other"),
        count: num(x.count),
        details: arr(x.details).map((y) => ({ detail: String(y.detail ?? ""), count: num(y.count) })),
      })),
    },
    activation: {
      students: num(a.students),
      saved_a_place: num(a.saved_a_place),
      logged_hours: num(a.logged_hours),
      saved_or_logged: num(a.saved_or_logged),
    },
    directory: {
      shown: num(d.shown),
      hidden: num(d.hidden),
      with_apply_link: num(d.with_apply_link),
      with_volunteer_email: num(d.with_volunteer_email),
      status: Object.fromEntries(Object.entries(st).map(([k, v]) => [k, num(v)])),
    },
  };
}

export interface McpUsage {
  days: number;
  total_calls: number;
  by_tool: { tool: string; calls: number; avg_results: number | null; empty: number }[];
  by_client: { client: string; calls: number }[];
  by_day: { day: string; calls: number }[];
  top_queries: { query_prefix: string; calls: number }[];
}

function sumCalls(rows: Record<string, unknown>[], key: string): { k: string; calls: number }[] {
  const m = new Map<string, number>();
  for (const x of rows) {
    const k = String(x[key] ?? "unknown");
    m.set(k, (m.get(k) ?? 0) + num(x.calls));
  }
  return [...m.entries()].map(([k, calls]) => ({ k, calls })).sort((p, q) => q.calls - p.calls);
}

/** Super admin only. A "forbidden" error means the viewer is an admin but not a super admin: hide the card. */
export async function fetchMcpUsage(days: number): Promise<McpUsage> {
  const r = await callRpc<Record<string, unknown>>("mcp_usage_summary", { p_days: days });
  return {
    days: num(r?.days),
    total_calls: num(r?.total_calls),
    by_tool: arr(r?.by_tool).map((x) => ({
      tool: String(x.tool ?? ""),
      calls: num(x.calls),
      avg_results: numOrNull(x.avg_results),
      empty: num(x.empty),
    })),
    by_client: sumCalls(arr(r?.by_day_client), "client").map((x) => ({ client: x.k, calls: x.calls })),
    by_day: sumCalls(arr(r?.by_day_tool), "day")
      .map((x) => ({ day: x.k, calls: x.calls }))
      .sort((p, q) => (p.day < q.day ? 1 : -1)),
    top_queries: arr(r?.top_queries).map((x) => ({ query_prefix: String(x.query_prefix ?? ""), calls: num(x.calls) })),
  };
}
