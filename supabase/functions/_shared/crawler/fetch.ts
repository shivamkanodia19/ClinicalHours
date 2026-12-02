// GENERATED COPY of crawler/src/fetch.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
import { Buffer } from "node:buffer";
// Polite fetch layer: robots.txt, per-host serialization + gap, global concurrency cap, conditional GET,
// manual redirects (each hop re-checked), body cap, circuit breaker. Never spoofs a browser UA, never bypasses a WAF.
import {
  BLOCK_DAYS, FETCH_TIMEOUT_MS, MAX_BODY_BYTES, MAX_CONCURRENCY, MIN_GAP_MS, USER_AGENT,
} from "./types.ts";
import { RobotsCache, type RobotsRules } from "./robots.ts";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** True for loopback, private, link-local, CGNAT, multicast, metadata and other non-public addresses. */
export function isPrivateAddress(addr: string): boolean {
  let a = addr.toLowerCase().replace(/^\[|\]$/g, "");
  const mapped = a.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) a = mapped[1];
  if (isIP(a) === 4) {
    const [p, q] = a.split(".").map(Number);
    return p === 0 || p === 10 || p === 127 || p >= 224 || (p === 100 && q >= 64 && q <= 127) ||
      (p === 169 && q === 254) || (p === 172 && q >= 16 && q <= 31) || (p === 192 && (q === 168 || q === 0)) ||
      (p === 198 && (q === 18 || q === 19));
  }
  if (isIP(a) === 6) return a === "::" || a === "::1" || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || a.startsWith("ff");
  return false;
}

/** Static check on the hostname alone (no DNS). */
export function isNonPublicHostname(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (!h || h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".lan")) return true;
  if (isIP(h.replace(/^\[|\]$/g, "")) !== 0) return isPrivateAddress(h);
  // Numeric/hex shorthand like 2130706433 or 0x7f.1 that URL() may keep.
  if (/^[0-9x.]+$/i.test(h) && /\d/.test(h)) return true;
  return false;
}

async function resolvesToPrivate(host: string): Promise<boolean> {
  if (isIP(host.replace(/^\[|\]$/g, "")) !== 0) return false; // already judged statically
  try {
    const addrs = await lookup(host, { all: true });
    return addrs.some((x) => isPrivateAddress(x.address));
  } catch { return false; } // unresolvable: the fetch itself will fail
}

export interface FetcherOpts {
  userAgent?: string;
  minGapMs?: number;
  maxConcurrency?: number;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  fetchImpl?: typeof fetch;
  /** Tests only: allow loopback/private hosts (local fixture servers). Never set in production. */
  allowPrivateHosts?: boolean;
}

export type Outcome = "ok" | "not_modified" | "robots" | "blocked" | "error" | "http_error" | "not_html";

export interface FetchResult {
  outcome: Outcome;
  url: string;
  finalUrl: string;
  status: number | null;
  etag: string | null;
  lastModified: string | null;
  contentType: string | null;
  body: string | null;
  error?: string;
  durationMs: number;
}

export interface HostSnapshot {
  host: string;
  robotsTxt: string | null;
  robotsFetchedAt: Date | null;
  crawlDelayS: number | null;
  disallowAll: boolean;
  failures: number;
  blockedUntil: Date | null;
  blockReason: string | null;
}

interface HostState { failures: number; blockedUntil: number | null; blockReason: string | null }

class Semaphore {
  private waiters: (() => void)[] = [];
  private free: number;
  constructor(n: number) { this.free = n; }
  async acquire(): Promise<void> {
    if (this.free > 0) { this.free--; return; }
    await new Promise<void>((r) => this.waiters.push(r));
  }
  release(): void {
    const w = this.waiters.shift();
    if (w) w(); else this.free++;
  }
}

export interface GetOpts {
  etag?: string | null;
  lastModified?: string | null;
  /** 'html' (default) or 'xml' for sitemaps. */
  accept?: "html" | "xml";
  method?: "GET" | "HEAD";
}

export class Fetcher {
  readonly userAgent: string;
  private minGap: number;
  private timeoutMs: number;
  private maxBytes: number;
  private maxRedirects: number;
  private now: () => number;
  private sleep: (ms: number) => Promise<void>;
  private fetchImpl: typeof fetch;
  private checkDns: boolean;
  private allowPrivate: boolean;
  private sem: Semaphore;
  private chain = new Map<string, Promise<void>>();
  private nextAt = new Map<string, number>();
  private state = new Map<string, HostState>();
  private robots: RobotsCache;
  private robotsHostRules = new Map<string, RobotsRules>();
  requestCount = 0;

  constructor(o: FetcherOpts = {}) {
    this.userAgent = o.userAgent ?? USER_AGENT;
    this.minGap = o.minGapMs ?? MIN_GAP_MS;
    this.timeoutMs = o.timeoutMs ?? FETCH_TIMEOUT_MS;
    this.maxBytes = o.maxBytes ?? MAX_BODY_BYTES;
    this.maxRedirects = o.maxRedirects ?? 5;
    this.now = o.now ?? Date.now;
    this.sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.fetchImpl = o.fetchImpl ?? fetch;
    this.allowPrivate = o.allowPrivateHosts === true;
    this.checkDns = !o.fetchImpl; // injected fetchers (tests) never touch DNS
    this.sem = new Semaphore(o.maxConcurrency ?? MAX_CONCURRENCY);
    this.robots = new RobotsCache(async (url) => {
      let cur = url;
      for (let hop = 0; hop < 5; hop++) {   // RFC 9309: follow at least 5 redirects for robots.txt
        const r = await this.request(cur, { accept: "xml" }, true);
        if (r.error === "redirect" && r.status !== null) { cur = new URL(r.finalUrl, cur).toString(); continue; }
        return { status: r.outcome === "blocked" ? null : r.status, body: r.body };
      }
      return { status: null, body: null };
    }, this.now);
  }

  // ------------------------------------------------------------ host state (persisted by run.ts)
  seedHost(h: HostSnapshot, rules: RobotsRules | null): void {
    this.state.set(h.host, {
      failures: h.failures, blockedUntil: h.blockedUntil ? h.blockedUntil.getTime() : null, blockReason: h.blockReason,
    });
    if (rules && h.robotsFetchedAt) {
      const origin = `https://${h.host}`;
      this.robots.seed(origin, rules, h.robotsFetchedAt.getTime());
      this.robotsHostRules.set(h.host, rules);
    }
  }

  snapshot(host: string): HostSnapshot {
    const st = this.state.get(host) ?? { failures: 0, blockedUntil: null, blockReason: null };
    const rules = this.robotsHostRules.get(host);
    const fetchedAt = this.robots.peek(`https://${host}`) ?? this.robots.peek(`http://${host}`);
    return {
      host,
      robotsTxt: rules?.text ?? null,
      robotsFetchedAt: fetchedAt ? new Date(fetchedAt.fetchedAt) : null,
      crawlDelayS: rules?.crawlDelayS ?? null,
      disallowAll: rules?.disallowAll ?? false,
      failures: st.failures,
      blockedUntil: st.blockedUntil ? new Date(st.blockedUntil) : null,
      blockReason: st.blockReason,
    };
  }

  isBlocked(host: string): boolean {
    const st = this.state.get(host);
    return !!st?.blockedUntil && st.blockedUntil > this.now();
  }

  async sitemapsFor(url: string): Promise<string[]> {
    const u = new URL(url);
    return (await this.robots.get(u.origin)).sitemaps;
  }

  // ------------------------------------------------------------ public API
  get(url: string, opts: GetOpts = {}): Promise<FetchResult> { return this.fetchFollow(url, { ...opts, method: "GET" }); }
  head(url: string): Promise<FetchResult> { return this.fetchFollow(url, { method: "HEAD" }); }

  // ------------------------------------------------------------ internals
  private gapFor(host: string): number {
    const rules = this.robotsHostRules.get(host);
    const base = Math.max(this.minGap, (rules?.crawlDelayS ?? 0) * 1000);
    const fails = this.state.get(host)?.failures ?? 0;
    return Math.min(base * 2 ** Math.min(fails, 5), Math.max(base, 120_000));
  }

  private async withHost<T>(host: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.chain.get(host) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((r) => { release = r; });
    this.chain.set(host, prev.then(() => mine));
    await prev;
    try {
      const wait = (this.nextAt.get(host) ?? 0) - this.now();
      if (wait > 0) await this.sleep(wait);
      await this.sem.acquire();
      try { return await fn(); }
      finally { this.sem.release(); this.nextAt.set(host, this.now() + this.gapFor(host)); }
    } finally { release(); }
  }

  private noteResult(host: string, status: number | null, networkError: boolean): void {
    const st = this.state.get(host) ?? { failures: 0, blockedUntil: null, blockReason: null };
    const bad = networkError || status === 403 || status === 429 || (status !== null && status >= 500);
    if (!bad) { st.failures = 0; this.state.set(host, st); return; }
    st.failures++;
    if (st.failures >= 3) {
      st.blockedUntil = this.now() + BLOCK_DAYS * 86_400_000;
      st.blockReason = networkError ? "network" : status === 403 ? "403" : status === 429 ? "429" : "5xx";
    }
    this.state.set(host, st);
  }

  /** One HTTP request (no redirects, no robots check on the page; the caller does that). */
  private async request(url: string, opts: GetOpts, isRobots = false): Promise<FetchResult> {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    const started = this.now();
    const blank = (outcome: Outcome, extra: Partial<FetchResult> = {}): FetchResult => ({
      outcome, url, finalUrl: url, status: null, etag: null, lastModified: null, contentType: null, body: null,
      durationMs: this.now() - started, ...extra,
    });
    if (this.isBlocked(host)) return blank("blocked", { error: this.state.get(host)?.blockReason ?? "blocked" });
    // SSRF guard: applies to pages, robots.txt, sitemaps and every redirect hop (all go through request()).
    if (!this.allowPrivate && (isNonPublicHostname(host) || (this.checkDns && await resolvesToPrivate(host)))) {
      return blank("blocked", { error: "non_public_host" });
    }

    return this.withHost(host, async () => {
      this.requestCount++;
      const headers: Record<string, string> = {
        "User-Agent": this.userAgent,
        Accept: opts.accept === "xml"
          ? "application/xml,text/xml,text/plain;q=0.9,*/*;q=0.1"
          : "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
      };
      if (opts.etag) headers["If-None-Match"] = opts.etag;
      if (opts.lastModified) headers["If-Modified-Since"] = opts.lastModified;
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          method: opts.method ?? "GET", headers, redirect: "manual", signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (e) {
        this.noteResult(host, null, true);
        return blank("error", { error: (e as Error).name === "TimeoutError" ? "timeout" : String((e as Error).message ?? e) });
      }
      this.noteResult(host, res.status, false);
      const base = {
        status: res.status,
        etag: res.headers.get("etag"),
        lastModified: res.headers.get("last-modified"),
        contentType: res.headers.get("content-type"),
        durationMs: 0,
      };
      if (res.status === 304) { await res.body?.cancel(); return blank("not_modified", { ...base, durationMs: this.now() - started }); }
      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel();
        return blank("ok", { ...base, durationMs: this.now() - started, finalUrl: res.headers.get("location") ?? url, error: "redirect" });
      }
      if (res.status >= 400) { await res.body?.cancel(); return blank("http_error", { ...base, durationMs: this.now() - started, error: `http_${res.status}` }); }
      if (opts.method === "HEAD") { await res.body?.cancel(); return blank("ok", { ...base, durationMs: this.now() - started }); }

      const ct = (base.contentType ?? "").toLowerCase();
      const okType = opts.accept === "xml" || isRobots
        ? /xml|text\/plain|text\/html/.test(ct) || ct === ""
        : /text\/html|application\/xhtml/.test(ct) || ct === "";
      if (!okType) { await res.body?.cancel(); return blank("not_html", { ...base, durationMs: this.now() - started }); }
      try {
        const body = await readCapped(res, this.maxBytes);
        return blank("ok", { ...base, body, durationMs: this.now() - started });
      } catch (e) {
        return blank("error", { ...base, error: `body:${(e as Error).message}`, durationMs: this.now() - started });
      }
    });
  }

  private async fetchFollow(url: string, opts: GetOpts): Promise<FetchResult> {
    let current = url;
    let last: FetchResult | null = null;
    for (let hop = 0; hop <= this.maxRedirects; hop++) {
      let u: URL;
      try { u = new URL(current); } catch { return this.fail(url, current, "bad_url"); }
      if (u.protocol !== "http:" && u.protocol !== "https:") return this.fail(url, current, "bad_scheme");
      const host = u.hostname.toLowerCase();
      if (this.isBlocked(host)) return this.fail(url, current, this.state.get(host)?.blockReason ?? "blocked", "blocked");

      const rules = await this.robots.get(u.origin);
      this.robotsHostRules.set(host, rules);
      if (!rules.allowed(current)) return this.fail(url, current, `robots:${rules.reason}`, "robots");

      last = await this.request(current, hop === 0 ? opts : { ...opts, etag: null, lastModified: null });
      if (last.error === "redirect" && last.status !== null) {
        try { current = new URL(last.finalUrl, current).toString(); } catch { return this.fail(url, current, "bad_redirect"); }
        continue;
      }
      return { ...last, url, finalUrl: current };
    }
    return this.fail(url, current, "too_many_redirects");
  }

  private fail(url: string, finalUrl: string, error: string, outcome: Outcome = "error"): FetchResult {
    return { outcome, url, finalUrl, status: null, etag: null, lastModified: null, contentType: null, body: null, error, durationMs: 0 };
  }
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      chunks.push(value.subarray(0, value.byteLength - (total - maxBytes)));
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
}
