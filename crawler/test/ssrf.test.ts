// SSRF and fetch-safety tests for the shared Fetcher (crawler/src/fetch.ts and its generated copy used by the check-listing
// edge function). Everything is stubbed: no network, no DNS.
import { describe, expect, it } from "vitest";
import * as crawlerFetch from "../src/fetch.ts";
import * as edgeFetch from "../../supabase/functions/_shared/crawler/fetch.ts";

const impls: Array<[string, typeof crawlerFetch]> = [["crawler/src", crawlerFetch], ["edge copy", edgeFetch as unknown as typeof crawlerFetch]];

const PRIVATE = [
  // IPv4
  "127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255",
  // IPv4-mapped, hex and dotted
  "::ffff:7f00:1", "::ffff:127.0.0.1", "::ffff:a9fe:a9fe", "::ffff:169.254.169.254", "::ffff:0a00:0001", "0:0:0:0:0:ffff:7f00:1", "::FFFF:C0A8:101",
  // IPv4-compatible (::/96)
  "::127.0.0.1", "::7f00:1", "::a9fe:a9fe",
  // NAT64 embedding of a private IPv4
  "64:ff9b::7f00:1", "64:ff9b::a9fe:a9fe", "64:ff9b::a00:1", "64:ff9b::192.168.0.1",
  // 6to4 embedding
  "2002:7f00:1::", "2002:a9fe:a9fe::1", "2002:c0a8:101::1", "2002:0a00:0001::",
  // native private ranges
  "::1", "::", "fe80::1", "fec0::1", "fc00::1", "fd12:3456::1", "ff02::1", "[::1]",
];
const PUBLIC = ["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111", "::ffff:8.8.8.8", "::ffff:808:808", "64:ff9b::808:808", "2002:808:808::1"];

describe.each(impls)("isPrivateAddress (%s)", (_name, m) => {
  it.each(PRIVATE)("blocks %s", (a) => expect(m.isPrivateAddress(a)).toBe(true));
  it.each(PUBLIC)("allows %s", (a) => expect(m.isPrivateAddress(a)).toBe(false));
  it("does not trust an address it cannot parse", () => {
    expect(m.isPrivateAddress("::g")).toBe(true);
    expect(m.isPrivateAddress("1:2:3:4:5:6:7:8:9")).toBe(true);
  });
  it("sees through URL() normalisation of IPv6 hosts", () => {
    for (const u of ["https://[::ffff:127.0.0.1]/", "https://[::ffff:7f00:1]/", "https://[64:ff9b::7f00:1]/", "https://[2002:7f00:1::]/", "https://[fec0::1]/"]) {
      expect(m.isNonPublicHostname(new URL(u).hostname), u).toBe(true);
    }
  });
});

describe("parseIPv6", () => {
  it("returns 16 bytes with the embedded IPv4 in the tail", () => {
    expect(crawlerFetch.parseIPv6("::ffff:127.0.0.1")).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 255, 127, 0, 0, 1]);
    expect(crawlerFetch.parseIPv6("64:ff9b::a00:1")?.slice(12)).toEqual([10, 0, 0, 1]);
    expect(crawlerFetch.parseIPv6("2002:c0a8:101::1")?.slice(2, 6)).toEqual([192, 168, 1, 1]);
  });
  it("rejects malformed input", () => {
    for (const bad of ["1::2::3", "12345::", "::ffff:999.1.1.1", "1:2:3", "zz::"]) expect(crawlerFetch.parseIPv6(bad), bad).toBeNull();
  });
});

// ------------------------------------------------------------------------------------------------ Fetcher with stubs
interface Call { url: string; headers: Record<string, string> }
type Handler = (url: string) => Response | Promise<Response>;

function harness(handler: Handler, resolve: (host: string) => string[] = () => ["93.184.216.34"], opts: Record<string, unknown> = {}) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    if (url.endsWith("/robots.txt")) return new Response("", { status: 404 });
    return handler(url);
  }) as typeof fetch;
  const f = new crawlerFetch.Fetcher({
    fetchImpl, resolver: async (h) => resolve(h), minGapMs: 0, sleep: async () => {}, httpsOnly: true, allowedPorts: [443], rebindCheck: true,
    maxRedirects: 3, ...opts,
  });
  const pageCalls = () => calls.filter((c) => !c.url.endsWith("/robots.txt"));
  return { f, calls, pageCalls };
}
const html = (body = "<html><body>ok</body></html>") => new Response(body, { status: 200, headers: { "content-type": "text/html" } });
const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });

describe("redirects are re-validated on every hop", () => {
  it("fetches a normal https page and sends Accept-Encoding: identity", async () => {
    const h = harness(() => html());
    const r = await h.f.get("https://hospital.org/volunteer");
    expect(r.outcome).toBe("ok");
    expect(h.pageCalls()[0].headers["Accept-Encoding"]).toBe("identity");
  });
  it.each([
    ["a private IPv4 literal", "https://10.0.0.5/admin"],
    ["the cloud metadata address", "https://169.254.169.254/latest/meta-data/"],
    ["an IPv4-mapped IPv6 literal (hex)", "https://[::ffff:a9fe:a9fe]/"],
    ["an IPv4-mapped IPv6 literal (dotted)", "https://[::ffff:127.0.0.1]/"],
    ["a NAT64 literal", "https://[64:ff9b::7f00:1]/"],
    ["a 6to4 literal", "https://[2002:a9fe:a9fe::]/"],
    ["a site-local IPv6 literal", "https://[fec0::1]/"],
    ["localhost", "https://localhost/"],
    ["a .internal name", "https://db.internal/"],
  ])("refuses a redirect to %s", async (_n, target) => {
    const h = harness((u) => (u === "https://hospital.org/start" ? redirect(target) : html()));
    const r = await h.f.get("https://hospital.org/start");
    expect(r.outcome).not.toBe("ok");
    expect(h.calls.some((c) => c.url.startsWith(new URL(target).origin))).toBe(false);   // never even requested (not the page, not robots.txt)
  });
  it("refuses a redirect to a name that resolves to a private address", async () => {
    const h = harness((u) => (u === "https://hospital.org/start" ? redirect("https://rebind.example/x") : html()),
      (host) => (host === "rebind.example" ? ["10.0.0.9"] : ["93.184.216.34"]));
    const r = await h.f.get("https://hospital.org/start");
    expect(r.outcome).not.toBe("ok");
    expect(h.pageCalls().some((c) => c.url.includes("rebind.example"))).toBe(false);
  });
  it("refuses a name with ANY private address among several", async () => {
    const h = harness(() => html(), () => ["93.184.216.34", "::ffff:7f00:1"]);
    const r = await h.f.get("https://hospital.org/volunteer");
    expect(r.outcome).not.toBe("ok");      // robots.txt itself is refused first, so the page is never read
    expect(h.calls).toHaveLength(0);       // nothing was requested at all
  });
  it("refuses an http hop", async () => {
    const h = harness((u) => (u === "https://hospital.org/start" ? redirect("http://hospital.org/plain") : html()));
    const r = await h.f.get("https://hospital.org/start");
    expect(r.outcome).toBe("blocked");
    expect(r.error).toBe("disallowed_target");
    expect(h.calls.some((c) => c.url.startsWith("http://"))).toBe(false);
  });
  it("refuses a non-443 port, as the page or as a hop", async () => {
    const h = harness((u) => (u === "https://hospital.org/start" ? redirect("https://hospital.org:8443/x") : html()));
    expect((await h.f.get("https://hospital.org/start")).error).toBe("disallowed_target");
    expect((await h.f.get("https://hospital.org:22/x")).error).toBe("disallowed_target");
    expect(h.calls.some((c) => c.url.includes(":8443") || c.url.includes(":22"))).toBe(false);
  });
  it("refuses credentials in a hop", async () => {
    const h = harness((u) => (u === "https://hospital.org/start" ? redirect("https://user:pw@hospital.org/x") : html()));
    expect((await h.f.get("https://hospital.org/start")).error).toBe("disallowed_target");
  });
  it("caps redirects at 3", async () => {
    let n = 0;
    const h = harness(() => redirect(`https://hospital.org/r${++n}`));
    const r = await h.f.get("https://hospital.org/r0");
    expect(r.error).toBe("too_many_redirects");
    expect(h.pageCalls()).toHaveLength(4);   // the page plus three hops
  });
  it("follows a short, valid chain", async () => {
    const h = harness((u) => (u.endsWith("/a") ? redirect("https://hospital.org/b") : html()));
    expect((await h.f.get("https://hospital.org/a")).outcome).toBe("ok");
  });
});

describe("DNS rebinding (resolve, validate all, resolve again)", () => {
  it("discards a response when the name turns private during the request", async () => {
    let flipped = false;
    const h = harness(() => { flipped = true; return html("secret"); }, () => (flipped ? ["10.0.0.5"] : ["93.184.216.34"]));
    const r = await h.f.get("https://rebind.example/page");
    expect(r.outcome).toBe("blocked");
    expect(r.error).toBe("dns_changed");
    expect(r.body).toBeNull();
  });
  it("discards a response when the address set changed (rebindCheck)", async () => {
    let flipped = false;
    const h = harness(() => { flipped = true; return html(); }, () => (flipped ? ["93.184.216.35"] : ["93.184.216.34"]));
    expect((await h.f.get("https://rebind.example/page")).error).toBe("dns_changed");
  });
  it("tolerates a public-to-public change when rebindCheck is off (the crawler's setting)", async () => {
    let flipped = false;
    const h = harness(() => { flipped = true; return html(); }, () => (flipped ? ["93.184.216.35"] : ["93.184.216.34"]), { rebindCheck: false });
    expect((await h.f.get("https://rebind.example/page")).outcome).toBe("ok");
  });
  it("still refuses a private address on the second look when rebindCheck is off", async () => {
    let flipped = false;
    const h = harness(() => { flipped = true; return html(); }, () => (flipped ? ["::ffff:7f00:1"] : ["93.184.216.34"]), { rebindCheck: false });
    expect((await h.f.get("https://rebind.example/page")).error).toBe("dns_changed");
  });
});

describe("body limits", () => {
  it("a compressed-bomb style stream is capped at maxBytes and the stream is cancelled", async () => {
    let pulled = 0, cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) { pulled += 65536; c.enqueue(new Uint8Array(65536).fill(97)); if (pulled > 500_000_000) c.close(); },
      cancel() { cancelled = true; },
    });
    const h = harness(() => new Response(stream, { status: 200, headers: { "content-type": "text/html", "content-encoding": "gzip" } }), undefined, { maxBytes: 1_000_000 });
    const r = await h.f.get("https://hospital.org/bomb");
    expect(r.outcome).toBe("ok");
    expect(r.body?.length).toBeLessThanOrEqual(1_000_000);
    expect(cancelled).toBe(true);
    expect(pulled).toBeLessThan(10_000_000);
    expect(h.pageCalls()[0].headers["Accept-Encoding"]).toBe("identity");   // we never ask for a compressed body
  });
  it("a slow-loris body is cut off by the deadline signal", async () => {
    const ac = new AbortController();
    const stream = new ReadableStream<Uint8Array>({
      async pull(c) { await new Promise((r) => setTimeout(r, 40)); c.enqueue(new Uint8Array([97])); },
    });
    const h = harness(() => new Response(stream, { status: 200, headers: { "content-type": "text/html" } }), undefined, { signal: ac.signal, timeoutMs: 60_000 });
    const t0 = Date.now();
    setTimeout(() => ac.abort(), 250);
    const r = await h.f.get("https://hospital.org/slow");
    expect(r.outcome).toBe("error");
    expect(r.error).toContain("timeout");
    expect(Date.now() - t0).toBeLessThan(3000);
  });
  it("aborting the signal cancels a request that never answers", async () => {
    const ac = new AbortController();
    const fetchImpl = (async (_u: string, init?: RequestInit) =>
      new Promise<Response>((_res, rej) => init?.signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" })))) ) as unknown as typeof fetch;
    const f = new crawlerFetch.Fetcher({ fetchImpl: ((u: string, i?: RequestInit) => (String(u).endsWith("/robots.txt") ? Promise.resolve(new Response("", { status: 404 })) : fetchImpl(u, i))) as typeof fetch,
      resolver: async () => ["93.184.216.34"], minGapMs: 0, sleep: async () => {}, signal: ac.signal, timeoutMs: 60_000 });
    setTimeout(() => ac.abort(), 100);
    const r = await f.get("https://hospital.org/hang");
    expect(r.outcome).toBe("error");
    expect(r.error).toBe("timeout");
  });
});

describe("politeness never sleeps past the caller's budget", () => {
  it("refuses with host_busy when the gap is longer than the time left", async () => {
    let t = 0, budget = 60_000;
    const slept: number[] = [];
    const calls: string[] = [];
    const fetchImpl = (async (u: string) => { calls.push(String(u)); return String(u).endsWith("/robots.txt") ? new Response("", { status: 404 }) : html(); }) as typeof fetch;
    const f = new crawlerFetch.Fetcher({
      fetchImpl, resolver: async () => ["93.184.216.34"], minGapMs: 5000, now: () => t, sleep: async (ms) => { slept.push(ms); },
      maxWaitMs: () => budget, httpsOnly: true, allowedPorts: [443],
    });
    expect((await f.get("https://hospital.org/a")).outcome).toBe("ok");   // (robots.txt then the page; the gap between them is slept)
    slept.length = 0;
    budget = 1000;
    t += 100;                                              // 4.9 s of gap left, 1 s of budget
    const r = await f.get("https://hospital.org/b");
    expect(r.outcome).toBe("blocked");
    expect(r.error).toBe("host_busy");
    expect(slept).toEqual([]);
    expect(calls.filter((c) => c.endsWith("/b"))).toHaveLength(0);
  });
  it("waits when the gap fits the budget", async () => {
    let t = 0;
    const slept: number[] = [];
    const fetchImpl = (async (u: string) => (String(u).endsWith("/robots.txt") ? new Response("", { status: 404 }) : html())) as typeof fetch;
    const f = new crawlerFetch.Fetcher({
      fetchImpl, resolver: async () => ["93.184.216.34"], minGapMs: 800, now: () => t, sleep: async (ms) => { slept.push(ms); t += ms; },
      maxWaitMs: () => 2000,
    });
    await f.get("https://hospital.org/a");
    const before = slept.length;
    expect((await f.get("https://hospital.org/b")).outcome).toBe("ok");
    expect(slept.length - before).toBe(1);
  });
});
