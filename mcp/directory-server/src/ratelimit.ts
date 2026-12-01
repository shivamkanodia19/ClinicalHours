// Per-IP fixed-window limiter, per server instance. It is a backstop: the authoritative limit is the
// Vercel WAF rule (120 req/min/IP). Memory is bounded (oldest IPs are evicted first).
export class RateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  constructor(private limit = 120, private windowMs = 60_000, private maxKeys = 10_000) {}

  check(key: string, now: number): { ok: true } | { ok: false; retryAfterSeconds: number } {
    let h = this.hits.get(key);
    if (!h || h.resetAt <= now) {
      h = { count: 0, resetAt: now + this.windowMs };
      this.hits.delete(key);
      this.hits.set(key, h);
      if (this.hits.size > this.maxKeys) this.sweep(now);
    }
    h.count += 1;
    if (h.count > this.limit) return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((h.resetAt - now) / 1000)) };
    return { ok: true };
  }

  private sweep(now: number) {
    for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
    while (this.hits.size > this.maxKeys) {
      const oldest = this.hits.keys().next().value;
      if (oldest === undefined) break;
      this.hits.delete(oldest);
    }
  }
}

export function clientIp(req: Request | undefined): string {
  if (!req) return "unknown";
  const h = req.headers;
  const raw = h.get("x-vercel-forwarded-for") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for") ?? "";
  const first = raw.split(",")[0]?.trim() ?? "";
  return first && first.length <= 64 ? first : "unknown";
}
