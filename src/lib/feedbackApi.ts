import { supabase } from "@/integrations/supabase/client";
import type { AdminFeedbackRow, FeedbackKind } from "@/lib/feedback";

// The feedback RPCs and table are not in the generated Supabase types yet.
type Rpc = (fn: string, args: object) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (fn, args) => (supabase.rpc as unknown as Rpc)(fn, args);

export type SubmitResult = "ok" | "rate_limited" | "error";

export async function submitFeedback(body: string, page: string, kind: Exclude<FeedbackKind, "search_miss">): Promise<SubmitResult> {
  const { error } = await rpc("submit_feedback", { p_body: body, p_page: page, p_kind: kind });
  if (!error) return "ok";
  return error.message.includes("rate_limited") ? "rate_limited" : "error";
}

/** Fire and forget. Works signed out; the server stores no identity for these. */
export async function submitSearchMiss(body: string, page: string): Promise<boolean> {
  const { error } = await rpc("submit_search_miss", { p_body: body, p_page: page });
  return !error;
}

/** True when this student already answered the one-time milestone ask (own rows are readable under RLS). */
export async function hasMilestoneFeedback(userId: string): Promise<boolean> {
  const { data, error } = await (
    supabase.from as unknown as (t: string) => {
      select: (c: string) => { eq: (c: string, v: string) => { eq: (c: string, v: string) => { limit: (n: number) => Promise<{ data: unknown[] | null; error: unknown }> } } };
    }
  )("student_feedback")
    .select("id")
    .eq("user_id", userId)
    .eq("kind", "milestone")
    .limit(1);
  // On error assume asked: never nag when we cannot tell.
  return !!error || (data?.length ?? 0) > 0;
}

export async function adminListFeedback(opts: { kind?: FeedbackKind | null; unreadOnly?: boolean; userId?: string | null } = {}): Promise<AdminFeedbackRow[]> {
  const { data, error } = await rpc("admin_list_feedback", {
    p_kind: opts.kind ?? null,
    p_unread_only: !!opts.unreadOnly,
    p_user_id: opts.userId ?? null,
    p_limit: 500,
  });
  if (error) throw new Error(error.message);
  return (data as AdminFeedbackRow[] | null) ?? [];
}

export async function adminMarkFeedbackRead(ids: string[], read: boolean): Promise<void> {
  const { error } = await rpc("admin_mark_feedback_read", { p_ids: ids, p_read: read });
  if (error) throw new Error(error.message);
}
