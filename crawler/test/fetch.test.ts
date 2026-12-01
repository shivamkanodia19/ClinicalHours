import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { Fetcher } from "../src/fetch.ts";
import { parseRobots, robotsFromResponse } from "../src/robots.ts";
import { USER_AGENT } from "../src/types.ts";

interface Hit { path: string; at: number; ua: string | undefined; inm: string | undefined }
let server: http.Server | null = null;

async function start(handler: (req: http.IncomingMessage, res: http.ServerResponse, hits: Hit[]) => void) {
  const hits: Hit[] = [];
  let inflight = 0, maxInflight = 0;
  server = http.createServer((req, res) => {
    inflight++; maxInflight = Math.max(maxInflight, inflight);
    res.on("close", () => { inflight--; });
    hits.push({ path: req.url ?? "", at: Date.now(), ua: req.headers["user-agent"], inm: req.headers["if-none-match"] as string | undefined });
    setTimeout(() => handler(req, res, hits), 20);        // small latency so overlap would be visible
  });
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, hits, maxInflight: () => maxInflight };
}
afterEach(async () => { await new Promise<void>((r) => (server ? server.close(() => r()) : r())); server = null; });

const html = (res: http.ServerResponse, body = "<html><body>hi</body></html>", headers: Record<string, string> = {}) => {
  res.writeHead(200, { "content-type": "text/html", ...headers }); res.end(body);
};

describe("politeness", () => {
  it("sends the exact UA and keeps >= 1 s between requests with one in flight per host", async () => {
    const s = await start((req, res) => (req.url === "/robots.txt" ? (res.writeHead(404), res.end()) : html(res)));
    const f = new Fetcher({ allowPrivateHosts: true });
    const results = await Promise.all(["/a", "/b", "/c"].map((p) => f.get(s.base + p)));
    expect(results.every((r) => r.outcome === "ok")).toBe(true);
    expect(s.hits.every((h) => h.ua === USER_AGENT)).toBe(true);
    expect(USER_AGENT.startsWith("ClinicalHoursBot/1.0 (+https://www.clinicalhours.org/bot")).toBe(true);
    expect(s.maxInflight()).toBe(1);
    const times = s.hits.map((h) => h.at);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(950);
  });

  it("honors robots Disallow (never requests the path) and re-checks every redirect hop", async () => {
    const s = await start((req, res) => {
      if (req.url === "/robots.txt") { res.writeHead(200, { "content-type": "text/plain" }); return void res.end("User-agent: *\nDisallow: /private\n"); }
      if (req.url === "/go") { res.writeHead(302, { location: "/private/page" }); return void res.end(); }
      html(res);
    });
    const f = new Fetcher({ minGapMs: 10, allowPrivateHosts: true });
    expect((await f.get(s.base + "/private/x")).outcome).toBe("robots");
    expect((await f.get(s.base + "/go")).outcome).toBe("robots");
    expect((await f.get(s.base + "/open")).outcome).toBe("ok");
    expect(s.hits.map((h) => h.path)).toEqual(["/robots.txt", "/go", "/open"]);
  });

  it("respects Crawl-delay (wider than the 1 s default)", async () => {
    const s = await start((req, res) => {
      if (req.url === "/robots.txt") { res.writeHead(200, { "content-type": "text/plain" }); return void res.end("User-agent: *\nCrawl-delay: 2\n"); }
      html(res);
    });
    const f = new Fetcher({ minGapMs: 10, allowPrivateHosts: true });
    await f.get(s.base + "/a"); await f.get(s.base + "/b");
    const [, a, b] = s.hits;                               // [robots, a, b]
    expect(b.at - a.at).toBeGreaterThanOrEqual(1900);
  });

  it("opens the circuit breaker after 3 consecutive 403s and stops hitting the host", async () => {
    const s = await start((req, res) => (req.url === "/robots.txt" ? (res.writeHead(404), res.end()) : (res.writeHead(403), res.end("no"))));
    const f = new Fetcher({ minGapMs: 1, allowPrivateHosts: true });
    const out = [];
    for (let i = 0; i < 3; i++) out.push(await f.get(s.base + "/x" + i));
    expect(out.every((r) => r.outcome === "http_error" && r.status === 403)).toBe(true);
    const before = s.hits.length;
    const blocked = await f.get(s.base + "/x3");
    expect(blocked.outcome).toBe("blocked");
    expect(s.hits.length).toBe(before);
    const snap = f.snapshot("127.0.0.1");
    expect(snap.blockReason).toBe("403");
    expect(snap.blockedUntil!.getTime() - Date.now()).toBeGreaterThan(29 * 86_400_000);
  });

  it("sends If-None-Match and reports 304 as not_modified", async () => {
    const s = await start((req, res) => {
      if (req.url === "/robots.txt") { res.writeHead(404); return void res.end(); }
      if (req.headers["if-none-match"] === '"v1"') { res.writeHead(304); return void res.end(); }
      html(res, "<html>x</html>", { etag: '"v1"' });
    });
    const f = new Fetcher({ minGapMs: 1, allowPrivateHosts: true });
    const first = await f.get(s.base + "/p");
    expect(first.etag).toBe('"v1"');
    const second = await f.get(s.base + "/p", { etag: first.etag });
    expect(second.outcome).toBe("not_modified");
    expect(s.hits.at(-1)!.inm).toBe('"v1"');
  });

  it("caps the body at maxBytes", async () => {
    const s = await start((req, res) => (req.url === "/robots.txt" ? (res.writeHead(404), res.end()) : html(res, "a".repeat(3 * 1024 * 1024))));
    const r = await new Fetcher({ minGapMs: 1, allowPrivateHosts: true }).get(s.base + "/big");
    expect(r.outcome).toBe("ok");
    expect(r.body!.length).toBeLessThanOrEqual(2 * 1024 * 1024);
  });

  it("treats a 403 robots.txt as disallow-all (does not fetch pages)", async () => {
    const s = await start((req, res) => { res.writeHead(403); res.end(); });
    const r = await new Fetcher({ minGapMs: 1, allowPrivateHosts: true }).get(s.base + "/p");
    expect(r.outcome).toBe("robots");
    expect(s.hits.map((h) => h.path)).toEqual(["/robots.txt"]);
  });

  it("never exceeds 8 requests in flight globally", async () => {
    let inflight = 0, max = 0;
    const fetchImpl = (async (url: string) => {
      inflight++; max = Math.max(max, inflight);
      await new Promise((r) => setTimeout(r, 15));
      inflight--;
      return new Response(url.endsWith("robots.txt") ? "" : "<html></html>", {
        status: url.endsWith("robots.txt") ? 404 : 200, headers: { "content-type": "text/html" },
      });
    }) as unknown as typeof fetch;
    const f = new Fetcher({ minGapMs: 0, fetchImpl });
    await Promise.all(Array.from({ length: 40 }, (_, i) => f.get(`https://h${i}.example.org/volunteer`)));
    expect(max).toBeLessThanOrEqual(8);
    expect(max).toBeGreaterThan(1);
  });
});

describe("robots parsing", () => {
  it("caps Crawl-delay: above 120 s the host is skipped and re-checked monthly", () => {
    const r = parseRobots("https://x.org/robots.txt", "User-agent: *\nCrawl-delay: 600\n");
    expect(r.disallowAll).toBe(true);
    expect(r.reason).toBe("crawl_delay_cap");
    expect(r.ttlMs).toBeGreaterThanOrEqual(30 * 86_400_000);
  });
  it("matches our token and the wildcard", () => {
    const r = parseRobots("https://x.org/robots.txt", "User-agent: ClinicalHoursBot\nDisallow: /volunteer\n\nUser-agent: *\nDisallow:\n");
    expect(r.allowed("https://x.org/volunteer")).toBe(false);
    expect(r.allowed("https://x.org/about")).toBe(true);
  });
  it("maps statuses: 404 allows, 5xx/429/timeout deny temporarily", () => {
    expect(robotsFromResponse("https://x.org/robots.txt", 404, null).allowed("https://x.org/a")).toBe(true);
    for (const st of [500, 503, 429, null]) {
      const r = robotsFromResponse("https://x.org/robots.txt", st, null);
      expect(r.allowed("https://x.org/a")).toBe(false);
      expect(r.ttlMs).toBeLessThan(86_400_000);
    }
  });
});

import { isNonPublicHostname, isPrivateAddress } from "../src/fetch.ts";
describe("SSRF guard", () => {
  it("classifies non-public hosts and addresses", () => {
    for (const h of ["localhost", "127.0.0.1", "10.0.0.5", "169.254.169.254", "192.168.1.1", "172.20.0.1", "[::1]", "foo.internal", "2130706433"]) {
      expect(isNonPublicHostname(h)).toBe(true);
    }
    for (const h of ["example.org", "8.8.8.8", "kaiserpermanente.org"]) expect(isNonPublicHostname(h)).toBe(false);
    expect(isPrivateAddress("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateAddress("fd00::1")).toBe(true);
    expect(isPrivateAddress("93.184.216.34")).toBe(false);
  });
  it("blocks a redirect into loopback without requesting it", async () => {
    const seen: string[] = [];
    const fetchImpl = (async (url: string) => {
      seen.push(url);
      if (url.endsWith("/robots.txt")) return new Response("", { status: 404 });
      return new Response("", { status: 302, headers: { location: "http://127.0.0.1:8080/admin" } });
    }) as unknown as typeof fetch;
    const f = new Fetcher({ minGapMs: 0, fetchImpl });
    const r = await f.get("https://example.org/volunteer");
    expect(r.outcome).not.toBe("ok");
    expect(seen.some((u) => u.includes("127.0.0.1"))).toBe(false);
  });
});
