// GENERATED COPY of crawler/src/robots.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
// robots.txt handling. Pure parsing + a small cache. Fetching goes through the polite Fetcher (see fetch.ts).
import robotsParser from "robots-parser";
import { BOT_NAME, MAX_CRAWL_DELAY_S } from "./types.ts";

export const ROBOTS_TTL_MS = 24 * 3600_000;
export const ROBOTS_RETRY_MS = 3600_000;            // after a transient robots failure we retry in 1 h
export const ROBOTS_LONG_DELAY_MS = 30 * 86_400_000; // Crawl-delay above the cap: check monthly

export interface RobotsRules {
  allowed: (url: string) => boolean;
  crawlDelayS: number | null;
  sitemaps: string[];
  disallowAll: boolean;
  reason: "ok" | "none" | "forbidden" | "unavailable" | "crawl_delay_cap";
  ttlMs: number;
  /** Raw text for persistence; null when there was none. */
  text: string | null;
}

const ALLOW_ALL = (reason: RobotsRules["reason"], text: string | null, ttlMs = ROBOTS_TTL_MS): RobotsRules => ({
  allowed: () => true, crawlDelayS: null, sitemaps: [], disallowAll: false, reason, ttlMs, text,
});
const DENY_ALL = (reason: RobotsRules["reason"], ttlMs: number, text: string | null = null): RobotsRules => ({
  allowed: () => false, crawlDelayS: null, sitemaps: [], disallowAll: true, reason, ttlMs, text,
});

export function parseRobots(robotsUrl: string, text: string): RobotsRules {
  const r = robotsParser(robotsUrl, text);
  const delay = r.getCrawlDelay(BOT_NAME) ?? null;
  if (delay !== null && delay > MAX_CRAWL_DELAY_S) return DENY_ALL("crawl_delay_cap", ROBOTS_LONG_DELAY_MS, text);
  const rules: RobotsRules = {
    allowed: (url) => r.isAllowed(url, BOT_NAME) !== false,
    crawlDelayS: delay, sitemaps: r.getSitemaps(), disallowAll: false, reason: "ok", ttlMs: ROBOTS_TTL_MS, text,
  };
  rules.disallowAll = !rules.allowed(new URL("/", robotsUrl).toString());
  return rules;
}

/** Map the robots.txt HTTP result to rules. Conservative: only a clean 404-style answer means "no rules". */
export function robotsFromResponse(robotsUrl: string, status: number | null, body: string | null): RobotsRules {
  if (status === 200 && body !== null) return parseRobots(robotsUrl, body);
  if (status === 404 || status === 410 || status === 400) return ALLOW_ALL("none", "");
  if (status === 401 || status === 403) return DENY_ALL("forbidden", ROBOTS_TTL_MS);
  return DENY_ALL("unavailable", ROBOTS_RETRY_MS);          // 429, 5xx, network error, timeout, odd 2xx/3xx
}

interface Entry { rules: RobotsRules; fetchedAt: number }

export class RobotsCache {
  private entries = new Map<string, Entry>();
  private inflight = new Map<string, Promise<RobotsRules>>();
  constructor(
    private fetchRobots: (robotsUrl: string) => Promise<{ status: number | null; body: string | null }>,
    private now: () => number = Date.now,
  ) {}

  seed(origin: string, rules: RobotsRules, fetchedAt: number): void {
    this.entries.set(origin, { rules, fetchedAt });
  }
  peek(origin: string): Entry | undefined { return this.entries.get(origin); }

  async get(origin: string): Promise<RobotsRules> {
    const hit = this.entries.get(origin);
    if (hit && this.now() - hit.fetchedAt < hit.rules.ttlMs) return hit.rules;
    const pending = this.inflight.get(origin);
    if (pending) return pending;
    const p = (async () => {
      const url = `${origin}/robots.txt`;
      const res = await this.fetchRobots(url);
      const rules = robotsFromResponse(url, res.status, res.body);
      this.entries.set(origin, { rules, fetchedAt: this.now() });
      return rules;
    })().finally(() => this.inflight.delete(origin));
    this.inflight.set(origin, p);
    return p;
  }
}
