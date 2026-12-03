import { shortHash } from "./policy.ts";
import type { EmailConfig, OutgoingEmail, SendResult } from "./types.ts";

/**
 * Resend REST client (no SDK). Safe by default: with no API key or From address every call
 * returns { ok: false, notConfigured: true } and sends nothing. It never throws.
 *
 * Resend limits (https://resend.com/docs/api-reference/emails/send-batch-emails and
 * https://resend.com/docs/knowledge-base/resend-sending-limits):
 *   batch endpoint: up to 100 emails per call, no attachments; default 10 requests/second;
 *   free plan 100 emails/day and 3,000/month (HTTP 429 daily_quota_exceeded / monthly_quota_exceeded).
 */

const RESEND = "https://api.resend.com";
export const BATCH_SIZE = 100;
/** Gap between batch calls. 600 ms stays far under 10 requests/second even with other functions running. */
export const BATCH_GAP_MS = 600;

type Fetch = typeof fetch;
const NOT_CONFIGURED: SendResult = { ok: false, error: "Email is not configured (RESEND_API_KEY / EMAIL_FROM missing)", retryable: false, notConfigured: true };

function payload(cfg: EmailConfig, m: OutgoingEmail) {
  return {
    from: cfg.from,
    to: [m.to],
    subject: m.subject,
    html: m.html,
    text: m.text,
    ...(cfg.replyTo ? { reply_to: cfg.replyTo } : {}),
    ...(m.headers && Object.keys(m.headers).length ? { headers: m.headers } : {}),
  };
}

function authHeaders(cfg: EmailConfig, idempotencyKey?: string): Record<string, string> {
  return {
    Authorization: `Bearer ${cfg.apiKey}`,
    "Content-Type": "application/json",
    ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey.slice(0, 256) } : {}),
  };
}

async function errorOf(res: Response): Promise<{ message: string; name?: string }> {
  const body = await res.json().catch(() => ({} as Record<string, unknown>));
  const message = typeof body.message === "string" ? body.message : `HTTP ${res.status}`;
  return { message: message.slice(0, 300), name: typeof body.name === "string" ? body.name : undefined };
}

/** 429 (rate limit or quota), 5xx and network errors are worth retrying later; other 4xx are not. */
const retryable = (status: number) => status === 429 || status >= 500;

export async function sendEmail(cfg: EmailConfig, m: OutgoingEmail, f: Fetch = fetch): Promise<SendResult> {
  if (!cfg.configured) return NOT_CONFIGURED;
  try {
    const res = await f(`${RESEND}/emails`, {
      method: "POST",
      headers: authHeaders(cfg, m.idempotencyKey),
      body: JSON.stringify(payload(cfg, m)),
    });
    if (res.ok) {
      const body = await res.json().catch(() => ({} as { id?: string }));
      return { ok: true, id: typeof body.id === "string" ? body.id : null };
    }
    const e = await errorOf(res);
    return { ok: false, error: e.message, retryable: retryable(res.status) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error", retryable: true };
  }
}

export interface BatchOptions {
  fetchImpl?: Fetch;
  sleep?: (ms: number) => Promise<void>;
  /** Called after each chunk so the caller can persist progress. */
  onChunk?: (results: SendResult[], startIndex: number) => Promise<void> | void;
}

/**
 * Sends many emails, 100 per Resend batch call, paced. Returns one result per input, in order.
 * A batch is all-or-nothing on validation errors (one bad address fails the call), so a 4xx
 * (other than 429) falls back to one-by-one sends for that chunk and only the bad ones fail.
 * A 429 stops the run: remaining messages come back retryable and can be resumed later
 * (the email_log dedupe makes re-running safe).
 */
export async function sendBatch(cfg: EmailConfig, msgs: OutgoingEmail[], opts: BatchOptions = {}): Promise<SendResult[]> {
  if (!cfg.configured) return msgs.map(() => NOT_CONFIGURED);
  const f = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const results: SendResult[] = new Array(msgs.length);
  let stopped: SendResult | null = null;

  for (let i = 0; i < msgs.length; i += BATCH_SIZE) {
    const chunk = msgs.slice(i, i + BATCH_SIZE);
    let chunkResults: SendResult[];

    if (stopped) {
      chunkResults = chunk.map(() => stopped!);
    } else {
      chunkResults = await sendChunk(cfg, chunk, f);
      const quota = chunkResults.find((r) => !r.ok && r.retryable && /quota|rate|too many/i.test(r.error ?? ""));
      if (quota) stopped = quota;
    }
    chunkResults.forEach((r, j) => (results[i + j] = r));
    await opts.onChunk?.(chunkResults, i);
    if (i + BATCH_SIZE < msgs.length && !stopped) await sleep(BATCH_GAP_MS);
  }
  return results;
}

async function sendChunk(cfg: EmailConfig, chunk: OutgoingEmail[], f: Fetch): Promise<SendResult[]> {
  if (chunk.length === 1) return [await sendEmail(cfg, chunk[0], f)];
  const key = `batch-${shortHash(chunk.map((m) => m.idempotencyKey ?? m.to).join("|"))}-${chunk.length}`;
  try {
    const res = await f(`${RESEND}/emails/batch`, {
      method: "POST",
      headers: authHeaders(cfg, key),
      body: JSON.stringify(chunk.map((m) => payload(cfg, m))),
    });
    if (res.ok) {
      const body = await res.json().catch(() => ({} as { data?: Array<{ id?: string }> }));
      const data: Array<{ id?: string }> = Array.isArray(body.data) ? body.data : [];
      return chunk.map((_, j) => ({ ok: true as const, id: typeof data[j]?.id === "string" ? data[j].id! : null }));
    }
    const e = await errorOf(res);
    if (retryable(res.status)) return chunk.map(() => ({ ok: false as const, error: e.message, retryable: true }));
    // Validation error somewhere in the batch: isolate it by sending individually.
    const out: SendResult[] = [];
    for (const m of chunk) out.push(await sendEmail(cfg, m, f));
    return out;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network error";
    return chunk.map(() => ({ ok: false as const, error: message, retryable: true }));
  }
}
