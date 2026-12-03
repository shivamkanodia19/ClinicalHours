/**
 * Admin student page: typed client for admin_student_profile / _timeline / _usage / _list / admin_log_student_access
 * (migration 20261217000100_admin_student_360.sql). Before that migration is applied every call raises
 * AnalyticsRpcError.kind === "missing" and the page falls back to the older workspace RPC (see fetchProfileWithFallback).
 */
import { supabase } from "@/integrations/supabase/client";
import { AnalyticsRpcError, fetchStudentDetail, fetchStudentList, isBackendMissing } from "./api";
import type { StudentListRow, StudentSegment, StudentSort } from "./api";
import { fetchStudentWorkspace, type StudentWorkspace } from "./workspace";
import { adminListFeedback } from "@/lib/feedbackApi";
import type { Json, SessionInfo, TimelineItem360, TimelinePage } from "./student360Logic";

type UntypedRpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string; details?: string | null; hint?: string | null } | null }>;

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const client = supabase as unknown as { rpc: UntypedRpc };
  const { data, error } = await client.rpc(fn, args);
  if (error) {
    const msg = `${error.message} ${error.details ?? ""} ${error.hint ?? ""}`.toLowerCase();
    const missing =
      error.code === "PGRST202" || error.code === "42883" || msg.includes("could not find the function") || msg.includes("schema cache") ||
      (msg.includes("function") && msg.includes("does not exist"));
    const forbidden = error.code === "42501" || msg.includes("admin access");
    throw new AnalyticsRpcError(error.message, missing ? "missing" : forbidden ? "forbidden" : "other", error.code);
  }
  return data as T;
}

// ---------------------------------------------------------------------------
// Profile payload
// ---------------------------------------------------------------------------

export interface Header360 {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
  providers: string[];
  email_confirmed_at: string | null;
  created_at: string | null;
  last_sign_in_at: string | null;
  last_active_at: string | null;
  first_seen_at: string | null;
  days_active: number;
  sessions: number;
  is_internal: boolean;
  is_premium: boolean;
}

export interface Resume360 {
  path: string;
  size_bytes?: number | null;
  mime?: string | null;
  uploaded_at?: string | null;
  missing: boolean;
}

export interface Profile360 {
  generated_at?: string;
  header: Header360;
  profile: Json;
  resume: Resume360 | null;
  counts: Record<string, number>;
  saved: Json[];
  own_places: Json[];
  hours: Json[];
  hours_by_place: Json[];
  hours_by_care: Json[];
  shifts: Json[];
  journal: Json[];
  email_prefs: Json | null;
  email_log: Json[];
  subscriptions: Json[];
  alerts: Json[];
  feedback: Json[];
  survey: Json[];
  check_requests: Json[];
  reviews: Json[];
  questions: Json[];
  answers: Json[];
  applications: Json[];
}

export interface ProfileResult {
  data: Profile360;
  /** True when the migration is not applied and this came from the older RPCs. */
  degraded: boolean;
}

const arr = (v: unknown): Json[] => (Array.isArray(v) ? (v as Json[]) : []);

export function normalizeProfile(raw: Json): Profile360 {
  const h = (raw.header ?? {}) as Json;
  return {
    generated_at: raw.generated_at as string | undefined,
    header: {
      id: String(h.id ?? ""),
      full_name: (h.full_name as string) ?? null,
      email: (h.email as string) ?? null,
      avatar_url: (h.avatar_url as string) ?? null,
      providers: Array.isArray(h.providers) ? (h.providers as string[]) : [],
      email_confirmed_at: (h.email_confirmed_at as string) ?? null,
      created_at: (h.created_at as string) ?? null,
      last_sign_in_at: (h.last_sign_in_at as string) ?? null,
      last_active_at: (h.last_active_at as string) ?? null,
      first_seen_at: (h.first_seen_at as string) ?? null,
      days_active: Number(h.days_active ?? 0),
      sessions: Number(h.sessions ?? 0),
      is_internal: Boolean(h.is_internal),
      is_premium: Boolean(h.is_premium),
    },
    profile: (raw.profile ?? {}) as Json,
    resume: (raw.resume as Resume360) ?? null,
    counts: Object.fromEntries(Object.entries((raw.counts ?? {}) as Json).map(([k, v]) => [k, Number(v ?? 0)])),
    saved: arr(raw.saved),
    own_places: arr(raw.own_places),
    hours: arr(raw.hours),
    hours_by_place: arr(raw.hours_by_place),
    hours_by_care: arr(raw.hours_by_care),
    shifts: arr(raw.shifts),
    journal: arr(raw.journal),
    email_prefs: (raw.email_prefs as Json) ?? null,
    email_log: arr(raw.email_log),
    subscriptions: arr(raw.subscriptions),
    alerts: arr(raw.alerts),
    feedback: arr(raw.feedback),
    survey: arr(raw.survey),
    check_requests: arr(raw.check_requests),
    reviews: arr(raw.reviews),
    questions: arr(raw.questions),
    answers: arr(raw.answers),
    applications: arr(raw.applications),
  };
}

const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/**
 * Fallback shape from the older workspace RPC. The journal body is turned into a word count right here and the text is dropped,
 * so it can never reach the screen or an export (the older RPC does return it).
 */
export function fromWorkspace(ws: StudentWorkspace, feedback: Json[]): Profile360 | null {
  const p = ws.profile;
  if (!p) return null;
  const hoursTotal = ws.experience_entries.reduce((n, e) => n + Number(e.hours ?? 0), 0);
  return normalizeProfile({
    header: {
      id: p.id, full_name: p.full_name, email: p.email, avatar_url: p.avatar_url,
      providers: p.auth_provider ? [p.auth_provider] : [], created_at: p.created_at, last_sign_in_at: p.last_sign_in_at,
      is_premium: p.is_premium,
    },
    profile: p as unknown as Json,
    counts: { saved: ws.saved.length, own_places: ws.tracker_items.length, hours_entries: ws.experience_entries.length, hours_total: hoursTotal, journal: ws.journal_entries.length, feedback: feedback.length },
    saved: ws.saved.map((s) => ({ id: s.id, name: s.opportunity?.name, slug: s.opportunity?.slug, location: s.opportunity?.location, status: s.status, applied: s.applied, applied_on: s.applied_on, deadline: s.deadline, notes: s.notes, created_at: s.created_at })),
    own_places: ws.tracker_items as unknown as Json[],
    hours: ws.experience_entries.map((e) => ({ id: e.id, entry_date: e.entry_date, place: e.opportunity_name ?? e.custom_organization_name, hours: e.hours, activity_type: e.activity_type, note: e.moment, supervisor_name: e.supervisor_name })),
    journal: ws.journal_entries.map((j) => ({ id: j.id, entry_date: j.entry_date, place: j.opportunity_name ?? j.experience_label, words: wordCount(j.body ?? ""), most_meaningful: j.is_most_meaningful, hours: j.hours, source: j.source, created_at: j.created_at })),
    feedback,
  });
}

export async function fetchProfileWithFallback(userId: string): Promise<ProfileResult | null> {
  try {
    const raw = await call<Json | null>("admin_student_profile", { p_user_id: userId, p_limit: 200 });
    return raw ? { data: normalizeProfile(raw), degraded: false } : null;
  } catch (e) {
    if (!isBackendMissing(e)) throw e;
  }
  const [ws, fb] = await Promise.all([
    fetchStudentWorkspace(userId),
    adminListFeedback({ userId }).catch(() => []),
  ]);
  const data = fromWorkspace(ws, fb.map((f) => ({ id: f.id, created_at: f.created_at, page: f.page, kind: f.kind, body: f.body, read_at: f.read_at })));
  return data ? { data, degraded: true } : null;
}

/** Everything the export needs, with larger list limits than the page. */
export async function fetchFullProfile(userId: string): Promise<Json | null> {
  return call<Json | null>("admin_student_profile", { p_user_id: userId, p_limit: 5000 });
}

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

export interface TimelineCursor {
  before: string | null;
  beforeId: string | null;
}

export async function fetchTimelinePage(userId: string, cursor: TimelineCursor, types: string[] | null, limit = 50): Promise<TimelinePage> {
  try {
    const raw = await call<Json | null>("admin_student_timeline", {
      p_user_id: userId, p_before: cursor.before, p_before_id: cursor.beforeId, p_limit: limit, p_types: types && types.length ? types : null,
    });
    return {
      items: arr(raw?.items) as unknown as TimelineItem360[],
      sessions: ((raw?.sessions ?? {}) as Record<string, SessionInfo>),
      has_more: Boolean(raw?.has_more),
    };
  } catch (e) {
    if (!isBackendMissing(e)) throw e;
    // Older backend: the 300 newest items in one go, no paging, no session summaries.
    const d = await fetchStudentDetail(userId);
    const items = (d?.timeline ?? []).map((t, i): TimelineItem360 => ({
      id: `legacy-${i}`, at: t.occurred_at ?? "", source: t.kind === "event" ? "event" : "db", type: t.event_type,
      category: "other", path: t.path, detail: t.detail ?? {}, raw: t.detail, session: null, pre_signup: t.pre_signup,
    }));
    return { items, sessions: {}, has_more: false };
  }
}

export interface Usage360 {
  first_seen_at: string | null;
  last_seen_at: string | null;
  events: number;
  sessions: number;
  active_days: number;
  page_views: number;
  searches: number;
  zero_result_searches: number;
  listing_views: number;
  apply_clicks: number;
  weekly: { week: string; sessions: number }[];
  devices: { device_type: string; browser: string; os: string; sessions: number; last_at: string }[];
  top_pages: { path: string; views: number; last_at: string }[];
  top_searches: { query: string; searches: number; last_at: string; last_results: string | null }[];
  features: { feature: string; action: string; uses: number; last_at: string | null }[];
  funnel: Record<string, boolean>;
}

export async function fetchUsage(userId: string): Promise<Usage360 | null> {
  return call<Usage360 | null>("admin_student_usage", { p_user_id: userId });
}

export async function logStudentAccess(userId: string, action: "view" | "export_json" | "export_csv" | "open_resume"): Promise<void> {
  try {
    await call<unknown>("admin_log_student_access", { p_user_id: userId, p_action: action });
  } catch {
    /* audit logging must never block the page; before the migration there is no log to write to */
  }
}

/** Short-lived (5 minute) signed link to the student's resume. The bucket is private. */
export async function createResumeLink(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from("resumes").createSignedUrl(path, 300);
  if (error || !data?.signedUrl) throw new Error(error?.message ?? "Couldn't create a link to the resume.");
  return data.signedUrl;
}

// ---------------------------------------------------------------------------
// Students list
// ---------------------------------------------------------------------------

export interface StudentRow360 {
  user_id: string;
  full_name: string | null;
  email: string | null;
  university: string | null;
  graduation_year: number | null;
  city: string | null;
  state: string | null;
  path: string | null;
  joined_at: string;
  last_active_at: string | null;
  sessions: number;
  saves: number;
  hours_logged: number;
  heard_key: string;
  heard_detail: string | null;
  feedback_count: number;
  is_premium: boolean;
  is_internal: boolean;
  segment: string;
}

export interface StudentList360Params {
  search?: string;
  sort?: string;
  desc?: boolean;
  segment?: string;
  heard?: string;
  hasFeedback?: boolean | null;
  path?: string;
  includeInternal?: boolean;
  limit?: number;
  offset?: number;
}

export const LIST_MAX_PAGE = 200;

export async function fetchStudentList360(p: StudentList360Params): Promise<{ rows: StudentRow360[]; total: number }> {
  const rows = await call<Record<string, unknown>[] | null>("admin_student_list", {
    p_search: p.search?.trim() || null,
    p_sort: p.sort ?? "last_active",
    p_desc: p.desc ?? true,
    p_segment: p.segment && p.segment !== "all" ? p.segment : null,
    p_heard: p.heard && p.heard !== "all" ? p.heard : null,
    p_has_feedback: p.hasFeedback ?? null,
    p_path: p.path && p.path !== "all" ? p.path : null,
    p_include_internal: p.includeInternal ?? false,
    p_limit: Math.min(Math.max(p.limit ?? 50, 1), LIST_MAX_PAGE),
    p_offset: Math.max(p.offset ?? 0, 0),
  });
  const list = rows ?? [];
  return {
    total: list.length ? Number(list[0].total_count ?? 0) : 0,
    rows: list.map((r) => ({
      user_id: String(r.user_id),
      full_name: (r.full_name as string) ?? null,
      email: (r.email as string) ?? null,
      university: (r.university as string) ?? null,
      graduation_year: r.graduation_year == null ? null : Number(r.graduation_year),
      city: (r.city as string) ?? null,
      state: (r.state as string) ?? null,
      path: (r.path as string) ?? null,
      joined_at: String(r.joined_at),
      last_active_at: (r.last_active_at as string) ?? null,
      sessions: Number(r.sessions ?? 0),
      saves: Number(r.saves ?? 0),
      hours_logged: Number(r.hours_logged ?? 0),
      heard_key: String(r.heard_key ?? "none"),
      heard_detail: (r.heard_detail as string) ?? null,
      feedback_count: Number(r.feedback_count ?? 0),
      is_premium: Boolean(r.is_premium),
      is_internal: Boolean(r.is_internal),
      segment: String(r.segment ?? "never"),
    })),
  };
}

/** New list RPC, or the older get_student_list (fewer columns, no new filters) until the migration is applied. */
export async function fetchStudentListWithFallback(p: StudentList360Params): Promise<{ rows: StudentRow360[]; total: number; degraded: boolean }> {
  try {
    return { ...(await fetchStudentList360(p)), degraded: false };
  } catch (e) {
    if (!isBackendMissing(e)) throw e;
  }
  const sortMap: Record<string, StudentSort> = { last_active: "last_seen", joined: "joined", name: "name", sessions: "sessions", saves: "saves", hours: "hours" };
  const old = await fetchStudentList({
    search: p.search, segment: (p.segment as StudentSegment | "all") ?? "all", sort: sortMap[p.sort ?? "last_active"] ?? "last_seen",
    limit: p.limit, offset: p.offset,
  });
  return {
    total: old.total,
    degraded: true,
    rows: old.rows.map((r) => ({
      user_id: r.user_id, full_name: r.full_name, email: r.email, university: r.university, graduation_year: r.graduation_year,
      city: null, state: r.state, path: null, joined_at: r.joined_at, last_active_at: r.last_seen_at, sessions: r.sessions_30d,
      saves: r.saves, hours_logged: r.hours_logged, heard_key: "none", heard_detail: null, feedback_count: 0,
      is_premium: r.is_premium, is_internal: false, segment: r.segment,
    })),
  };
}

export async function fetchAllStudents360(p: Omit<StudentList360Params, "limit" | "offset">, hardCap = 20_000): Promise<StudentRow360[]> {
  const all: StudentRow360[] = [];
  let offset = 0;
  let total = Infinity;
  while (offset < total && all.length < hardCap) {
    const page = await fetchStudentList360({ ...p, limit: LIST_MAX_PAGE, offset });
    total = page.total;
    all.push(...page.rows);
    if (page.rows.length < LIST_MAX_PAGE) break;
    offset += LIST_MAX_PAGE;
  }
  return all;
}

export type { StudentListRow };
