import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { getCorsHeaders } from "../_shared/auth.ts";
import { composeEmail } from "../_shared/email/compose.ts";
import { emailStatus } from "../_shared/email/config.ts";
import { adminClient, json, loadConfig, requireAdmin } from "../_shared/email/server.ts";
import {
  announcementBackOnline,
  openingsEmail,
  reminderEmail,
  verificationEmail,
  weeklyDigest,
  type Template,
} from "../_shared/email/templates.ts";
import type { EmailKind } from "../_shared/email/types.ts";

/**
 * Admin-only. Tells the Email admin card whether email is set up (booleans only, never the key),
 * how many people each kind of email would reach, and renders sample HTML for the template previews.
 *   POST {}                      -> { status, audiences }
 *   POST { preview: "<kind>" }   -> also { sample: { subject, html, text } }
 * Sends nothing.
 */

const KINDS: Array<Exclude<EmailKind, "verification">> = ["announcement", "reminder", "digest", "openings"];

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
    case "verification":
      return verificationEmail("Alex", `${siteUrl}/verify-email?token=sample`);
    default:
      return announcementBackOnline("Alex", siteUrl);
  }
}

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: getCorsHeaders(req.headers.get("origin")) });
  const admin = adminClient();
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
  if (wanted && (["announcement", "reminder", "digest", "openings", "verification"] as string[]).includes(wanted)) {
    const kind = wanted as EmailKind;
    const c = composeEmail(cfg, { kind, to: "sample@example.com", template: sampleTemplate(kind, cfg.siteUrl), preview: true });
    sample = { subject: c.rendered.subject, html: c.rendered.html, text: c.rendered.text };
  }

  return json({ status: emailStatus(cfg), audiences, sample }, 200, cors);
});
