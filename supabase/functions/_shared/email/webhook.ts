/**
 * Resend webhooks (delivery events). Pure helpers: signature check and event mapping.
 * Resend signs with Svix: https://resend.com/docs/dashboard/webhooks/verify-webhooks-requests
 *   headers  svix-id, svix-timestamp (unix seconds), svix-signature ("v1,<base64> v1,<base64> ...")
 *   signed   `${id}.${timestamp}.${rawBody}` with HMAC-SHA256, key = base64 part of the "whsec_..." secret
 */

/** Reject anything older or newer than this (replay protection). */
export const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

function b64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function bytesToB64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function sameString(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export async function signWebhook(secret: string, id: string, timestamp: string, body: string): Promise<string | null> {
  const key = b64ToBytes(secret.replace(/^whsec_/, ""));
  if (!key || key.length === 0) return null;
  const k = await crypto.subtle.importKey("raw", key.buffer as ArrayBuffer, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${id}.${timestamp}.${body}`));
  return bytesToB64(new Uint8Array(sig));
}

export interface WebhookHeaders {
  id: string | null;
  timestamp: string | null;
  signature: string | null;
}

/** True only when the body was signed with our secret and the timestamp is fresh. */
export async function verifyWebhook(secret: string | null | undefined, h: WebhookHeaders, body: string, nowMs: number = Date.now()): Promise<boolean> {
  if (!secret || !h.id || !h.timestamp || !h.signature) return false;
  const ts = Number(h.timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > WEBHOOK_TOLERANCE_SECONDS) return false;
  const expected = await signWebhook(secret, h.id, h.timestamp, body);
  if (!expected) return false;
  return h.signature
    .split(" ")
    .map((part) => part.split(","))
    .some(([version, sig]) => version === "v1" && typeof sig === "string" && sameString(sig, expected));
}

export type DeliveryEventType = "delivered" | "bounced" | "complained";

export interface DeliveryEvent {
  providerId: string;
  /** opened only counts an open (and proves delivery); it never changes a bounce or complaint. */
  type: DeliveryEventType | "opened";
  at: string | null;
  /** Permanent, Transient or Undetermined (bounces only). */
  bounceType: string | null;
  email: string | null;
}

const TYPES: Record<string, DeliveryEvent["type"]> = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.opened": "opened",
};

/** Maps a Resend event to what we store. Returns null for events we do not track (sent, clicked, delayed, ...). Clicks are recorded by email-click instead. */
export function parseDeliveryEvent(payload: unknown): DeliveryEvent | null {
  const p = (payload ?? {}) as { type?: unknown; created_at?: unknown; data?: Record<string, unknown> };
  const type = typeof p.type === "string" ? TYPES[p.type] : undefined;
  const data = p.data ?? {};
  const providerId = typeof data.email_id === "string" ? data.email_id : "";
  if (!type || !providerId || providerId.length > 100) return null;
  const to = Array.isArray(data.to) ? data.to[0] : data.to;
  const bounce = (data.bounce ?? {}) as { type?: unknown };
  const at = typeof p.created_at === "string" && !Number.isNaN(Date.parse(p.created_at)) ? new Date(p.created_at).toISOString() : null;
  return {
    providerId,
    type,
    at,
    bounceType: type === "bounced" && typeof bounce.type === "string" ? bounce.type.slice(0, 40) : null,
    email: typeof to === "string" && to.length <= 254 ? to.toLowerCase() : null,
  };
}

/**
 * Maps the `last_event` Resend reports for one email (GET /emails/{id}) to a delivery status we record.
 * Used to fill in status for mail sent before the webhook existed, or events the webhook missed.
 * opened and clicked imply delivered. suppressed means Resend refused to send to a known-bad address.
 * Anything still in flight (sent, queued, delivery_delayed, ...) gives null: leave the row as it is.
 */
export function statusFromLastEvent(lastEvent: unknown): { type: DeliveryEventType; bounceType: string | null } | null {
  switch (typeof lastEvent === "string" ? lastEvent.toLowerCase() : "") {
    case "delivered":
    case "opened":
    case "clicked":
      return { type: "delivered", bounceType: null };
    case "bounced":
      // The lookup does not say hard or soft, so it is not treated as a hard bounce (no do-not-mail entry).
      return { type: "bounced", bounceType: "Unknown" };
    case "suppressed":
      return { type: "bounced", bounceType: "Suppressed" };
    case "complained":
      return { type: "complained", bounceType: null };
    default:
      return null;
  }
}
