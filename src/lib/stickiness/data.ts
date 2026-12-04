/**
 * Every read and write the listing "stickiness" features make against tables and functions added by migration
 * 20261214000100 lives here. Until that migration is applied the calls fail with 42P01 / PGRST202 / PGRST205; the UI then hides
 * the feature (`isMissingBackend`) instead of showing an error.
 */
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { trackFeature, type FeatureName } from "@/lib/tracking";
import { parseDirApplication } from "@/components/tracker/DirectoryStatus";
import { isValidAnswer, parseStudentReports, reportInsertRow, type CheckResponse, type ListingApp, type ServerCheckState, type SurveyQuestion, SURVEY_QUESTIONS } from "./logic";

// ------------------------------------------------------------------ plumbing

interface DbError {
  code?: string;
  message: string;
}
type Res<T> = PromiseLike<{ data: T | null; error: DbError | null }>;
interface Loose {
  rpc(fn: string, args?: Record<string, unknown>): Res<unknown>;
  from(table: string): {
    select(cols: string): { eq(col: string, v: string): { eq(col: string, v: string): { eq(col: string, v: string): Res<unknown> } } } & Res<unknown>;
    insert(row: Record<string, unknown>): Res<unknown>;
    update(row: Record<string, unknown>): { eq(col: string, v: string): { eq(col: string, v: string): { eq(col: string, v: string): Res<unknown> } } };
  };
}
// The new tables and functions are not in the generated types until the migration is applied and types are regenerated.
const db = supabase as unknown as Loose;

/** The backend piece is not deployed yet (table or function missing): hide the feature quietly. */
export function isMissingBackend(error: DbError | null | undefined): boolean {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST202" || error.code === "PGRST205" || error.code === "42883";
}

/** `FeatureName` has no "listing" entry and src/lib/tracking.ts is not ours to edit, so cast here, once. */
export function trackListing(action: string, props: Record<string, string | number | boolean | null> = {}): void {
  trackFeature("listing" as FeatureName, action, props);
}

// ------------------------------------------------------------------ status for a listing (works signed out)

/** What the listing shows when the status request fails (never "Not confirmed yet": that would be a guess). */
export const STATUS_LOAD_ERROR = "Couldn't load the status.";

/**
 * The listing's directory status through the anon-callable mcp_get_opportunity (tracker_directory_status needs a session).
 * Null = no status on file. A failed request throws, so react-query retries it and does not cache the failure as "unknown".
 */
export async function fetchListingStatus(slug: string): Promise<ListingApp | null> {
  if (!/^[a-z0-9-]{3,120}$/.test(slug)) return null;
  const { data, error } = await db.rpc("mcp_get_opportunity", { p_slug: slug });
  if (error) throw new Error(error.message);
  if (!data) return null;
  return parseDirApplication(data);
}

export function useListingStatus(slug: string | null | undefined) {
  return useQuery({
    queryKey: ["listing-status", slug],
    enabled: !!slug,
    staleTime: 12 * 60 * 1000,
    refetchOnWindowFocus: true,
    retry: 1,
    queryFn: () => fetchListingStatus(slug as string),
  });
}

/** The anonymous count of student yes/no answers for this place (last 120 days). Null when there are none or the backend piece is missing. */
export function useStudentReports(opportunityId: string | undefined) {
  return useQuery({
    queryKey: ["listing-student-reports", opportunityId],
    enabled: !!opportunityId,
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db.rpc("listing_student_reports", { p_opportunity_id: opportunityId as string });
      if (error) {
        if (isMissingBackend(error)) return null;
        throw new Error(error.message);
      }
      return parseStudentReports(data);
    },
  });
}

/** How many questions this place has. Fetched (head count only) just for places with no reviews, to decide whether to collapse the block. */
export function useQuestionCount(opportunityId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["listing-question-count", opportunityId],
    enabled: enabled && !!opportunityId,
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("questions_with_votes")
        .select("id", { count: "exact", head: true })
        .eq("opportunity_id", opportunityId as string);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

// ------------------------------------------------------------------ "Ask us to check"

/** Calls the check-listing function: a listing id and nothing else. Never throws; null means it could not be reached. */
export async function runLiveCheck(opportunityId: string): Promise<CheckResponse | null> {
  try {
    const { data, error } = await supabase.functions.invoke("check-listing", { body: { opportunity_id: opportunityId } });
    if (error || !data || typeof data !== "object") return null;
    return data as CheckResponse;
  } catch {
    return null;
  }
}

/**
 * What the server remembers for this student and place: the last read in the past 24 h and this student's open request.
 * Null when signed out, or when public.my_listing_check_state is not applied yet (the page then uses what this device remembers).
 */
export async function fetchMyCheckState(opportunityId: string): Promise<ServerCheckState | null> {
  const { data, error } = await db.rpc("my_listing_check_state", { p_opportunity_id: opportunityId });
  if (error || !data || typeof data !== "object") return null;
  const d = data as { checked_at?: unknown; requested_at?: unknown; has_site?: unknown };
  const s = (v: unknown) => (typeof v === "string" && v ? v : null);
  return { checked_at: s(d.checked_at), requested_at: s(d.requested_at), has_site: typeof d.has_site === "boolean" ? d.has_site : null };
}

export const myCheckStateKey = (opportunityId: string, userId: string | null) => ["my-check-state", opportunityId, userId] as const;

export function useMyCheckState(opportunityId: string | undefined, enabled: boolean) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  return useQuery({
    queryKey: myCheckStateKey(opportunityId ?? "", userId),
    enabled: enabled && !!opportunityId && !!userId,
    staleTime: 60 * 1000,
    retry: false,
    queryFn: () => fetchMyCheckState(opportunityId as string),
  });
}

/** Files the "please check this one" request. `noSite` = the place has no website and no stored page, so nothing was filed. */
export async function requestStatusCheckResult(opportunityId: string): Promise<{ queued: boolean; noSite: boolean }> {
  const { data, error } = await db.rpc("request_status_check", { p_opportunity_id: opportunityId });
  const d = (!error && data ? data : {}) as { ok?: boolean; no_site?: boolean };
  return { queued: d.ok === true, noSite: d.no_site === true };
}

/** Resolves true when filed (or already filed). */
export async function requestStatusCheck(opportunityId: string): Promise<boolean> {
  return (await requestStatusCheckResult(opportunityId)).queued;
}

// ------------------------------------------------------------------ survey (private to the student and the admin team)

export type MyReports = Partial<Record<string, Partial<Record<SurveyQuestion, string>>>>;

const reportsKey = (userId: string | null) => ["listing-reports", "mine", userId];

/** This student's own answers, by place. `available` is false when the table is not there yet. */
export function useMyReports() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const q = useQuery({
    queryKey: reportsKey(userId),
    enabled: !!userId,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<{ reports: MyReports; available: boolean }> => {
      const { data, error } = await db.from("listing_reports").select("opportunity_id, question, answer");
      if (error) {
        if (isMissingBackend(error)) return { reports: {}, available: false };
        throw error;
      }
      const reports: MyReports = {};
      for (const r of (data ?? []) as Array<{ opportunity_id: string; question: string; answer: string }>) {
        if (!SURVEY_QUESTIONS.includes(r.question as SurveyQuestion)) continue;
        (reports[r.opportunity_id] ??= {})[r.question as SurveyQuestion] = r.answer;
      }
      return { reports, available: true };
    },
  });
  return { reports: q.data?.reports ?? {}, available: q.data?.available ?? false, isLoading: q.isLoading };
}

/**
 * This student's answers for ONE place, read fresh from the server (never the cache), or null when they cannot be read
 * (signed out, table not applied yet, network). Used to decide, at the moment a survey would appear, whether there is anything to ask.
 */
export async function fetchAnsweredFor(opportunityId: string): Promise<Partial<Record<SurveyQuestion, string>> | null> {
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session?.user) return null;
  const { data, error } = await db.from("listing_reports").select("opportunity_id, question, answer");
  if (error) return null;
  const out: Partial<Record<SurveyQuestion, string>> = {};
  for (const r of (data ?? []) as Array<{ opportunity_id: string; question: string; answer: string }>) {
    if (r.opportunity_id === opportunityId && SURVEY_QUESTIONS.includes(r.question as SurveyQuestion)) out[r.question as SurveyQuestion] = r.answer;
  }
  return out;
}

/** Saves (or changes) one answer. Insert, then update on a conflict: the table lets a student change only `answer` and `note`. */
export function useSaveReport() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  return useCallback(
    async (opportunityId: string, question: SurveyQuestion, answer: string): Promise<boolean> => {
      if (!userId || !isValidAnswer(question, answer)) return false;
      const ins = await db.from("listing_reports").insert(reportInsertRow(opportunityId, question, answer));
      let ok = !ins.error;
      if (ins.error?.code === "23505") {
        const upd = await db
          .from("listing_reports")
          .update({ answer })
          .eq("user_id", userId)
          .eq("opportunity_id", opportunityId)
          .eq("question", question);
        ok = !upd.error;
      }
      if (ok) {
        qc.setQueryData<{ reports: MyReports; available: boolean }>(reportsKey(userId), (d) => {
          const reports = { ...(d?.reports ?? {}) };
          reports[opportunityId] = { ...(reports[opportunityId] ?? {}), [question]: answer };
          return { reports, available: true };
        });
        trackListing("status_reported", { question, answer });
      }
      return ok;
    },
    [qc, userId],
  );
}

// ------------------------------------------------------------------ admin

export interface CheckRequestRow {
  opportunity_id: string;
  name: string;
  slug: string | null;
  requests: number;
  last_requested_at: string;
  stored_pages: number;
}
export interface ChecksUsage {
  enabled: boolean;
  hour_used: number;
  hour_cap: number;
  day_used: number;
  day_cap: number;
  by_outcome: Record<string, number>;
}
export interface AdminReportRow {
  id: string;
  user_id: string;
  student: string | null;
  opportunity_id: string;
  name: string;
  slug: string | null;
  question: SurveyQuestion;
  answer: string;
  note: string | null;
  created_at: string;
  updated_at: string;
  stored_status: string | null;
  stored_checked_on: string | null;
  stored_scope: string | null;
}
export interface StudentSurveyRow {
  id: string;
  opportunity_id: string;
  name: string;
  slug: string | null;
  question: SurveyQuestion;
  answer: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

async function adminRpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const fetchCheckRequests = () => adminRpc<CheckRequestRow[]>("admin_check_requests", { p_limit: 25 });
export const fetchChecksUsage = () => adminRpc<ChecksUsage>("admin_listing_checks_usage");
export const setLiveChecks = (enabled: boolean) => adminRpc<boolean>("admin_set_live_checks", { p_enabled: enabled });
export const fetchAdminReports = () => adminRpc<AdminReportRow[]>("admin_listing_reports", { p_limit: 2000 });
export const fetchStudentSurvey = (userId: string) => adminRpc<StudentSurveyRow[]>("admin_student_survey", { p_user_id: userId });
