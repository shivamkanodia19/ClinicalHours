import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { adminClient, json } from "../_shared/email/server.ts";
import { parseDeliveryEvent, verifyWebhook } from "../_shared/email/webhook.ts";

/**
 * Receives delivery events from Resend and records them in email_log.
 * A hard bounce or a spam complaint also puts the address on the do-not-mail list (email_suppressions).
 *
 * Setup: in Resend > Webhooks add this function's URL with the events email.delivered, email.bounced and
 * email.complained, then store the signing secret as RESEND_WEBHOOK_SECRET. Without the secret every call is refused.
 * Public endpoint (verify_jwt = false): the signature is the only credential.
 */
serve(async (req: Request): Promise<Response> => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const body = await req.text();
  if (body.length > 200_000) return json({ error: "Too large" }, 413);

  // Trimmed: a pasted secret often carries a trailing space or newline.
  const secret = (Deno.env.get("RESEND_WEBHOOK_SECRET") ?? "").trim();
  const headers = { id: req.headers.get("svix-id"), timestamp: req.headers.get("svix-timestamp"), signature: req.headers.get("svix-signature") };
  const ok = await verifyWebhook(secret, headers, body);
  if (!ok) {
    // Says why, without the secret or the signature: enough to fix a bad setup from the provider's delivery log.
    const skew = Math.round(Date.now() / 1000 - Number(headers.timestamp));
    const why = !secret ? "secret not set" : !headers.id || !headers.timestamp || !headers.signature ? "signature headers missing"
      : !Number.isFinite(skew) || Math.abs(skew) > 300 ? "timestamp too old" : "signature does not match the stored secret";
    console.warn(`[resend-webhook] refused: ${why} (secret length ${secret.length}, whsec prefix ${secret.startsWith("whsec_")}, skew ${skew}s)`);
    return json({ error: "Invalid signature", why }, 401);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const ev = parseDeliveryEvent(payload);
  if (!ev) return json({ ok: true, ignored: true });

  const { data, error } = await adminClient().rpc("email_record_event", {
    p_provider_id: ev.providerId,
    p_type: ev.type,
    p_at: ev.at,
    p_bounce_type: ev.bounceType,
    p_email: ev.email,
  });
  if (error) {
    // 500 makes Resend retry later.
    console.error("[resend-webhook] record failed", error.message);
    return json({ error: "Could not record the event" }, 500);
  }
  return json({ ok: true, matched: data === true });
});
