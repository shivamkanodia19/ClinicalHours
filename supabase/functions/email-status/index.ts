import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { getCorsHeaders } from "../_shared/auth.ts";
import { composeEmail } from "../_shared/email/compose.ts";
import { emailStatus } from "../_shared/email/config.ts";
import { adminClient, dailyBudget, json, loadConfig, requireAdmin } from "../_shared/email/server.ts";
import { validateOrigin } from "../_shared/auth.ts";
import {
  announcementBackOnline,
  openingsEmail,
  reminderEmail,
  savedAlertEmail,
  passwordResetEmail,
  verificationEmail,
  weeklyDigest,
  type Template,
} from "../_shared/email/templates.ts";
import type { EmailKind, SubscriptionKind } from "../_shared/email/types.ts";

/**
 * Admin-only, except one narrow path. Tells the Email admin card whether email is set up (booleans only, never the key),
 * how many people each kind of email would reach, and renders sample HTML for the template previews.
 *   POST {}                      -> { status, audiences, delivery }
 *                                   delivery = today's budget, sends by campaign with delivered / bounced / complained
 *                                   counts, and the do-not-mail list. null until migration 20261225000100 is applied.
 *   POST { preview: "<kind>" }   -> also { sample: { subject, html, text } }
 *   POST { scope: "configured" } -> { configured } only. Any visitor; lets the app hide email
 *                                   promises while sending is off. One boolean, nothing else.
 * Sends nothing.
 */

const KINDS: SubscriptionKind[] = ["announcement", "reminder", "digest", "openings", "saved_alert"];

function sampleTemplate(kind: EmailKind, siteUrl: string): Template {
  switch (kind) {
    case "reminder":
      return reminderEmail(
        "Alex",
        [{ name: "Riverside Community Hospital", date: "2026-12-10" }],
        [{ name: "St. Mary's volunteer program", date: "2026-12-12" }],
        siteUrl,
      );
    case "digest":
      return weeklyDigest("Alex", { hoursLogged: 42.5, hoursGoal: 150, followUps: 2, openingsNear: 3, city: "Austin" }, siteUrl);
    case "openings":
      return openingsEmail(
        "Alex",
        "Austin",
        [
          { name: "Riverside Community Hospital", city: "Austin", state: "TX", status: "accepting", slug: "riverside" },
          { name: "Lakeview Free Clinic", city: "Round Rock", state: "TX", status: "opening_soon", slug: "lakeview" },
        ],
        siteUrl,
      );
    case "saved_alert":
      return savedAlertEmail(
        "Alex",
        [{ id: "sample", to_status: "accepting", from_status: "unknown", opens_on: null, checked_on: "2026-12-02", name: "Riverside Community Hospital", location: "Austin, TX", slug: "riverside" }],
        0,
        siteUrl,
      );
    case "password_reset":
      return passwordResetEmail(`${siteUrl}/reset-password?token=sample`);
    case "verification":
      return verificationEmail("Alex", `${siteUrl}/verify-email?token=sample`);
    default:
      return announcementBackOnline("Alex", siteUrl);
  }
}

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: getCorsHeaders(req.headers.get("origin")) });
  const admin = adminClient();

  // Public-safe path: anyone using the site (signed in or not) may ask whether email is set up.
  // One boolean, never the values. The platform still requires a valid anon or user JWT.
  if (req.headers.get("content-type")?.includes("json")) {
    const peek = await req.clone().json().catch(() => ({} as { scope?: string }));
    if (peek?.scope === "configured") {
      const cors = getCorsHeaders(req.headers.get("origin"));
      if (!validateOrigin(req).valid) return json({ error: "Invalid origin" }, 403, cors);
      return json({ configured: emailStatus(loadConfig()).configured }, 200, cors);
    }
  }

  const guard = await requireAdmin(req, admin);
  if ("response" in guard) return guard.response;
  const cors = guard.cors;

  let body: { preview?: string } = {};
  try {
    body = await req.json();
  } catch {
    // empty body is fine
  }

  const cfg = loadConfig();
  const audiences: Record<string, { eligible: number } | null> = {};
  for (const kind of KINDS) {
    const { data, error } = await admin.rpc("email_audience_stats", { p_kind: kind, p_dedupe_key: "none" });
    audiences[kind] = error ? null : { eligible: Number((data as Array<{ eligible: number }>)?.[0]?.eligible ?? 0) };
  }

  let sample: { subject: string; html: string; text: string } | undefined;
  const wanted = body.preview;
  if (wanted && (["announcement", "reminder", "digest", "openings", "saved_alert", "verification", "password_reset"] as string[]).includes(wanted)) {
    const kind = wanted as EmailKind;
    const c = composeEmail(cfg, { kind, to: "sample@example.com", template: sampleTemplate(kind, cfg.siteUrl), preview: true });
    sample = { subject: c.rendered.subject, html: c.rendered.html, text: c.rendered.text };
  }

  // Delivery: what went out, what came back. Missing RPCs (migration not applied yet) give null, not an error.
  let delivery: Record<string, unknown> | null = null;
  const [summary, problems] = await Promise.all([admin.rpc("email_delivery_summary", { p_days: 30 }), admin.rpc("email_problem_list", { p_limit: 50 })]);
  if (!summary.error && !problems.error) {
    delivery = {
      budget: await dailyBudget(admin),
      webhook: Boolean(Deno.env.get("RESEND_WEBHOOK_SECRET")),
      campaigns: summary.data ?? [],
      problems: problems.data ?? [],
    };
  }

  return json({ status: emailStatus(cfg), audiences, sample, delivery }, 200, cors);
});
