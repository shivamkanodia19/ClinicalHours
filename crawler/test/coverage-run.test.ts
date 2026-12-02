// The run loop stores which member facilities a fetched page speaks for, and keeps saved / positive pages off the monthly tier.
import { describe, expect, it } from "vitest";
import { computeTier } from "../src/scheduler.ts";
import { Fetcher } from "../src/fetch.ts";
import { runCrawl } from "../src/run.ts";
import type { CoverageRow, PageCheck, PagePatch, PageRow, RunStats, Store } from "../src/db.ts";
import type { Member } from "../src/coverage.ts";

const NOW = new Date("2026-12-02T07:17:00Z");

describe("priority pages", () => {
  const base = { page_kind: "general_volunteer" as const, raw_status: "unknown" as const, opens_on: null, closes_on: null, partner_linked: false,
    last_changed_at: new Date("2026-01-01T00:00:00Z"), created_at: new Date("2025-10-01T00:00:00Z"), blocked: false, not_found: false };
  it("an unchanged page falls to the monthly tier unless it is saved or positive", () => {
    expect(computeTier(base, NOW)).toBe(4);
    expect(computeTier({ ...base, priority: true }, NOW)).toBe(3);
  });
  it("a blocked priority page still goes monthly", () => {
    expect(computeTier({ ...base, priority: true, blocked: true }, NOW)).toBe(4);
  });
});

describe("coverage is stored with the page", () => {
  const html = `<html><title>Volunteer</title><body><main><h1>Volunteer</h1><p>We are currently accepting volunteer applications for Beverly Hospital and Addison Gilbert Hospital.</p></main></body></html>`;
  const fetcher = () => new Fetcher({ minGapMs: 0, fetchImpl: (async (u: string) => String(u).endsWith("/robots.txt")
    ? new Response("", { status: 404 }) : new Response(html, { status: 200, headers: { "content-type": "text/html" } })) as typeof fetch });
  const members: Member[] = [
    { id: "00000000-0000-0000-0000-000000000001", scope: "system", name: "Addison Gilbert Hospital", city: "Gloucester", state_code: "MA", website_host: "beverlyhospital.org" },
    { id: "00000000-0000-0000-0000-000000000002", scope: "system", name: "BayRidge Hospital", city: "Lynn", state_code: "MA", website_host: "beverlyhospital.org" },
  ];
  class S implements Store {
    readonly dryRun = false; coverage: CoverageRow[] | undefined; patch: PagePatch | undefined;
    async prepare() {} async systemsToDiscover() { return []; } async saveDiscovery() { return []; }
    async duePages(): Promise<PageRow[]> {
      return [{ id: 7, url: "https://beverlyhospital.org/volunteer", host: "beverlyhospital.org", system_key: "beverlyhospital.org", page_kind: "general_volunteer",
        etag: null, last_modified: null, content_hash: null, raw_status: "unknown", opens_on: null, closes_on: null, apply_url: null, platform: null, min_age: null,
        evidence: null, confidence: null, classifier_version: null, manual_lock: false, tier: 3, source: "facility_website", last_changed_at: null,
        created_at: new Date("2026-10-01T00:00:00Z"), http_status: 200 }];
    }
    async loadHost() { return null; } async saveHost() {}
    async savePage(_id: number, patch: PagePatch, _c: PageCheck | null, _r: string | null, coverage?: CoverageRow[]) { this.coverage = coverage; this.patch = patch; }
    async membersOfPage() { return members; }
    async requestRediscovery() {} async startRun() { return 1; } async finishRun(_id: number | null, _s: RunStats) {}
  }
  it("the page names Addison Gilbert but not BayRidge", async () => {
    const s = new S();
    await runCrawl(s, fetcher(), { limit: 5, now: () => NOW });
    expect(s.patch?.raw_status).toBe("accepting");
    expect(Object.fromEntries((s.coverage ?? []).map((c) => [c.opportunity_id.slice(-1), c.coverage]))).toEqual({ 1: "named", 2: "unverified" });
  });
});
