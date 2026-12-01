/**
 * Mass-email composer helpers (client side). The edge function re-implements
 * the same rendering rules server-side; this file drives the live preview and
 * the audience request payload.
 */
import { supabase } from "@/integrations/supabase/client";

export interface EmailAudience {
  base: "opted_in" | "all";
  graduation_years?: number[];
  application_cycles?: number[];
  has_school?: boolean;
  has_resume?: boolean;
  active_within_days?: number;
  signed_up_after?: string;
}

export interface EmailPreviewResult {
  count: number;
  sample: string[];
}

export interface EmailSendResult {
  sent: number;
  failed: number;
  total: number;
  errors?: string[];
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function firstNameOf(fullName: string | null | undefined): string {
  const first = (fullName ?? "").trim().split(/\s+/)[0];
  return first || "there";
}

/** Replace {{first_name}} (whitespace tolerant, case-insensitive). Plain text in, plain text out. */
export function mergeFirstName(text: string, firstName: string): string {
  return text.replace(/\{\{\s*first_name\s*\}\}/gi, firstName);
}

/** Body to HTML: merge, escape, newlines to <br>. */
export function renderBodyHtml(body: string, firstName: string): string {
  return escapeHtml(mergeFirstName(body, firstName)).replace(/\r?\n/g, "<br>");
}

/** Drop empty filter values so the payload stays minimal. */
export function cleanAudience(a: EmailAudience): EmailAudience {
  const out: EmailAudience = { base: a.base };
  if (a.graduation_years?.length) out.graduation_years = [...a.graduation_years].sort((x, y) => x - y);
  if (a.application_cycles?.length) out.application_cycles = [...a.application_cycles].sort((x, y) => x - y);
  if (a.has_school) out.has_school = true;
  if (a.has_resume) out.has_resume = true;
  if (a.active_within_days && a.active_within_days > 0) out.active_within_days = Math.floor(a.active_within_days);
  if (a.signed_up_after) out.signed_up_after = a.signed_up_after;
  return out;
}

/** Typed confirmation: the admin must type the exact recipient count. */
export function confirmationMatches(typed: string, count: number): boolean {
  return count > 0 && typed.trim() === String(count);
}

export function audienceSummary(a: Partial<EmailAudience> | null | undefined): string {
  if (!a) return "-";
  const parts = [a.base === "all" ? "All students" : "Opted-in"];
  if (a.graduation_years?.length) parts.push(`class of ${a.graduation_years.join(", ")}`);
  if (a.application_cycles?.length) parts.push(`cycle ${a.application_cycles.join(", ")}`);
  if (a.has_school) parts.push("has school");
  if (a.has_resume) parts.push("has resume");
  if (a.active_within_days) parts.push(`active ${a.active_within_days}d`);
  if (a.signed_up_after) parts.push(`since ${a.signed_up_after}`);
  return parts.join(" · ");
}

type Action = "preview" | "test" | "send";

async function callMassEmail<T>(action: Action, subject: string, body: string, audience: EmailAudience): Promise<T> {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-mass-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, subject, body, audience: cleanAudience(audience) }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) throw new Error(json.error || `Request failed (${res.status})`);
  return json as T;
}

export const previewAudience = (subject: string, body: string, audience: EmailAudience) =>
  callMassEmail<EmailPreviewResult & { success: true }>("preview", subject, body, audience);
export const sendTestEmail = (subject: string, body: string, audience: EmailAudience) =>
  callMassEmail<{ success: true; sent: number }>("test", subject, body, audience);
export const sendMassEmail = (subject: string, body: string, audience: EmailAudience) =>
  callMassEmail<EmailSendResult & { success: true }>("send", subject, body, audience);

export interface EmailSendRow {
  id: string;
  subject: string;
  audience: Partial<EmailAudience>;
  is_test: boolean;
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  status: "sending" | "sent" | "partial" | "failed";
  created_at: string;
}

export async function fetchEmailHistory(): Promise<EmailSendRow[]> {
  const { data, error } = await supabase
    .from("admin_email_sends")
    .select("id, subject, audience, is_test, recipient_count, sent_count, failed_count, status, created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as EmailSendRow[];
}
