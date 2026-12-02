import { describe, expect, it } from "vitest";
import {
  clientIp, denialFor, fetchablePages, planSuccess, requesterKey, resultChanged, type StoredPage,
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
    expect(denialFor("host_busy", 7).message).toContain("7 seconds");
  });
  it("clamps the host-busy wait", () => {
    expect(denialFor("host_busy", 9999).message).toContain("60 seconds");
    expect(denialFor("host_busy", 0).message).toContain("1 seconds");
  });
  it("queues paused, no page, caps and unknown reasons", () => {
    for (const r of ["paused", "no_page", "requester_hour", "requester_day", "global_hour", "global_day", "error", "anything_else"]) {
      expect(denialFor(r).queue, r).toBe(true);
    }
    expect(denialFor("paused").message).toBe("Live checks are paused right now. We've queued this one.");
  });
});

describe("requesterKey", () => {
  it("uses the user id when signed in", async () => {
    expect(await requesterKey("abc", "1.2.3.4", "pepper")).toBe("u:abc");
  });
  it("hashes the address with the pepper and never leaks it", async () => {
    const k = await requesterKey(null, "1.2.3.4", "pepper");
    expect(k).toMatch(/^ip:[0-9a-f]{24}$/);
    expect(k).not.toContain("1.2.3.4");
    expect(await requesterKey(null, "1.2.3.4", "pepper")).toBe(k);
    expect(await requesterKey(null, "1.2.3.4", "other")).not.toBe(k);
    expect(await requesterKey(null, "1.2.3.5", "pepper")).not.toBe(k);
  });
  it("still returns a stable key without an address", async () => {
    expect(await requesterKey(null, null, "p")).toMatch(/^ip:/);
  });
});

describe("clientIp", () => {
  const h = (o: Record<string, string>) => ({ get: (n: string) => o[n] ?? null });
  it("takes the first address in the chain", () => {
    expect(clientIp(h({ "x-forwarded-for": "9.9.9.9, 10.0.0.1" }))).toBe("9.9.9.9");
    expect(clientIp(h({}))).toBeNull();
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
