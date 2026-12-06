import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { adminClient, json, requireAdmin } from "../_shared/email/server.ts";
import { statusFromLastEvent } from "../_shared/email/webhook.ts";

/**
 * Admin-only detail behind one row of Admin > Email > Delivery. Sends nothing.
 *   POST { action: "recipients", kind, campaign, status?, offset? }
 *     -> { rows }: who got it, status, bounce type, error, times (50 per page, problems first)
 *   POST { action: "check", kind, campaign, offset? }
 *     -> asks Resend for the current status of up to 20 emails that have no delivery report yet and records it.
 *        { checked, updated: { delivered, bounced, complained }, still_waiting, next_offset, done }
 *        Call again with next_offset until done. Paced for Resend's API limit.
 *   POST { action: "activity", id }
 *     -> { rows }: one student's link clicks and site activity in the 7 days after that email.
 */

const KINDS = ["announcement", "reminder", "digest", "openings", "saved_alert", "verification", "password_reset"];
const STATUSES = ["delivered", "bounced", "complained", "failed", "sent", "pending"];
const CHECK_BATCH = 20;
const PACE_MS = 450;

serve(async (req: Request): Promise<Response> => {
  const admin = adminClient();
  const guard = await requireAdmin(req, admin);
  if (req.method === "OPTIONS") return new Response(null, { headers: guard.cors });
  if ("response" in guard) return guard.response;
  const cors = guard.cors;

  let body: { action?: string; kind?: string; campaign?: string; status?: string; offset?: number; id?: string } = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400, cors);
  }

  if (body.action === "activity") {
    const id = String(body.id ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return json({ error: "id is required" }, 400, cors);
    const { data, error } = await admin.rpc("email_recipient_activity", { p_log_id: id });
    if (error) {
      console.error("[email-delivery] activity failed", error.message);
      return json({ error: "Could not load activity (is migration 20261227000100 applied?)" }, 500, cors);
    }
    return json({ rows: data ?? [] }, 200, cors);
  }
  const kind = String(body.kind ?? "");
  const campaign = String(body.campaign ?? "").slice(0, 200);
  if (!KINDS.includes(kind) || !campaign) return json({ error: "kind and campaign are required" }, 400, cors);
  const offset = Math.max(0, Math.floor(Number(body.offset) || 0));

  if (body.action === "recipients") {
    const status = body.status && STATUSES.includes(body.status) ? body.status : null;
    const { data, error } = await admin.rpc("email_campaign_recipients", {
      p_kind: kind, p_campaign: campaign, p_status: status, p_limit: 50, p_offset: offset,
    });
    if (error) {
      console.error("[email-delivery] recipients failed", error.message);
      return json({ error: "Could not load recipients (is migration 20261226000100 applied?)" }, 500, cors);
    }
    return json({ rows: data ?? [] }, 200, cors);
  }

  if (body.action === "check") {
    const apiKey = Deno.env.get("RESEND_API_KEY");
    if (!apiKey) return json({ error: "RESEND_API_KEY is not set" }, 400, cors);
    const { data, error } = await admin.rpc("email_campaign_recipients", {
      p_kind: kind, p_campaign: campaign, p_status: "sent", p_limit: CHECK_BATCH, p_offset: offset,
    });
    if (error) {
      console.error("[email-delivery] check list failed", error.message);
      return json({ error: "Could not load the emails to check" }, 500, cors);
    }
    const rows = (data ?? []) as Array<{ provider_id: string | null }>;
    const updated = { delivered: 0, bounced: 0, complained: 0 };
    let stillWaiting = 0;
    let lookupErrors = 0;
    for (const [i, r] of rows.entries()) {
      if (i > 0) await new Promise((res) => setTimeout(res, PACE_MS));
      if (!r.provider_id || !/^[A-Za-z0-9-]{8,100}$/.test(r.provider_id)) {
        stillWaiting++;
        continue;
      }
      const res = await fetch(`https://api.resend.com/emails/${r.provider_id}`, { headers: { Authorization: `Bearer ${apiKey}` } });
      if (!res.ok) {
        lookupErrors++;
        stillWaiting++;
        if (res.status === 429) await new Promise((res2) => setTimeout(res2, 1500));
        continue;
      }
      const email = (await res.json().catch(() => ({}))) as { last_event?: string; created_at?: string };
      const mapped = statusFromLastEvent(email.last_event);
      if (!mapped) {
        stillWaiting++;
        continue;
      }
      const { error: recErr } = await admin.rpc("email_record_event", {
        p_provider_id: r.provider_id, p_type: mapped.type, p_at: null, p_bounce_type: mapped.bounceType, p_email: null,
      });
      if (recErr) {
        console.error("[email-delivery] record failed", recErr.message);
        stillWaiting++;
        continue;
      }
      updated[mapped.type]++;
    }
    // Rows that got a status leave the "sent" list; the ones still waiting stay, so skip past them next time.
    return json(
      { checked: rows.length, updated, still_waiting: stillWaiting, lookup_errors: lookupErrors, next_offset: offset + stillWaiting, done: rows.length < CHECK_BATCH },
      200,
      cors,
    );
  }

  return json({ error: "Unknown action" }, 400, cors);
});
