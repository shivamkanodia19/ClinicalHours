/**
 * Click tracking for campaign and alert mail. Pure TypeScript (WebCrypto only), so vitest can import it.
 *
 * Each tracked link points at the email-click edge function with the email's key (kind, user, dedupe key),
 * the real target and a short HMAC, so nobody can forge clicks or use it as an open redirect.
 * The HMAC key is derived from the service role key, which only the edge functions hold.
 * Unsubscribe and preference links are never wrapped. Account mail (verification, reset) is never tracked.
 */

export const CLICK_PATH = "/functions/v1/email-click";
const KEY_LABEL = "email-click-v1";

/** Links we never wrap: unsubscribing and email settings must work without us in the middle. */
const SKIP = /unsubscribe|[?&]tab=notifications|[?&]alerts=off/i;

export interface ClickParams {
  /** email kind */
  k: string;
  /** user id */
  u: string;
  /** dedupe key */
  d: string;
  /** real target */
  to: string;
}

export function shouldTrack(url: string): boolean {
  if (SKIP.test(url)) return false;
  try {
    const p = new URL(url).protocol;
    return p === "https:" || p === "http:";
  } catch {
    return false;
  }
}

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(key: Uint8Array, msg: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", key as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}

/** The signing key: HMAC(root, label), so the root secret itself never signs anything. null without a root. */
export async function clickKey(root: string | null | undefined): Promise<Uint8Array | null> {
  if (!root) return null;
  return hmac(enc.encode(root), KEY_LABEL);
}

export async function clickSig(key: Uint8Array, p: ClickParams): Promise<string> {
  return b64url((await hmac(key, [p.k, p.u, p.d, p.to].join("\n"))).slice(0, 16));
}

export async function verifyClick(key: Uint8Array, p: ClickParams, sig: string): Promise<boolean> {
  const want = await clickSig(key, p);
  let diff = want.length ^ sig.length;
  for (let i = 0; i < Math.max(want.length, sig.length); i++) diff |= (want.charCodeAt(i) || 0) ^ (sig.charCodeAt(i) || 0);
  return diff === 0;
}

export async function clickUrl(supabaseUrl: string, key: Uint8Array, p: ClickParams): Promise<string> {
  const q = new URLSearchParams({ k: p.k, u: p.u, d: p.d, to: p.to, s: await clickSig(key, p) });
  return `${supabaseUrl}${CLICK_PATH}?${q.toString()}`;
}

const unescapeAttr = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Rewrites every trackable href="..." in the HTML through wrap(url). Other links stay as they are. */
export async function trackLinks(html: string, wrap: (url: string) => Promise<string>): Promise<string> {
  const urls = new Set<string>();
  for (const m of html.matchAll(/href="([^"]*)"/g)) {
    const url = unescapeAttr(m[1]);
    if (shouldTrack(url)) urls.add(url);
  }
  const map = new Map<string, string>();
  for (const url of urls) map.set(url, await wrap(url));
  return html.replace(/href="([^"]*)"/g, (whole, raw: string) => {
    const to = map.get(unescapeAttr(raw));
    return to ? `href="${escapeAttr(to)}"` : whole;
  });
}

/** Our own site: these get utm tags on the way through, and are the only safe place to send a bad link. */
export function isSiteUrl(url: string, siteUrl: string): boolean {
  try {
    const h = new URL(url).hostname.replace(/^www\./, "");
    return h === new URL(siteUrl).hostname.replace(/^www\./, "");
  } catch {
    return false;
  }
}

/** Adds utm_source/medium=email and utm_campaign=<kind> to links into the site, so site analytics can see the visit came from email. */
export function withUtm(url: string, kind: string, siteUrl: string): string {
  if (!isSiteUrl(url, siteUrl)) return url;
  const u = new URL(url);
  if (!u.searchParams.has("utm_source")) {
    u.searchParams.set("utm_source", "email");
    u.searchParams.set("utm_medium", "email");
    u.searchParams.set("utm_campaign", kind.slice(0, 40));
  }
  return u.toString();
}

/** Mail scanners (Outlook Safe Links, Proofpoint, Mimecast, ...) open links before the person does. */
export function looksLikeScanner(userAgent: string | null, method: string): boolean {
  if (method === "HEAD") return true;
  const ua = (userAgent ?? "").trim();
  if (!ua) return true;
  return /bot|crawl|spider|preview|scan|safelinks|proofpoint|mimecast|barracuda|urldefense|python|curl|wget|go-http|java\/|headless/i.test(ua);
}
