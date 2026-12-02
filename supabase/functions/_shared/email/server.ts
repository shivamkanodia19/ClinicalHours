// Deno-only helpers for the email edge functions (admin client, auth guards, logged sending).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkAdminRole, getCorsHeaders, validateOrigin } from "../auth.ts";
import { readEmailConfig } from "./config.ts";
import { composeEmail, type ComposeInput } from "./compose.ts";
import { sendBatch } from "./send.ts";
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
  /** Stopped by a rate limit or quota before sending; safe to run again later. */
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
  const claimed: Array<{ job: Job; msg: OutgoingEmail }> = [];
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
    } else if (r.retryable && /quota|rate|too many/i.test(r.error ?? "")) {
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
