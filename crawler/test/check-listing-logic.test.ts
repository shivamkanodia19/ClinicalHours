import { describe, expect, it } from "vitest";
import {
  applyUrlAllowed, denialFor, fetchablePages, planHostWrite, planSuccess, requesterKey, resultChanged, storedRulesAreNewer, type StoredPage,
} from "../../supabase/functions/check-listing/logic.ts";
import { classify } from "../../supabase/functions/_shared/crawler/classify/index.ts";
import { extract } from "../../supabase/functions/_shared/crawler/extract.ts";
import { CLASSIFIER_VERSION } from "../../supabase/functions/_shared/crawler/types.ts";

const page = (over: Partial<StoredPage> = {}): StoredPage => ({
  id: 1, url: "https://hospital.org/volunteer", host: "hospital.org", system_key: null, page_kind: null,
  etag: null, last_modified: null, content_hash: null, raw_status: "unknown", classifier_version: null,
  manual_lock: false, tier: 2, last_changed_at: null, members: [], host_state: null, ...over,
});

describe("fetchablePages (what the function may ever fetch)", () => {
  it("keeps https pages on their stored host", () => {
    expect(fetchablePages([page()])).toHaveLength(1);
  });
  it("drops http, credentials, host mismatch and garbage", () => {
    const bad = [
      page({ url: "http://hospital.org/v" }),
      page({ url: "https://user:pw@hospital.org/v" }),
      page({ url: "https://other.org/v" }),
      page({ url: "not a url" }),
    ];
    expect(fetchablePages(bad)).toEqual([]);
  });
  it("only the default https port (443)", () => {
    expect(fetchablePages([page({ url: "https://hospital.org:8443/v" })])).toEqual([]);
    expect(fetchablePages([page({ url: "https://hospital.org:22/v" })])).toEqual([]);
    expect(fetchablePages([page({ url: "https://hospital.org:443/v" })])).toHaveLength(1);
  });
  it("never fetches non-public hosts", () => {
    const hosts = ["localhost", "127.0.0.1", "10.0.0.5", "192.168.1.1", "169.254.169.254", "[::1]", "metadata.google.internal", "foo.internal", "foo.local"];
    for (const h of hosts) expect(fetchablePages([page({ url: `https://${h}/x`, host: h.replace(/^\[|\]$/g, "") })]), h).toEqual([]);
  });
  it("de-duplicates and caps at two", () => {
    const a = page({ id: 1, url: "https://hospital.org/a" });
    const out = fetchablePages([a, { ...a, id: 2 }, page({ id: 3, url: "https://hospital.org/b" }), page({ id: 4, url: "https://hospital.org/c" })]);
    expect(out.map((p) => p.id)).toEqual([1, 3]);
  });
});

describe("denialFor", () => {
  it("says checked today without queueing", () => {
    expect(denialFor("cached")).toMatchObject({ message: "Checked today.", queue: false, checkedToday: true });
  });
  it("does not queue transient busy states", () => {
    expect(denialFor("listing_busy").queue).toBe(false);
    expect(denialFor("claim_busy").queue).toBe(false);
    expect(denialFor("host_busy", 7).message).toContain("7 seconds");
  });
  it("tells a signed-out visitor to expect a check soon and to create an account", () => {
    expect(denialFor("signin_required").message).toBe("We'll check this in the next day or so. Create a free account to check instantly and get told when it changes.");
  });
  it("clamps the host-busy wait", () => {
    expect(denialFor("host_busy", 9999).message).toContain("60 seconds");
    expect(denialFor("host_busy", 0).message).toContain("1 seconds");
  });
  it("queues paused, no page, caps and unknown reasons", () => {
    for (const r of ["paused", "no_page", "requester_hour", "requester_day", "global_hour", "global_day", "recent_attempt", "signin_required", "error", "anything_else"]) {
      expect(denialFor(r).queue, r).toBe(true);
    }
    expect(denialFor("paused").message).toBe("Live checks are paused right now. We've queued this one.");
  });
});

describe("requesterKey (signed-in users only; nothing client-controlled)", () => {
  const id = "123e4567-e89b-12d3-a456-426614174000";
  it("is u:<auth user id>", () => {
    expect(requesterKey(id)).toBe(`u:${id}`);
    expect(requesterKey(id.toUpperCase())).toBe(`u:${id}`);
  });
  it("is null for anything that is not a user id (no IP, no header, no anon)", () => {
    for (const bad of [null, undefined, "", "abc", "1.2.3.4", "ip:abc", "u:abc"]) expect(requesterKey(bad as string | null), String(bad)).toBeNull();
  });
});

describe("storedRulesAreNewer", () => {
  it("is true only for a stored classifier_version newer than this code", () => {
    expect(storedRulesAreNewer({ classifier_version: "2099-01-01.1" })).toBe(true);
    expect(storedRulesAreNewer({ classifier_version: CLASSIFIER_VERSION })).toBe(false);
    expect(storedRulesAreNewer({ classifier_version: "2020-01-01.1" })).toBe(false);
    expect(storedRulesAreNewer({ classifier_version: null })).toBe(false);
  });
});

describe("applyUrlAllowed (MEDIUM 6)", () => {
  const own = (u: string | null) => applyUrlAllowed(u, "hospital.org", "https://hospital.org/volunteer");
  it("allows the page's own registrable domain and subdomains", () => {
    expect(own("https://hospital.org/apply")).toBe(true);
    expect(own("https://careers.hospital.org/apply")).toBe(true);
  });
  it("allows a known application platform", () => {
    expect(own("https://www.volgistics.com/ex/portal.dll/ap?FROM=1")).toBe(true);
  });
  it("refuses other sites, look-alikes, credentials, odd schemes and empty links", () => {
    expect(own("https://evil.example/apply")).toBe(false);
    expect(own("https://hospital.org.evil.example/apply")).toBe(false);
    expect(own("https://evil.example/?next=volgistics.com")).toBe(false);
    expect(own("https://volgistics.com.evil.example/x")).toBe(false);
    expect(own("https://user:pw@hospital.org/apply")).toBe(false);
    expect(own("javascript:alert(1)")).toBe(false);
    expect(own(null)).toBe(false);
  });
});

describe("planHostWrite (HIGH 2: never failure counters or blocked_until)", () => {
  const before = { robots_txt: "old", robots_fetched_at: "2026-12-01T00:00:00Z", crawl_delay_s: null, disallow_all: false, failures: 3, blocked_until: null, block_reason: null };
  const snap = (over = {}) => ({ robotsTxt: "User-agent: *", robotsFetchedAt: new Date("2026-12-02T00:00:00Z"), crawlDelayS: 2, disallowAll: false, ...over });
  it("a failed page with no new robots snapshot writes nothing", () => {
    expect(planHostWrite(before, snap({ robotsTxt: null, robotsFetchedAt: null }), false)).toBeNull();
  });
  it("a failed page still stores a robots snapshot that was read, but no counters", () => {
    const w = planHostWrite(before, snap(), false);
    expect(w?.robots?.txt).toBe("User-agent: *");
    expect(w?.resetFailures).toBe(false);
    expect(Object.keys(w ?? {}).sort()).toEqual(["resetFailures", "robots"]);
  });
  it("a successful read resets failures only when there were some", () => {
    expect(planHostWrite(before, snap({ robotsTxt: null, robotsFetchedAt: null }), true)?.resetFailures).toBe(true);
    expect(planHostWrite({ ...before, failures: 0 }, snap({ robotsTxt: null, robotsFetchedAt: null }), true)).toBeNull();
  });
  it("an unchanged snapshot is not rewritten", () => {
    expect(planHostWrite({ ...before, failures: 0 }, snap({ robotsFetchedAt: new Date("2026-12-01T00:00:00Z") }), true)).toBeNull();
  });
});

describe("planSuccess (mirrors the crawler's 200 branch)", () => {
  const html = "<html><head><title>Volunteer</title></head><body><main><h1>Volunteer</h1><p>We are currently accepting volunteer applications. Apply online today.</p></main></body></html>";
  const url = "https://hospital.org/volunteer";
  const run = (p: StoredPage) => {
    const ex = extract(html, url);
    const now = new Date("2026-12-02T12:00:00Z");
    return planSuccess(p, { finalUrl: url, status: 200, etag: null, lastModified: null, durationMs: 50 }, ex, now,
      () => classify(ex.text, url, ex.mainLinks, "2026-12-02", ex.title));
  };
  it("classifies a new page and writes status columns plus a check row", () => {
    const plan = run(page());
    expect(plan.classified).toBe(true);
    expect(plan.patch.classifier_version).toBe(CLASSIFIER_VERSION);
    expect(plan.patch).toHaveProperty("raw_status");
    expect(plan.check).not.toBeNull();
  });
  it("never writes tier or next_check_at (a student's tap must not move the crawl schedule)", () => {
    const plan = run(page());
    expect(plan.patch).not.toHaveProperty("tier");
    expect(plan.patch).not.toHaveProperty("next_check_at");
  });
  it("respects manual_lock: no status columns, an explanatory check row", () => {
    const plan = run(page({ manual_lock: true }));
    expect(plan.patch).not.toHaveProperty("raw_status");
    expect(plan.patch).not.toHaveProperty("evidence");
    expect(plan.check?.error).toBe("manual_lock");
    expect(plan.review).toBeNull();
  });
  it("skips classification when text and rules are unchanged", () => {
    const first = run(page());
    const again = run(page({ content_hash: first.patch.content_hash as string, classifier_version: CLASSIFIER_VERSION }));
    expect(again.classified).toBe(false);
    expect(again.check).toBeNull();
    expect(again.patch).toHaveProperty("checked_at");
  });
});

describe("resultChanged", () => {
  const r = (status: string, apply_url: string | null = null) => ({ status, checked_on: null, scope: null, evidence: null, apply_url });
  it("is true when status or apply link differs", () => {
    expect(resultChanged(r("unknown"), r("accepting"))).toBe(true);
    expect(resultChanged(r("accepting", "a"), r("accepting", "b"))).toBe(true);
  });
  it("is false when the same or missing", () => {
    expect(resultChanged(r("closed"), r("closed"))).toBe(false);
    expect(resultChanged(null, r("closed"))).toBe(false);
  });
});
