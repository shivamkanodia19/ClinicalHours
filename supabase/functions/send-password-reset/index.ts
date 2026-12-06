import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { validateOrigin, getCorsHeaders } from "../_shared/auth.ts";
import { reserveRateLimit } from "../_shared/rate-limit.ts";
import { clientIpFrom, sha256Hex } from "../_shared/tokens.ts";
import { composeEmail } from "../_shared/email/compose.ts";
import { adminClient, loadConfig, logTransactional } from "../_shared/email/server.ts";
import { sendEmail } from "../_shared/email/send.ts";
import { passwordResetEmail } from "../_shared/email/templates.ts";

/**
 * Sends a password reset link. Public (the person cannot sign in), so:
 *   - the answer is the same whether or not the address has an account
 *   - limits: 3 per address and 20 per source IP per hour, 40 reset emails a day in total (shared DB limiter)
 *   - only a hash of the token is stored; the link works once, for 1 hour
 *   - no address, token or key is ever logged
 * The mail uses the shared layout and is logged in email_log (kind password_reset), so it gets a delivery status.
 */

const MIN_RESPONSE_TIME_MS = 400;
/** Most reset emails in one UTC day, across everyone. Keeps a flood of requests from using up the day's mail. */
const DAILY_RESET_CAP = 40;
const SAME_ANSWER = { success: true, message: "If an account exists, a reset email will be sent" };

type Admin = ReturnType<typeof adminClient>;
type Cfg = ReturnType<typeof loadConfig>;

/** Looks the account up and, when there is one, stores a token hash and sends the link. */
async function deliver(admin: Admin, cfg: Cfg, email: string): Promise<void> {
  // Direct lookup by address (service role only).
  const { data: found, error: lookupErr } = await admin.rpc("auth_user_id_by_email", { p_email: email });
  if (lookupErr) return console.error("[send-password-reset] lookup failed", lookupErr.message);
  const userId = typeof found === "string" && found ? found : null;
  if (!userId) return;

  const day = new Date().toISOString().slice(0, 10);
  const cap = await reserveRateLimit(admin, `pwreset:day:${day}`, DAILY_RESET_CAP, 86400);
  if (!cap.allowed) return console.error("[send-password-reset] daily reset cap reached");

  const token = crypto.randomUUID() + "-" + crypto.randomUUID();
  await admin.from("password_reset_tokens").delete().eq("user_id", userId);
  const { error: insertError } = await admin.from("password_reset_tokens").insert({
    user_id: userId,
    email,
    token: await sha256Hex(token), // only the hash is stored; the raw token lives in the emailed link
    expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  });
  if (insertError) return console.error("[send-password-reset] token insert failed", insertError.message);

  // Always the production site, whatever origin asked.
  const composed = composeEmail(cfg, {
    kind: "password_reset",
    to: email,
    template: passwordResetEmail(`${cfg.siteUrl}/reset-password?token=${token}`),
  });
  const sent = await sendEmail(cfg, composed.message);
  if (!sent.ok) return console.error("[send-password-reset] send failed:", sent.error);
  await logTransactional(admin, userId, "password_reset", composed.rendered.subject, sent.id);
}

serve(async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req.headers.get("origin"));
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...corsHeaders } });

  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const originValidation = validateOrigin(req, { requireOrigin: true });
  if (!originValidation.valid) return reply({ error: "Invalid origin" }, 403);

  const started = Date.now();
  /** Found and not-found answers take about the same time. */
  const settle = async () => {
    const elapsed = Date.now() - started;
    if (elapsed < MIN_RESPONSE_TIME_MS) await new Promise((r) => setTimeout(r, MIN_RESPONSE_TIME_MS - elapsed));
  };

  try {
    const { email: rawEmail } = (await req.json()) as { email?: unknown };
    const email = typeof rawEmail === "string" ? rawEmail.trim() : "";
    if (!email) return reply({ error: "Email is required" }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return reply({ error: "Invalid email format" }, 400);

    // Sending is off for everyone: say so before any account lookup. The answer does not depend on the address.
    const cfg = loadConfig();
    if (!cfg.configured) {
      console.error("[send-password-reset] email is not configured");
      return reply({ success: false, configured: false, message: "Password reset email is unavailable right now" });
    }

    const admin = adminClient();
    const emailKey = await sha256Hex(email.toLowerCase());
    const [byEmail, byIp] = await Promise.all([
      reserveRateLimit(admin, `pwreset:email:${emailKey}`, 3, 3600),
      reserveRateLimit(admin, `pwreset:ip:${clientIpFrom(req)}`, 20, 3600),
    ]);
    if (!byEmail.allowed || !byIp.allowed) {
      await settle();
      return reply(SAME_ANSWER);
    }

    // The lookup and the send run after the answer goes out, so found, not-found and failed all look
    // the same from outside: same body, same status, same timing.
    const work = deliver(admin, cfg, email).catch((err) =>
      console.error("[send-password-reset] error:", err instanceof Error ? err.message : "unknown"));
    const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(work);
    else await work;

    await settle();
    return reply(SAME_ANSWER);
  } catch (error) {
    console.error("[send-password-reset] error:", error instanceof Error ? error.message : "unknown");
    return reply({ error: "An error occurred processing your request" }, 500);
  }
});
