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

/** IPv4 (4 octets): this-network, private, loopback, link-local/metadata, CGNAT, benchmarking, documentation, multicast and reserved. */
function isPrivateV4(o: number[]): boolean {
  const [p, q] = o;
  return p === 0 || p === 10 || p === 127 || p >= 224 || (p === 100 && q >= 64 && q <= 127) ||
    (p === 169 && q === 254) || (p === 172 && q >= 16 && q <= 31) || (p === 192 && (q === 168 || q === 0 || (q === 88 && o[2] === 99))) ||
    (p === 198 && (q === 18 || q === 19 || (q === 51 && o[2] === 100))) || (p === 203 && q === 0 && o[2] === 113);
}

/** IPv6 text to 16 bytes (handles "::", an embedded dotted IPv4 tail and a %zone). Null when it is not an IPv6 address. */
export function parseIPv6(input: string): number[] | null {
  let s = input.toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  let tail: number[] | null = null;
  const v4 = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    tail = v4[1].split(".").map(Number);
    if (tail.some((n) => n > 255)) return null;
    s = `${s.slice(0, -v4[1].length)}0:0`;
  }
  const parts = s.split("::");
  if (parts.length > 2) return null;
  const groups = (x: string) => (x === "" ? [] : x.split(":"));
  const head = groups(parts[0]);
  const rest = parts.length === 2 ? groups(parts[1]) : [];
  const fill = 8 - head.length - rest.length;
  if (parts.length === 1 ? fill !== 0 : fill < 1) return null;
  const all = [...head, ...Array<string>(fill).fill("0"), ...rest];
  const bytes: number[] = [];
  for (const g of all) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    const n = parseInt(g, 16);
    bytes.push(n >> 8, n & 255);
  }
  if (tail) bytes.splice(12, 4, ...tail);
  return bytes;
}

function isPrivateV6(b: number[]): boolean {
  const zero = (from: number, to: number) => b.slice(from, to).every((x) => x === 0);
  if (zero(0, 12)) return true;                                                  // ::/96: unspecified, loopback, IPv4-compatible
  if (zero(0, 10) && b[10] === 0xff && b[11] === 0xff) return isPrivateV4(b.slice(12)); // ::ffff:0:0/96 IPv4-mapped
  if (b[0] === 0 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) {          // 64:ff9b::/96 NAT64 (the 64:ff9b:1::/48 local-use block is private)
    return zero(4, 12) ? isPrivateV4(b.slice(12)) : true;
  }
  if (b[0] === 0x20 && b[1] === 0x02) return isPrivateV4(b.slice(2, 6));         // 2002::/16 6to4
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0 && b[3] === 0) return true;   // 2001::/32 Teredo
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8) return true; // 2001:db8::/32 documentation
  if (b[0] === 0x01 && b[1] === 0 && zero(2, 8)) return true;                    // 100::/64 discard-only
  if ((b[0] & 0xfe) === 0xfc) return true;                                       // fc00::/7 unique local
  if (b[0] === 0xfe && b[1] >= 0x80) return true;                                // fe80::/10 link-local and fec0::/10 site-local
  if (b[0] === 0xff) return true;                                                // ff00::/8 multicast
  return false;
}

/** True for loopback, private, link-local, CGNAT, multicast, metadata and other non-public addresses, including IPv4 hidden inside IPv6. */
export function isPrivateAddress(addr: string): boolean {
  const a = addr.toLowerCase().replace(/^\[|\]$/g, "");
  if (isIP(a) === 4) return isPrivateV4(a.split(".").map(Number));
  if (isIP(a) === 6 || a.includes(":")) {
    const b = parseIPv6(a);
    return b === null ? true : isPrivateV6(b); // an address we cannot parse is not trusted
  }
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

export type Resolver = (host: string) => Promise<string[]>;
const defaultResolver: Resolver = async (host) => (await lookup(host, { all: true })).map((x) => x.address);

/** Every address the host resolves to (empty when it does not resolve: the fetch itself will fail). IP literals were judged statically. */
async function resolveAll(host: string, resolver: Resolver): Promise<string[]> {
  if (isIP(host.replace(/^\[|\]$/g, "")) !== 0) return [];
  try { return await resolver(host); } catch { return []; }
}

class BusyError extends Error {}

export interface FetcherOpts {
  /** Only https: pages, robots.txt and redirect hops (the on-demand check sets this; the crawler allows http). */
  httpsOnly?: boolean;
  /** Only these ports (the on-demand check allows 443 only). Default: any. */
  allowedPorts?: number[];
  /** Aborts every request and body read (the on-demand check's overall deadline). */
  signal?: AbortSignal;
  /** Longest politeness wait the caller can afford right now; a longer wait becomes a "host_busy" refusal instead of sleeping. */
  maxWaitMs?: () => number;
  /** DNS resolver (tests inject one). Giving one turns the DNS checks on even with an injected fetch. */
  resolver?: Resolver;
  /** Also refuse when the host resolves to a different address set after the response arrived (DNS rebinding). Private addresses on the re-check are always refused. */
  rebindCheck?: boolean;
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
  private httpsOnly: boolean;
  private allowedPorts: number[] | null;
  private signal: AbortSignal | null;
  private maxWait: () => number;
  private resolver: Resolver;
  private rebindCheck: boolean;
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
    this.resolver = o.resolver ?? defaultResolver;
    this.checkDns = !o.fetchImpl || !!o.resolver; // injected fetchers (tests) never touch DNS unless they also inject a resolver
    this.httpsOnly = o.httpsOnly === true;
    this.allowedPorts = o.allowedPorts ?? null;
    this.signal = o.signal ?? null;
    this.maxWait = o.maxWaitMs ?? (() => Infinity);
    this.rebindCheck = o.rebindCheck === true;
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
      if (wait > this.maxWait()) throw new BusyError("host_busy"); // never sleep past the caller's budget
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

  /** Scheme, port and credential policy for one URL (every page, robots.txt, sitemap and redirect hop). */
  private targetAllowed(u: URL): boolean {
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    if (u.username || u.password) return false;
    if (this.httpsOnly && u.protocol !== "https:") return false;
    if (this.allowedPorts) {
      const port = u.port ? Number(u.port) : u.protocol === "https:" ? 443 : 80;
      if (!this.allowedPorts.includes(port)) return false;
    }
    return true;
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
    // Scheme / port / credentials policy: applies to pages, robots.txt, sitemaps and every redirect hop (all go through request()).
    if (!this.targetAllowed(u)) return blank("blocked", { error: "disallowed_target" });
    // SSRF guard: same coverage. The name must not be (or resolve to) a non-public address, and ALL resolved addresses are checked.
    let resolved: string[] = [];
    if (!this.allowPrivate) {
      if (isNonPublicHostname(host)) return blank("blocked", { error: "non_public_host" });
      if (this.checkDns) {
        resolved = await resolveAll(host, this.resolver);
        if (resolved.some(isPrivateAddress)) return blank("blocked", { error: "non_public_host" });
      }
    }

    try {
      return await this.requestPolite(u, url, host, opts, isRobots, started, blank, resolved);
    } catch (e) {
      if (e instanceof BusyError) return blank("blocked", { error: "host_busy" });
      throw e;
    }
  }

  private requestPolite(
    u: URL, url: string, host: string, opts: GetOpts, isRobots: boolean, started: number,
    blank: (outcome: Outcome, extra?: Partial<FetchResult>) => FetchResult, resolved: string[],
  ): Promise<FetchResult> {
    return this.withHost(host, async () => {
      this.requestCount++;
      const headers: Record<string, string> = {
        "User-Agent": this.userAgent,
        "Accept-Encoding": "identity",   // no compressed bodies: what we cap is what is on the wire
        Accept: opts.accept === "xml"
          ? "application/xml,text/xml,text/plain;q=0.9,*/*;q=0.1"
          : "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
      };
      if (opts.etag) headers["If-None-Match"] = opts.etag;
      if (opts.lastModified) headers["If-Modified-Since"] = opts.lastModified;
      let res: Response;
      const signal = this.signal ? AbortSignal.any([AbortSignal.timeout(this.timeoutMs), this.signal]) : AbortSignal.timeout(this.timeoutMs);
      try {
        res = await this.fetchImpl(url, { method: opts.method ?? "GET", headers, redirect: "manual", signal });
      } catch (e) {
        this.noteResult(host, null, true);
        const name = (e as Error).name;
        return blank("error", { error: name === "TimeoutError" || name === "AbortError" ? "timeout" : String((e as Error).message ?? e) });
      }
      // DNS rebinding: the name could have been pointed at a private address between our check and the connection.
      // We cannot pin the connection to the validated address in this runtime (fetch has no hook for it), so resolve again now
      // that the response is here: a private address, or (with rebindCheck) any change, discards the response.
      if (this.checkDns && !this.allowPrivate && resolved.length > 0) {
        const again = await resolveAll(host, this.resolver);
        if (again.some(isPrivateAddress) || (this.rebindCheck && again.some((a) => !resolved.includes(a)))) {
          await res.body?.cancel();
          return blank("blocked", { error: "dns_changed" });
        }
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
        const body = await readCapped(res, this.maxBytes, signal);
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
      if (!this.targetAllowed(u)) return this.fail(url, current, "disallowed_target", "blocked"); // http hop, odd port, credentials
      const host = u.hostname.toLowerCase();
      if (this.isBlocked(host)) return this.fail(url, current, this.state.get(host)?.blockReason ?? "blocked", "blocked");
      // The politeness wait (gap or Crawl-delay) is longer than the caller can afford: refuse instead of sleeping.
      if ((this.nextAt.get(host) ?? 0) - this.now() > this.maxWait()) return this.fail(url, current, "host_busy", "blocked");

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

async function readCapped(res: Response, maxBytes: number, signal?: AbortSignal): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  // A server that trickles bytes (slow loris) must not hold us past the deadline: the read itself races the abort signal.
  const aborted = signal
    ? new Promise<never>((_, reject) => {
        const stop = () => { reject(new Error("timeout")); void reader.cancel().catch(() => {}); };   // reject first: cancel() would resolve the pending read as "done"
        if (signal.aborted) stop(); else signal.addEventListener("abort", stop, { once: true });
      })
    : null;
  aborted?.catch(() => {});
  for (;;) {
    const { done, value } = await (aborted ? Promise.race([reader.read(), aborted]) : reader.read());
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      chunks.push(value.subarray(0, value.byteLength - (total - maxBytes)));
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  if (signal?.aborted) throw new Error("timeout");   // never hand back a body cut short by the deadline as if it were complete
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
}
