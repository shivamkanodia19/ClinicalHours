import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { clickKey, isSiteUrl, looksLikeScanner, verifyClick, withUtm } from "../_shared/email/clicks.ts";
import { isUuid } from "../_shared/email/links.ts";
import { safeUrl } from "../_shared/email/layout.ts";
import { adminClient, loadConfig } from "../_shared/email/server.ts";

/**
 * Tracked links in campaign and alert mail land here (see _shared/email/clicks.ts).
 *   GET ?k=<kind>&u=<user id>&d=<dedupe key>&to=<target>&s=<signature>
 * Checks the signature, records the click (scanner clicks are marked, not counted), and redirects to the
 * target, adding utm tags when it is our own site. A bad or old link still redirects, but only into the
 * site, so this can never be used as an open redirect. Never shows an error page.
 */

const KINDS = ["announcement", "reminder", "digest", "openings", "saved_alert"];

function go(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "no-store" } });
}

serve(async (req: Request): Promise<Response> => {
  const cfg = loadConfig();
  const home = `${cfg.siteUrl}/`;
  if (req.method !== "GET" && req.method !== "HEAD") return go(home);

  const q = new URL(req.url).searchParams;
  const p = { k: q.get("k") ?? "", u: q.get("u") ?? "", d: q.get("d") ?? "", to: q.get("to") ?? "" };
  const sig = q.get("s") ?? "";
  const target = safeUrl(p.to);
  if (!target) return go(home);

  let valid = false;
  if (KINDS.includes(p.k) && isUuid(p.u) && p.d && p.d.length <= 200 && sig.length <= 40) {
    const key = await clickKey(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
    valid = key ? await verifyClick(key, p, sig) : false;
  }
  if (!valid) return go(isSiteUrl(target, cfg.siteUrl) ? target : home);

  const work = adminClient()
    .rpc("email_record_click", {
      p_user_id: p.u,
      p_kind: p.k,
      p_dedupe_key: p.d,
      p_url: p.to,
      p_bot: looksLikeScanner(req.headers.get("user-agent"), req.method),
    })
    .then(({ error }: { error: { message: string } | null }) => {
      if (error) console.error("[email-click] record failed", error.message);
    })
    .catch(() => console.error("[email-click] record failed"));
  const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(work);
  else await work;

  return go(withUtm(target, p.k, cfg.siteUrl));
});
