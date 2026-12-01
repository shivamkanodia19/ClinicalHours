import { describe, expect, it } from "vitest";
import { discoverSystem, parseSitemapLocs, pickAnchors, pickSitemapUrls, PROBE_PATHS } from "../src/discover.ts";
import { extract } from "../src/extract.ts";
import { hostChanged, registrableDomain } from "../src/fanout.ts";
import { Fetcher } from "../src/fetch.ts";
import { computeTier, DAY_MS, nextCheckAt, shardOf, type TierInput } from "../src/scheduler.ts";

const NOW = new Date("2026-12-02T07:15:00Z");
const base: TierInput = {
  page_kind: "general_volunteer", raw_status: "unknown", opens_on: null, closes_on: null, partner_linked: false,
  last_changed_at: new Date("2026-11-20T00:00:00Z"), created_at: new Date("2026-10-01T00:00:00Z"), blocked: false, not_found: false,
};

describe("scheduler tiers", () => {
  it("tier 1: partner, opening within 21 days, accepting with a close inside 14 days", () => {
    expect(computeTier({ ...base, partner_linked: true }, NOW)).toBe(1);
    expect(computeTier({ ...base, raw_status: "opening_soon", opens_on: "2026-12-20" }, NOW)).toBe(1);
    expect(computeTier({ ...base, raw_status: "opening_soon", opens_on: "2027-03-01" }, NOW)).toBe(3);
    expect(computeTier({ ...base, raw_status: "accepting", closes_on: "2026-12-10" }, NOW)).toBe(1);
    expect(computeTier({ ...base, raw_status: "accepting", closes_on: "2027-02-10" }, NOW)).toBe(3);
  });
  it("tier 2 for student/teen/shadowing, tier 3 for general", () => {
    for (const k of ["student_volunteer", "teen_volunteer", "shadowing"] as const) expect(computeTier({ ...base, page_kind: k }, NOW)).toBe(2);
    expect(computeTier(base, NOW)).toBe(3);
  });
  it("tier 4 when blocked, not found, or unchanged for 12+ weeks", () => {
    expect(computeTier({ ...base, blocked: true }, NOW)).toBe(4);
    expect(computeTier({ ...base, not_found: true }, NOW)).toBe(4);
    expect(computeTier({ ...base, last_changed_at: new Date("2026-08-01T00:00:00Z") }, NOW)).toBe(4);
    expect(computeTier({ ...base, last_changed_at: null, created_at: new Date("2026-06-01T00:00:00Z"), page_kind: "student_volunteer" }, NOW)).toBe(4);
  });
});

describe("next_check_at", () => {
  it("is day-aligned, in the future and monotonic across repeated scheduling", () => {
    for (const tier of [1, 2, 3, 4] as const) {
      for (let id = 1; id <= 14; id++) {
        const a = nextCheckAt(tier, id, NOW);
        expect(a.getTime() % DAY_MS).toBe(0);
        expect(a.getTime()).toBeGreaterThan(NOW.getTime());
        const later = new Date(NOW.getTime() + 3 * DAY_MS);
        expect(nextCheckAt(tier, id, later).getTime()).toBeGreaterThanOrEqual(a.getTime());
      }
    }
  });
  it("tier 3 spreads over 7 shards, each weekly", () => {
    const days = new Set<number>();
    for (let id = 0; id < 7; id++) {
      const d = nextCheckAt(3, id, NOW).getTime() / DAY_MS;
      days.add(d);
      expect(d % 7).toBe(shardOf(id));
      expect(d - NOW.getTime() / DAY_MS).toBeLessThanOrEqual(7);
    }
    expect(days.size).toBe(7);
  });
  it("tier 4 is monthly, tier 1 is the next day", () => {
    expect(nextCheckAt(1, 1, NOW).toISOString()).toBe("2026-12-03T00:00:00.000Z");
    expect(nextCheckAt(4, 1, NOW).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("extract", () => {
  it("keeps content inside a page-wrapping ASP.NET form, still drops small forms", () => {
    const html = `<html><body><form id="aspnetForm" action="/volunteers"><header>Site</header>
      <main><h1>Volunteers</h1><p>At this time, we have reached capacity and are unable to accept additional Summer Volunteer applications.</p>
      </main></form><form class="search"><input name="q"><p>Search our site</p></form></body></html>`;
    const e = extract(html, "https://www.parklandhealth.org/volunteers");
    expect(e.text).toContain("reached capacity");
    expect(e.text).not.toContain("Search our site");
  });
  it("drops chrome, keeps main text, hashes normalized text only", () => {
    const html = `<html><head><title> Volunteer </title></head><body>
      <header><a href="/x">Apply Now</a></header><nav class="main-menu">Menu</nav>
      <div class="cookie-banner">Accept cookies</div>
      <main><h1>Volunteer</h1><p>We   need   help.</p><a href="/apply">Apply</a></main>
      <footer>Copyright</footer><script>var a = "not accepting applications";</script></body></html>`;
    const e = extract(html, "https://h.org/volunteer");
    expect(e.title).toBe("Volunteer");
    expect(e.text).toBe("Volunteer\nWe need help.\nApply");
    expect(e.mainLinks.map((l) => l.href)).toEqual(["https://h.org/apply"]);
    expect(e.allLinks.length).toBe(2);
    const same = extract(html.replace("We   need   help.", "We need help."), "https://h.org/volunteer");
    expect(same.hash).toBe(e.hash);
    expect(extract(html.replace("help", "volunteers"), "https://h.org/volunteer").hash).not.toBe(e.hash);
  });
  it("keeps a wrapper whose class looks like a menu when it holds the real content", () => {
    const e = extract(`<body><div class="menu-open"><main><p>Real content</p></main></div></body>`, "https://h.org/");
    expect(e.text).toContain("Real content");
  });
});

describe("discovery helpers", () => {
  it("registrableDomain / hostChanged", () => {
    expect(registrableDomain("www.atriumhealth.org")).toBe("atriumhealth.org");
    expect(registrableDomain("a.b.nhs.co.uk")).toBe("nhs.co.uk");
    expect(hostChanged("www.a.org", "https://jobs.a.org/x")).toBe(false);
    expect(hostChanged("a.org", "https://b.com/x")).toBe(true);
  });
  it("picks volunteer anchors on the same site and skips news/pdf/offsite", () => {
    const got = pickAnchors([
      { href: "https://h.org/get-involved/volunteer", text: "Volunteer" },
      { href: "https://h.org/news/volunteer-of-the-year", text: "Volunteer of the year" },
      { href: "https://h.org/files/volunteer.pdf", text: "Volunteer form" },
      { href: "https://other.com/volunteer", text: "Volunteer" },
      { href: "https://h.org/student-programs", text: "Student programs" },
      { href: "https://h.org/billing", text: "Pay a bill" },
    ], "h.org", "www.h.org").map((d) => d.url).sort();
    expect(got).toEqual(["https://h.org/get-involved/volunteer", "https://h.org/student-programs"]);
  });
  it("parses sitemaps and index files", () => {
    const x = `<?xml version="1.0"?><urlset><url><loc>https://h.org/about/volunteer</loc></url><url><loc>https://h.org/news/volunteer-x</loc></url><url><loc>https://h.org/doctors</loc></url></urlset>`;
    const { locs, isIndex } = parseSitemapLocs(x);
    expect(isIndex).toBe(false);
    expect(pickSitemapUrls(locs, "h.org", "h.org").map((d) => d.url)).toEqual(["https://h.org/about/volunteer"]);
    expect(parseSitemapLocs(`<sitemapindex><sitemap><loc>https://h.org/a.xml</loc></sitemap></sitemapindex>`).isIndex).toBe(true);
  });
  it("has the 12 ordered probe paths from the spec", () => {
    expect(PROBE_PATHS.length).toBe(12);
    expect(PROBE_PATHS[0]).toBe("/volunteer");
    expect(PROBE_PATHS[11]).toBe("/job-shadowing");
  });
});

describe("discoverSystem (mock site)", () => {
  const site = (pages: Record<string, { status?: number; body?: string; type?: string }>) =>
    (async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      const p = pages[u.pathname];
      if (!p) return new Response("", { status: 404 });
      if (init?.method === "HEAD") return new Response(null, { status: p.status ?? 200, headers: { "content-type": p.type ?? "text/html" } });
      return new Response(p.body ?? "", { status: p.status ?? 200, headers: { "content-type": p.type ?? "text/html" } });
    }) as unknown as typeof fetch;

  it("uses homepage anchors first", async () => {
    const f = new Fetcher({ minGapMs: 0, fetchImpl: site({
      "/": { body: `<a href="/about/volunteer-services">Volunteer Services</a><a href="/x">Other</a>` },
    }) });
    const r = await discoverSystem(f, "h.org", "https://www.h.org/");
    expect(r.pages.map((p) => [p.url, p.via])).toEqual([["https://www.h.org/about/volunteer-services", "homepage_anchor"]]);
  });
  it("falls back to sitemap, then HEAD probes, stopping at the first 200", async () => {
    const f = new Fetcher({ minGapMs: 0, fetchImpl: site({
      "/": { body: "<p>no links</p>" },
      "/volunteers": { body: "ok" }, "/volunteering": { body: "ok" },
    }) });
    const r = await discoverSystem(f, "h.org", "https://h.org/");
    expect(r.pages.map((p) => [p.url, p.via])).toEqual([["https://h.org/volunteers", "path_probe"]]);
    const viaSitemap = new Fetcher({ minGapMs: 0, fetchImpl: site({
      "/": { body: "<p>none</p>" },
      "/sitemap.xml": { type: "application/xml", body: `<urlset><url><loc>https://h.org/about/volunteer</loc></url></urlset>` },
    }) });
    expect((await discoverSystem(viaSitemap, "h.org", "https://h.org/")).pages[0]).toMatchObject({ url: "https://h.org/about/volunteer", via: "sitemap" });
  });
  it("retries on www when the apex host does not resolve", async () => {
    const www = site({ "/": { body: `<a href="/volunteers">Volunteer</a>` } });
    const f = new Fetcher({ minGapMs: 0, fetchImpl: (async (url: string, init?: RequestInit) => {
      if (new URL(url).hostname === "h.org") throw new TypeError("fetch failed: ENOTFOUND");
      return www(url, init);
    }) as unknown as typeof fetch });
    const r = await discoverSystem(f, "h.org", "https://h.org");
    expect(r.blocked).toBe(false);
    expect(r.pages.map((p) => p.url)).toEqual(["https://www.h.org/volunteers"]);
  });
  it("does not retry on www when the apex robots.txt disallows everything", async () => {
    const seen: string[] = [];
    const f = new Fetcher({ minGapMs: 0, fetchImpl: (async (url: string, init?: RequestInit) => {
      seen.push(new URL(url).hostname);
      return site({ "/robots.txt": { type: "text/plain", body: "User-agent: *\nDisallow: /\n" }, "/": { body: "x" } })(url, init);
    }) as unknown as typeof fetch });
    const r = await discoverSystem(f, "h.org", "https://h.org/");
    expect(r.blocked).toBe(true);
    expect(seen).not.toContain("www.h.org");
  });
  it("reports blocked when the homepage is disallowed by robots", async () => {
    const f = new Fetcher({ minGapMs: 0, fetchImpl: site({ "/robots.txt": { type: "text/plain", body: "User-agent: *\nDisallow: /\n" }, "/": { body: "x" } }) });
    const r = await discoverSystem(f, "h.org", "https://h.org/");
    expect([r.blocked, r.pages.length]).toEqual([true, 0]);
  });
});
