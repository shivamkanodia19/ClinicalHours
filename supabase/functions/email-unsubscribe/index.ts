import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { adminClient } from "../_shared/email/server.ts";
import { isUuid } from "../_shared/email/links.ts";

/**
 * Public one-click unsubscribe (RFC 8058), no login. verify_jwt = false in supabase/config.toml.
 *
 *   POST ?token=<uuid>   body "List-Unsubscribe=One-Click": unsubscribes that account from all email.
 *                        This is what Gmail/Yahoo/Apple Mail call when someone taps "Unsubscribe" in the inbox.
 *                        It answers 200 directly (RFC 8058 forbids redirecting the POST) and needs no cookies.
 *   GET  ?token=<uuid>   redirects to the confirmation page on the site (Supabase serves function HTML as plain
 *                        text, so the page lives in the app). Never unsubscribes on GET: link scanners open links.
 *
 * The token is the opaque uuid in public.email_unsubscribe_tokens, unguessable and per user.
 */

const SITE = (Deno.env.get("EMAIL_SITE_URL") ?? "https://www.clinicalhours.org").replace(/\/+$/, "");
const text = (body: string, status: number) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

serve(async (req: Request): Promise<Response> => {
  const token = new URL(req.url).searchParams.get("token") ?? "";

  if (req.method === "GET" || req.method === "HEAD") {
    const target = isUuid(token) ? `${SITE}/unsubscribe?token=${encodeURIComponent(token)}` : `${SITE}/unsubscribe`;
    return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store" } });
  }
  if (req.method !== "POST") return text("Method not allowed", 405);
  if (!isUuid(token)) return text("Invalid link", 400);

  // RFC 8058: the body carries the one pair from the List-Unsubscribe-Post header. Require it so stray POSTs do nothing.
  const raw = await req.text().catch(() => "");
  if (!/List-Unsubscribe\s*=\s*One-Click/i.test(raw)) return text("Invalid request", 400);

  const { data, error } = await adminClient().rpc("email_unsubscribe", { p_token: token });
  if (error) {
    console.error("[email-unsubscribe] rpc failed", error.message);
    return text("Something went wrong. Please try again.", 500);
  }
  // Same answer whether or not the token matched, so tokens cannot be probed.
  void data;
  return text("You have been unsubscribed.", 200);
});
