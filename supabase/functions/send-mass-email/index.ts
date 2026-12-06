import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { validateOrigin, getCorsHeaders, checkAdminRole } from "../_shared/auth.ts";

/**
 * Admin mass email.
 *   POST { action: 'preview' | 'test' | 'send', subject, body, audience }
 *   POST { subject, body }  (legacy) == action 'send', audience { base: 'opted_in' }, with a "Hi <name>," greeting
 *
 * Recipients are resolved server-side (service role). Admins and hospital
 * accounts are always excluded. Writes one admin_email_sends row per test/send.
 */

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

// Only updates.clinicalhours.org is verified with the mail provider.
const FROM = Deno.env.get("EMAIL_FROM")?.trim() || "ClinicalHours <hello@updates.clinicalhours.org>";
const SITE = "https://clinicalhours.org";
const BATCH_SIZE = 100;
const PAGE = 1000;

type Action = "preview" | "test" | "send";

interface Audience {
  base: "opted_in" | "all";
  graduation_years?: number[];
  application_cycles?: number[];
  has_school?: boolean;
  has_resume?: boolean;
  active_within_days?: number;
  signed_up_after?: string;
}

interface MassEmailRequest {
  action?: Action;
  subject: string;
  body: string;
  audience?: Partial<Audience>;
}

interface Recipient {
  id: string;
  email: string;
  firstName: string;
  token: string;
}

// deno-lint-ignore no-explicit-any
type Admin = any;

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function mergeFirstName(text: string, firstName: string): string {
  return text.replace(/\{\{\s*first_name\s*\}\}/gi, () => firstName);
}

function firstNameOf(fullName: string | null): string {
  const name = (fullName ?? "").trim();
  if (!name || name.toLowerCase() === "anonymous user") return "there";
  return name.split(/\s+/)[0];
}

function maskEmail(email: string): string {
  const [local, domain = ""] = email.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
}

function json(body: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...cors } });
}

function sanitizeAudience(a: Partial<Audience> | undefined): Audience {
  const ints = (v: unknown) =>
    Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n) && n > 1900 && n < 2200) : undefined;
  const out: Audience = { base: a?.base === "all" ? "all" : "opted_in" };
  const gy = ints(a?.graduation_years);
  if (gy?.length) out.graduation_years = gy;
  const ac = ints(a?.application_cycles);
  if (ac?.length) out.application_cycles = ac;
  if (a?.has_school === true) out.has_school = true;
  if (a?.has_resume === true) out.has_resume = true;
  const days = Number(a?.active_within_days);
  if (Number.isFinite(days) && days > 0) out.active_within_days = Math.min(Math.floor(days), 3650);
  if (typeof a?.signed_up_after === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.signed_up_after)) {
    out.signed_up_after = a.signed_up_after;
  }
  return out;
}

async function userIdsWithRole(admin: Admin, role: string): Promise<Set<string>> {
  const ids = new Set<string>();
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.from("user_roles").select("user_id").eq("role", role).range(offset, offset + PAGE - 1);
    if (error) throw new Error("Failed to load roles");
    for (const r of data ?? []) ids.add(r.user_id);
    if (!data || data.length < PAGE) break;
  }
  return ids;
}

async function hospitalUserIds(admin: Admin): Promise<Set<string>> {
  const ids = new Set<string>();
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.from("hospital_members").select("user_id").range(offset, offset + PAGE - 1);
    if (error) throw new Error("Failed to load hospital accounts");
    for (const r of data ?? []) ids.add(r.user_id);
    if (!data || data.length < PAGE) break;
  }
  return ids;
}

/** Everyone who may get announcements: email_eligible() applies unsubscribes, unverified addresses, toggles and staff exclusions. */
async function announcementEligibleIds(admin: Admin): Promise<Set<string>> {
  const ids = new Set<string>();
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin
      .rpc("email_eligible", { p_kind: "announcement" })
      .order("user_id")
      .range(offset, offset + PAGE - 1);
    if (error) throw new Error("Failed to load eligible recipients");
    for (const r of (data ?? []) as Array<{ user_id: string }>) ids.add(r.user_id);
    if (!data || data.length < PAGE) break;
  }
  return ids;
}

async function activeUserIds(admin: Admin, days: number): Promise<Set<string>> {
  const { data, error } = await admin.rpc("admin_active_user_ids", { p_days: days });
  if (error) throw new Error("Failed to load activity");
  return new Set(((data ?? []) as string[]).filter(Boolean));
}

async function unsubscribeTokens(admin: Admin, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < ids.length; i += PAGE) {
    const { data, error } = await admin.rpc("ensure_email_unsubscribe_tokens", { p_user_ids: ids.slice(i, i + PAGE) });
    if (error) throw new Error("Failed to load unsubscribe tokens");
    for (const r of (data ?? []) as Array<{ r_user_id: string; r_token: string }>) out.set(r.r_user_id, r.r_token);
  }
  return out;
}

async function resolveRecipients(admin: Admin, a: Audience): Promise<Recipient[]> {
  const [admins, hospitals, active, eligible] = await Promise.all([
    userIdsWithRole(admin, "admin"),
    hospitalUserIds(admin),
    a.active_within_days ? activeUserIds(admin, a.active_within_days) : Promise.resolve(null),
    a.base === "opted_in" ? announcementEligibleIds(admin) : Promise.resolve(null),
  ]);

  const profiles: Array<{ id: string; full_name: string | null }> = [];
  for (let offset = 0; ; offset += PAGE) {
    let q = admin.from("profiles").select("id, full_name").order("id");
    if (a.graduation_years?.length) q = q.in("graduation_year", a.graduation_years);
    if (a.application_cycles?.length) q = q.in("application_cycle", a.application_cycles);
    if (a.has_school) q = q.not("university", "is", null).neq("university", "");
    if (a.has_resume) q = q.not("resume_url", "is", null).neq("resume_url", "");
    if (a.signed_up_after) q = q.gte("created_at", `${a.signed_up_after}T00:00:00Z`);
    const { data, error } = await q.range(offset, offset + PAGE - 1);
    if (error) {
      console.error("profiles query failed", error.message);
      throw new Error("Failed to fetch recipients");
    }
    profiles.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }

  const wanted = new Map(
    profiles.filter((p) => !admins.has(p.id) && !hospitals.has(p.id) && (!active || active.has(p.id)) && (!eligible || eligible.has(p.id))).map((p) => [p.id, p]),
  );
  if (wanted.size === 0) return [];

  const emails = new Map<string, string>();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PAGE });
    if (error) throw new Error("Failed to fetch user emails");
    const users = data?.users ?? [];
    for (const u of users) if (u.email && wanted.has(u.id)) emails.set(u.id, u.email);
    if (users.length < PAGE || emails.size === wanted.size) break;
  }

  const tokens = await unsubscribeTokens(admin, [...emails.keys()]);
  const seen = new Set<string>();
  const out: Recipient[] = [];
  for (const [id, p] of wanted) {
    const email = emails.get(id);
    const token = tokens.get(id);
    if (!email || !token) continue;
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id, email, firstName: firstNameOf(p.full_name), token });
  }
  return out;
}

function buildEmail(r: Recipient, subject: string, body: string, base: Audience["base"], greet: boolean) {
  const unsubUrl = `${SITE}/unsubscribe?token=${encodeURIComponent(r.token)}`;
  const text = mergeFirstName(body, r.firstName);
  const bodyHtml = escapeHtml(text).replace(/\r?\n/g, "<br>");
  const why =
    base === "all"
      ? "You're receiving this account notice from ClinicalHours."
      : "You're receiving this email because you opted in to updates from ClinicalHours.";
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      ${greet ? `<h2 style="color: #1a1a2e;">Hi ${escapeHtml(r.firstName)},</h2>` : ""}
      <div style="line-height: 1.6; color: #333;">${bodyHtml}</div>
      <hr style="margin: 30px 0; border: none; border-top: 1px solid #eee;" />
      <p style="font-size: 12px; color: #888;">
        ${why}<br />
        <a href="${unsubUrl}" style="color: #3b82f6;">Unsubscribe</a> or manage settings in your <a href="${SITE}/settings?tab=notifications" style="color: #3b82f6;">profile</a>.
      </p>
    </div>`;
  return {
    from: FROM,
    to: [r.email],
    subject: mergeFirstName(subject, r.firstName).replace(/[\r\n]+/g, " ").slice(0, 200),
    html,
    headers: { "List-Unsubscribe": `<${unsubUrl}>` },
  };
}

async function sendBatch(emails: ReturnType<typeof buildEmail>[]): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(emails),
    });
    if (res.ok) return { ok: true };
    const e = await res.json().catch(() => ({}));
    return { ok: false, error: e.message || `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}

const handler = async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin");
  const cors = getCorsHeaders(origin);

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });

  const originValidation = validateOrigin(req);
  if (!originValidation.valid) {
    console.warn(`Origin validation failed: ${originValidation.error}`);
    return json({ success: false, error: "Invalid origin" }, 403, cors);
  }

  try {
    const authHeader = req.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return json({ success: false, error: "Authentication required" }, 401, cors);
    }
    const token = authHeader.replace("Bearer ", "");
    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return json({ success: false, error: "Invalid authentication" }, 401, cors);

    const { isAdmin, error: adminError } = await checkAdminRole(user.id);
    if (!isAdmin) {
      console.warn(`Non-admin user ${user.id} attempted to send mass email`);
      return json({ success: false, error: adminError || "Admin access required" }, 403, cors);
    }

    let payload: MassEmailRequest;
    try {
      payload = await req.json();
    } catch {
      return json({ success: false, error: "Invalid JSON body" }, 400, cors);
    }

    const legacy = payload.action === undefined;
    const action: Action = payload.action ?? "send";
    if (!["preview", "test", "send"].includes(action)) {
      return json({ success: false, error: "Unknown action" }, 400, cors);
    }
    const subject = typeof payload.subject === "string" ? payload.subject : "";
    const body = typeof payload.body === "string" ? payload.body : "";

    if (action !== "preview" || subject || body) {
      if (!subject.trim()) return json({ success: false, error: "Email subject is required" }, 400, cors);
      if (!body.trim()) return json({ success: false, error: "Email body is required" }, 400, cors);
    }
    if (subject.length > 200 || body.length > 50_000) {
      return json({ success: false, error: "Subject or body too long" }, 400, cors);
    }

    const audience = sanitizeAudience(legacy ? { base: "opted_in" } : payload.audience);

    if (action === "preview") {
      const recipients = await resolveRecipients(admin, audience);
      return json({ success: true, count: recipients.length, sample: recipients.slice(0, 5).map((r) => maskEmail(r.email)) }, 200, cors);
    }

    if (!RESEND_API_KEY) {
      console.error("RESEND_API_KEY is not configured");
      return json({ success: false, error: "Email service not configured" }, 500, cors);
    }

    // Test: only the calling admin, regardless of audience.
    if (action === "test") {
      if (!user.email) return json({ success: false, error: "Your account has no email" }, 400, cors);
      const { data: prof } = await admin
        .from("profiles")
        .select("full_name")
        .eq("id", user.id)
        .maybeSingle();
      const myToken = (await unsubscribeTokens(admin, [user.id])).get(user.id);
      const me: Recipient = {
        id: user.id,
        email: user.email,
        firstName: firstNameOf(prof?.full_name ?? null),
        token: myToken ?? "00000000-0000-0000-0000-000000000000",
      };
      const subj = `[TEST] ${subject}`;
      const result = await sendBatch([buildEmail(me, subj, body, audience.base, false)]);
      await admin.from("admin_email_sends").insert({
        sent_by: user.id,
        subject,
        body,
        audience,
        is_test: true,
        recipient_count: 1,
        sent_count: result.ok ? 1 : 0,
        failed_count: result.ok ? 0 : 1,
        status: result.ok ? "sent" : "failed",
      });
      if (!result.ok) return json({ success: false, error: result.error || "Test send failed" }, 502, cors);
      return json({ success: true, sent: 1 }, 200, cors);
    }

    // Send
    const recipients = await resolveRecipients(admin, audience);
    if (recipients.length === 0) {
      return json({ success: true, sent: 0, failed: 0, total: 0, message: "No subscribers found" }, 200, cors);
    }

    const { data: row, error: rowErr } = await admin
      .from("admin_email_sends")
      .insert({
        sent_by: user.id,
        subject,
        body,
        audience,
        is_test: false,
        recipient_count: recipients.length,
        status: "sending",
      })
      .select("id")
      .single();
    if (rowErr) console.error("Failed to record send", rowErr.message);

    let sent = 0;
    let failed = 0;
    const errors: string[] = [];
    for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
      const chunk = recipients.slice(i, i + BATCH_SIZE);
      const result = await sendBatch(chunk.map((r) => buildEmail(r, subject, body, audience.base, legacy)));
      if (result.ok) sent += chunk.length;
      else {
        failed += chunk.length;
        if (errors.length < 5) errors.push(result.error || "Unknown error");
      }
      if (row?.id) await admin.from("admin_email_sends").update({ sent_count: sent, failed_count: failed }).eq("id", row.id);
      if (i + BATCH_SIZE < recipients.length) await new Promise((r) => setTimeout(r, 600));
    }

    const status = failed === 0 ? "sent" : sent === 0 ? "failed" : "partial";
    if (row?.id) {
      await admin.from("admin_email_sends").update({ sent_count: sent, failed_count: failed, status }).eq("id", row.id);
    }
    console.log(`Mass email complete: ${sent} sent, ${failed} failed`);

    return json({ success: true, sent, failed, total: recipients.length, errors: errors.length ? errors : undefined }, 200, cors);
  } catch (error: unknown) {
    console.error("Error in send-mass-email:", error);
    return json({ success: false, error: error instanceof Error ? error.message : "Failed to send emails" }, 500, cors);
  }
};

serve(handler);
