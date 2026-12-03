import { sanitizeTextInput } from "@/lib/inputValidation";
import { safeCell } from "@/lib/tracker/csv";
import { centralStamp } from "@/lib/analytics/centralTime";

export const FEEDBACK_MAX = 1000;
export type FeedbackKind = "wish" | "milestone" | "search_miss";
export const FEEDBACK_KINDS: FeedbackKind[] = ["wish", "milestone", "search_miss"];
export const FEEDBACK_KIND_LABEL: Record<FeedbackKind, string> = {
  wish: "Wish",
  milestone: "After a few uses",
  search_miss: "Search miss",
};

export interface FeedbackCheck {
  ok: boolean;
  body: string;
  error: string;
}

/** Same rules as submit_feedback in SQL: trim, strip control characters, 1..1000 characters. */
export function validateFeedback(raw: string): FeedbackCheck {
  const body = sanitizeTextInput(raw).trim();
  if (!body) return { ok: false, body: "", error: "Write something first." };
  if (body.length > FEEDBACK_MAX) return { ok: false, body: "", error: `Keep it under ${FEEDBACK_MAX} characters.` };
  return { ok: true, body, error: "" };
}

/** Pathname only: no query string or hash, so nothing typed into the URL is stored. */
export function feedbackPage(pathname: string): string {
  return pathname.split(/[?#]/)[0].slice(0, 200);
}

/** The single contextual ask: after the 3rd logged session or the 3rd saved place, once. */
export const MILESTONE_COUNT = 3;
export function milestoneDue(a: { sessions: number; saved: number; alreadyAsked: boolean }): boolean {
  return !a.alreadyAsked && (a.sessions >= MILESTONE_COUNT || a.saved >= MILESTONE_COUNT);
}

/** Body stored for a zero-result search: what they searched and which filters were on. Plain text, capped. */
export function searchMissBody(query: string, filters: Record<string, string | number | boolean | null | undefined>): string {
  const q = sanitizeTextInput(query).replace(/\s+/g, " ").trim().slice(0, 200);
  const f = Object.entries(filters)
    .filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== false)
    .map(([k, v]) => `${k}=${String(v).slice(0, 40)}`)
    .join(", ");
  return [q ? `Searched: ${q}` : "Searched with filters only", f ? `Filters: ${f}` : ""].filter(Boolean).join(" | ").slice(0, 600);
}

export interface AdminFeedbackRow {
  id: string;
  created_at: string;
  user_id: string | null;
  student_name: string | null;
  student_email: string | null;
  is_internal: boolean;
  page: string | null;
  kind: FeedbackKind;
  body: string;
  read_at: string | null;
}

const quote = (c: string) => `"${c.replace(/"/g, '""')}"`;

/** CSV for the admin list. Cells that start with = + - @ are neutralized (formula injection). */
export function feedbackToCsv(rows: AdminFeedbackRow[]): string {
  const head = ["created_at_ct", "student", "email", "internal_test", "page", "kind", "read", "body"];
  const lines = rows.map((r) =>
    [centralStamp(r.created_at), r.user_id ? (r.student_name ?? "") : "Signed-out visitor", r.student_email ?? "", r.is_internal ? "yes" : "no", r.page ?? "", r.kind, r.read_at ? "yes" : "no", r.body]
      .map((c) => quote(safeCell(String(c))))
      .join(","),
  );
  return [head.map(quote).join(","), ...lines].join("\n");
}

export function downloadCsv(text: string, filename: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
