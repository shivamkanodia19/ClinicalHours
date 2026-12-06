import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { getCorsHeaders } from "../_shared/auth.ts";
import { composeEmail } from "../_shared/email/compose.ts";
import { adminClient, dailyBudget, json, loadConfig, requireAdmin, runJobs, type Job } from "../_shared/email/server.ts";
import { sendBatch } from "../_shared/email/send.ts";
import { announcementKey, firstNameOf, shortHash } from "../_shared/email/policy.ts";
import { announcementBackOnline, announcementCustom, BACK_ONLINE, type Template } from "../_shared/email/templates.ts";
import { emailStatus } from "../_shared/email/config.ts";

/**
 * Admin-only announcement sender (the "we're back" email, or a custom one).
 *
 *   POST { template?: "back_online" | "custom", subject?, body?,      custom text; {{first_name}} allowed
 *          button_label?, button_path?,   optional button to a path on the site (custom only)
 *          dry_run?: true,            counts + one rendered sample, sends NOTHING
 *          test_to?: true | "<your own email>",   sends one copy to the calling admin only
 *          limit?: number,            max recipients this call (default 100, max 500): use it to spread a send over days.
 *                                     Capped by today's budget (EMAIL_DAILY_LIMIT minus EMAIL_DAILY_RESERVE minus sent today).
 *          confirm?: "SEND" }         required for a real send
 *
 * Audience = public.email_audience_page('announcement', ...): verified, non-internal accounts with
 * announcements on and not unsubscribed. Re-running resumes: people already emailed are skipped (email_log).
 * Recipients can only ever be stored accounts or the calling admin: no open relay.
 */

const MAX_LIMIT = 500;

function templateFor(body: Record<string, unknown>, firstName: string, siteUrl: string): { t: Template; campaign: string } | { error: string } {
  if (body.template === "custom") {
    const subject = typeof body.subject === "string" ? body.subject.trim() : "";
    const text = typeof body.body === "string" ? body.body.trim() : "";
    if (!subject || !text) return { error: "Custom announcements need a subject and a body" };
    if (subject.length > 150 || text.length > 20_000) return { error: "Subject or body too long" };
    // Optional button: a short label and a path on our own site (never an outside link).
    let button: { label: string; path: string } | undefined;
    const label = typeof body.button_label === "string" ? body.button_label.trim() : "";
    const path = typeof body.button_path === "string" ? body.button_path.trim() : "";
    if (label || path) {
      if (!label || !path) return { error: "A button needs both a label and a link" };
      if (label.length > 40) return { error: "Button label too long (40 characters max)" };
      if (!/^\/(?!\/)[A-Za-z0-9\-._~/?=&%#]*$/.test(path) || path.length > 200) return { error: "Button link must be a path on the site, like /opportunities" };
      button = { label, path };
    }
    const key = subject + "\n" + text + (button ? `\n${button.label}\n${button.path}` : "");
    return { t: announcementCustom(firstName, subject, text, siteUrl, button), campaign: `custom-${shortHash(key)}` };
  }
  return { t: announcementBackOnline(firstName, siteUrl), campaign: BACK_ONLINE.slug };
}

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: getCorsHeaders(req.headers.get("origin")) });
  const admin = adminClient();
  const guard = await requireAdmin(req, admin);
  if ("response" in guard) return guard.response;
  const { caller, cors: corsHeaders } = guard;
  if (req.method !== "POST") return json({ error: "POST only" }, 405, corsHeaders);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400, corsHeaders);
  }

  const cfg = loadConfig();
  const status = emailStatus(cfg);
  const limit = Math.min(Math.max(Math.floor(Number(body.limit) || 100), 1), MAX_LIMIT);

  // ---- test: one copy to the calling admin, never anyone else
  if (body.test_to !== undefined && body.test_to !== false) {
    if (typeof body.test_to === "string" && body.test_to.trim().toLowerCase() !== (caller.email ?? "").toLowerCase()) {
      return json({ error: "test_to can only be your own address" }, 400, corsHeaders);
    }
    if (!caller.email) return json({ error: "Your account has no email address" }, 400, corsHeaders);
    if (!cfg.configured) return json({ ok: false, sent: 0, not_configured: true, status }, 200, corsHeaders);

    const { data: prof } = await admin.from("profiles").select("full_name").eq("id", caller.userId).maybeSingle();
    const { data: toks } = await admin.rpc("ensure_email_unsubscribe_tokens", { p_user_ids: [caller.userId] });
    const token = (toks as Array<{ r_token: string }> | null)?.[0]?.r_token;
    const picked = templateFor(body, firstNameOf(prof?.full_name), cfg.siteUrl);
    if ("error" in picked) return json({ error: picked.error }, 400, corsHeaders);
    const composed = composeEmail(cfg, { kind: "announcement", to: caller.email, template: picked.t, token, preview: true });
    composed.message.subject = `[TEST] ${composed.message.subject}`;
    composed.message.idempotencyKey = `test-${crypto.randomUUID()}`;
    const [r] = await sendBatch(cfg, [composed.message]);
    return json({ ok: r.ok, sent: r.ok ? 1 : 0, error: r.ok ? undefined : r.error, status }, 200, corsHeaders);
  }

  const picked = templateFor(body, "Alex", cfg.siteUrl);
  if ("error" in picked) return json({ error: picked.error }, 400, corsHeaders);
  const dedupeKey = announcementKey(picked.campaign);

  const { data: statsRows, error: statsErr } = await admin.rpc("email_audience_stats", { p_kind: "announcement", p_dedupe_key: dedupeKey });
  if (statsErr) {
    console.error("[send-announcement] stats failed", statsErr.message);
    return json({ error: "Could not load the audience (is the email migration applied?)" }, 500, corsHeaders);
  }
  const stats = (statsRows as Array<{ eligible: number; remaining: number }>)?.[0] ?? { eligible: 0, remaining: 0 };

  // Today's budget (the free plan allows 100 a day; some are kept back for password resets and confirmations).
  const budget = await dailyBudget(admin);
  const fitsToday = budget.left === null ? limit : Math.min(limit, budget.left);

  // ---- dry run: counts + a rendered sample, nothing sent
  if (body.dry_run === true) {
    const sample = composeEmail(cfg, { kind: "announcement", to: "sample@example.com", template: picked.t, preview: true });
    return json(
      {
        dry_run: true,
        campaign: dedupeKey,
        eligible: Number(stats.eligible),
        already_sent: Number(stats.eligible) - Number(stats.remaining),
        remaining: Number(stats.remaining),
        would_send_now: Math.min(fitsToday, Number(stats.remaining)),
        budget,
        status,
        sample: { subject: sample.rendered.subject, html: sample.rendered.html, text: sample.rendered.text },
        headers_preview: sample.message.headers ?? null,
      },
      200,
      corsHeaders,
    );
  }

  // ---- real send
  if (body.confirm !== "SEND") return json({ error: 'Add confirm: "SEND" to send for real' }, 400, corsHeaders);
  if (!cfg.configured) return json({ ok: false, sent: 0, not_configured: true, status }, 200, corsHeaders);

  // Without today's count there is no way to stay inside the daily limit, so nothing goes out.
  if (budget.left === null) return json({ error: "Could not read today's send count. Nothing was sent. Try again in a minute." }, 503, corsHeaders);
  if (fitsToday === 0) {
    return json(
      {
        ok: true, campaign: dedupeKey, sent: 0, failed: 0, skipped: 0, deferred: Number(stats.remaining), notConfigured: false,
        errors: [`Daily limit reached (${budget.sentToday} sent today, ${budget.reserve} kept for password resets). Send the rest tomorrow.`],
        remaining_after: Number(stats.remaining), budget, status,
      },
      200,
      corsHeaders,
    );
  }

  const { data: page, error: pageErr } = await admin.rpc("email_audience_page", { p_kind: "announcement", p_dedupe_key: dedupeKey, p_limit: fitsToday });
  if (pageErr) {
    console.error("[send-announcement] audience failed", pageErr.message);
    return json({ error: "Could not load recipients" }, 500, corsHeaders);
  }
  const rows = (page ?? []) as Array<{ user_id: string; email: string; full_name: string | null; token: string }>;
  const jobs: Job[] = rows.map((r) => {
    const t = templateFor(body, firstNameOf(r.full_name), cfg.siteUrl);
    if ("error" in t) throw new Error(t.error);
    return { userId: r.user_id, kind: "announcement", dedupeKey, input: { to: r.email, template: t.t, token: r.token } };
  });
  const result = await runJobs(admin, cfg, jobs);
  console.log(`[send-announcement] ${dedupeKey}: sent ${result.sent}, failed ${result.failed}, skipped ${result.skipped}, deferred ${result.deferred}`);
  return json(
    { ok: true, campaign: dedupeKey, ...result, remaining_after: Math.max(0, Number(stats.remaining) - result.sent), budget, status },
    200,
    corsHeaders,
  );
});
