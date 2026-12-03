/** Helpers for one-time email tokens (password reset, email verification). */

/** Lowercase hex sha256. Tokens are stored hashed; the raw value only ever travels in the emailed link. */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Best available client address for rate limiting. Prefer the edge-set header, then the LAST
 * x-forwarded-for hop (appended by the proxy; the first hop is client-forgeable).
 */
export function clientIpFrom(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const hops = xff.split(",").map((h) => h.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return "unknown";
}
