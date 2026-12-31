// Deno-only helpers for the email edge functions (admin client, auth guards, logged sending).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkAdminRole, getCorsHeaders, validateOrigin } from "../auth.ts";
import { readEmailConfig } from "./config.ts";
import { composeEmail, type ComposeInput } from "./compose.ts";
import { DEFAULT_DAILY_LIMIT, DEFAULT_DAILY_RESERVE, intSetting, sendBudget } from "./policy.ts";
import { sendBatch } from "./send.ts";
import { clickKey, clickUrl, trackLinks } from "./clicks.ts";
import { TRANSACTIONAL_KINDS } from "./types.ts";
import type { EmailConfig, EmailKind, OutgoingEmail } from "./types.ts";

// deno-lint-ignore no-explicit-any
export type Admin = any;

export const loadConfig = (): EmailConfig => readEmailConfig((n) => Deno.env.get(n));

export function adminClient(): Admin {
  return createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...extra } });
}

/** Constant-time string compare. */
export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Cron guard: Authorization: Bearer <CRON_SECRET>. Returns an error Response, or null when allowed. */
export function requireCron(req: Request): Response | null {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret) return json({ error: "Server misconfiguration" }, 500);
  const auth = req.headers.get("authorization") ?? "";
  if (!safeEqual(auth, `Bearer ${secret}`)) return json({ error: "Unauthorized" }, 401);
  return null;
}

export interface AdminCaller {
  userId: string;
  email: string | null;
}

/** Admin guard for browser-called functions: valid origin, valid JWT, has_role admin. */
export async function requireAdmin(
  req: Request,
  admin: Admin,
): Promise<{ caller: AdminCaller; cors: Record<string, string> } | { response: Response; cors: Record<string, string> }> {
  const cors = getCorsHeaders(req.headers.get("origin"));
  const origin = validateOrigin(req);
  if (!origin.valid) return { response: json({ error: "Invalid origin" }, 403, cors), cors };
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return { response: json({ error: "Authentication required" }, 401, cors), cors };
  const { data, error } = await admin.auth.getUser(auth.slice(7));
  if (error || !data?.user) return { response: json({ error: "Invalid authentication" }, 401, cors), cors };
  const { isAdmin } = await checkAdminRole(data.user.id);
  if (!isAdmin) return { response: json({ error: "Admin access required" }, 403, cors), cors };
  return { caller: { userId: data.user.id, email: data.user.email ?? null }, cors };
}

export interface DailyBudget {
  limit: number;
  reserve: number;
  sentToday: number;
  /** Campaign and notification emails that may still go out today. null = unknown (count unavailable): nothing is sent. */
  left: number | null;
}

/**
 * Today's send budget. EMAIL_DAILY_LIMIT (default 100, the free Resend plan) minus EMAIL_DAILY_RESERVE
 * (default 15, kept for password resets and confirmations) minus what already went out today (UTC).
 */
export async function dailyBudget(admin: Admin): Promise<DailyBudget> {
  const limit = intSetting(Deno.env.get("EMAIL_DAILY_LIMIT"), DEFAULT_DAILY_LIMIT, 1);
  const reserve = intSetting(Deno.env.get("EMAIL_DAILY_RESERVE"), DEFAULT_DAILY_RESERVE);
  const { data, error } = await admin.rpc("email_sent_today");
  if (error || typeof data !== "number") {
    console.error("[email] daily count unavailable, holding campaign mail", error?.message ?? "");
    return { limit, reserve, sentToday: 0, left: null };
  }
  return { limit, reserve, sentToday: data, left: sendBudget(limit, reserve, data) };
}

/** Records one account email (verification, password reset) so it counts toward the day and gets delivery status. Never throws. */
export async function logTransactional(admin: Admin, userId: string, kind: "verification" | "password_reset", subject: string, providerId: string | null | undefined): Promise<void> {
  try {
    const { error } = await admin.rpc("email_log_transactional", { p_user_id: userId, p_kind: kind, p_subject: subject, p_provider_id: providerId ?? null });
    if (error) console.warn("[email] could not log account email", error.message);
  } catch (err) {
    console.warn("[email] could not log account email", err instanceof Error ? err.message : "");
  }
}

export interface Job {
  userId: string;
  kind: EmailKind;
  dedupeKey: string;
  input: Omit<ComposeInput, "kind" | "idempotencyKey">;
  /** Stored in email_log.meta (e.g. place slugs already mentioned). */
  meta?: Record<string, unknown>;
}

export interface RunResult {
  sent: number;
  failed: number;
  /** Already sent (or being sent) earlier, so skipped. */
  skipped: number;
  /** Not sent now: over today's budget, or stopped by a rate limit or quota. Safe to run again later. */
  deferred: number;
  notConfigured: boolean;
  errors: string[];
}

/**
 * Claims each job in email_log (the unique key makes a second run a no-op), sends the claimed ones in
 * paced batches, and records the outcome. Never throws; with no provider configured it sends nothing.
 */
export async function runJobs(admin: Admin, cfg: EmailConfig, jobs: Job[]): Promise<RunResult> {
  const res: RunResult = { sent: 0, failed: 0, skipped: 0, deferred: 0, notConfigured: false, errors: [] };
  if (!cfg.configured) {
    res.notConfigured = true;
    console.warn("[email] not configured: nothing sent");
    return res;
  }
  // Stay inside today's budget: whatever does not fit waits for the next run (nothing is claimed for it).
  const budget = await dailyBudget(admin);
  const left = budget.left ?? 0;
  if (budget.left === null && jobs.length) res.errors.push("Could not read today's send count, so nothing was sent. Try again in a minute.");
  if (jobs.length > left) {
    res.deferred += jobs.length - left;
    if (budget.left === 0) res.errors.push(`Daily limit reached (${budget.sentToday} sent today, ${budget.reserve} kept for password resets). Send the rest tomorrow.`);
    jobs = jobs.slice(0, left);
  }
  const claimed: Array<{ job: Job; msg: OutgoingEmail }> = [];
  // Links in campaign and alert mail go through email-click, which records the click (see clicks.ts).
  const linkKey = cfg.supabaseUrl ? await clickKey(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) : null;
  for (const job of jobs) {
    const composed = composeEmail(cfg, {
      ...job.input,
      kind: job.kind,
      idempotencyKey: `${job.kind}:${job.dedupeKey}:${job.userId}`,
    });
    if (composed.problems.length) {
      res.failed++;
      if (res.errors.length < 5) res.errors.push(composed.problems[0]);
      continue;
    }
    if (linkKey && !TRANSACTIONAL_KINDS.includes(job.kind)) {
      const base = { k: job.kind, u: job.userId, d: job.dedupeKey };
      composed.message.html = await trackLinks(composed.message.html, (to) => clickUrl(cfg.supabaseUrl as string, linkKey, { ...base, to }));
    }
    const { data: ok, error } = await admin.rpc("email_claim", {
      p_user_id: job.userId,
      p_kind: job.kind,
      p_dedupe_key: job.dedupeKey,
      p_subject: composed.rendered.subject,
      p_meta: job.meta ?? null,
    });
    if (error) {
      res.failed++;
      if (res.errors.length < 5) res.errors.push("claim failed");
      console.error("[email] claim failed", error.message);
      continue;
    }
    if (ok !== true) {
      res.skipped++;
      continue;
    }
    claimed.push({ job, msg: composed.message });
  }

  const results = await sendBatch(cfg, claimed.map((c) => c.msg));
  for (let i = 0; i < claimed.length; i++) {
    const { job } = claimed[i];
    const r = results[i];
    if (r.ok) {
      res.sent++;
      await admin.rpc("email_mark", { p_user_id: job.userId, p_kind: job.kind, p_dedupe_key: job.dedupeKey, p_status: "sent", p_provider_id: r.id });
    } else if (r.retryable) {
      // Quota, rate limit, provider outage or network error: give the row back so a later run can retry it.
      res.deferred++;
      if (res.errors.length < 5 && !res.errors.includes(r.error ?? "")) res.errors.push(r.error ?? "unknown error");
      await admin.rpc("email_release", { p_user_id: job.userId, p_kind: job.kind, p_dedupe_key: job.dedupeKey });
    } else {
      res.failed++;
      if (res.errors.length < 5 && !res.errors.includes(r.error ?? "")) res.errors.push(r.error ?? "unknown error");
      await admin.rpc("email_mark", { p_user_id: job.userId, p_kind: job.kind, p_dedupe_key: job.dedupeKey, p_status: "failed", p_error: r.error ?? null });
    }
  }
  return res;
}
