// Failure-mode tests for the run loop: a crash still closes the run row, a deadline stops cleanly, one 404 does not wipe a
// status, and a run that failed everywhere exits non-zero. No network, no database.
import { describe, expect, it } from "vitest";
import { emptyStats, type PageCheck, type PagePatch, type PageRow, type RunStats, type Store } from "../src/db.ts";
import { Fetcher } from "../src/fetch.ts";
import { parseArgs, runCrawl, runProblem } from "../src/run.ts";

const NOW = new Date("2026-12-02T07:17:00Z");

const page = (over: Partial<PageRow> = {}): PageRow => ({
  id: 1, url: "https://hospital.example/volunteer", host: "hospital.example", system_key: "hospital.example", page_kind: "general_volunteer",
  etag: null, last_modified: null, content_hash: "abc", raw_status: "accepting", opens_on: null, closes_on: null, apply_url: null,
  platform: null, min_age: null, evidence: "We are now accepting applications.", confidence: "high", classifier_version: "old",
  manual_lock: false, tier: 3, source: "facility_website", last_changed_at: null, created_at: new Date("2026-10-01T00:00:00Z"),
  http_status: 200, ...over,
});

class FakeStore implements Store {
  readonly dryRun = false;
  saved: { id: number; patch: PagePatch; check: PageCheck | null }[] = [];
  finished: { id: number | null; s: RunStats }[] = [];
  rediscovered: string[] = [];
  requestedSeen: string[][] = [];
  constructor(private due: PageRow[] = [], private failDue = false, private requested: string[] | Error = []) {}
  async requestedOpportunityIds() { if (this.requested instanceof Error) throw this.requested; return this.requested; }
  async prepare() {}
  async systemsToDiscover() { return []; }
  async saveDiscovery() { return []; }
  async duePages(_l?: number, _n?: Date, requested: string[] = []) { this.requestedSeen.push(requested); if (this.failDue) throw new Error("db went away"); return this.due; }
  async loadHost() { return null; }
  async saveHost() {}
  async savePage(id: number, patch: PagePatch, check: PageCheck | null) { this.saved.push({ id, patch, check }); }
  async requestRediscovery(k: string) { this.rediscovered.push(k); }
  async startRun() { return 42; }
  async finishRun(id: number | null, s: RunStats) { this.finished.push({ id, s }); }
}

const fetcherFor = (status: number) => new Fetcher({
  minGapMs: 0,
  fetchImpl: (async (url: string) => (String(url).endsWith("/robots.txt")
    ? new Response("", { status: 404 })
    : new Response("gone", { status, headers: { "content-type": "text/html" } }))) as typeof fetch,
});

describe("student request queue", () => {
  it("passes the requested listing ids to the due-page selection", async () => {
    const store = new FakeStore([page()], false, ["opp-1", "opp-2"]);
    await runCrawl(store, fetcherFor(200), { limit: 10, now: () => NOW });
    expect(store.requestedSeen).toEqual([["opp-1", "opp-2"]]);
  });
  it("a failed queue read does not stop the crawl", async () => {
    const logs: string[] = [];
    const store = new FakeStore([page()], false, new Error("permission denied for function crawl_priority_requests"));
    const stats = await runCrawl(store, fetcherFor(200), { limit: 10, now: () => NOW, log: (s) => logs.push(s) });
    expect(store.requestedSeen).toEqual([[]]);
    expect(stats.pages_due).toBe(1);
    expect(logs.join("\n")).toMatch(/could not read the student request queue/);
  });
});

describe("404 handling", () => {
  it("the first 404 keeps a real status and retries tomorrow; the second drops it", async () => {
    const first = new FakeStore([page({ http_status: 200 })]);
    await runCrawl(first, fetcherFor(404), { limit: 10, now: () => NOW });
    expect(first.saved).toHaveLength(1);
    expect(first.saved[0].patch.raw_status).toBeUndefined();          // status untouched
    expect(first.saved[0].patch.next_check_at!.getTime()).toBe(Date.parse("2026-12-03T00:00:00Z"));
    expect(first.saved[0].check?.error).toBe("http_404_first");
    expect(first.rediscovered).toEqual([]);

    const second = new FakeStore([page({ http_status: 404 })]);
    await runCrawl(second, fetcherFor(404), { limit: 10, now: () => NOW });
    expect(second.saved[0].patch.raw_status).toBe("unknown");
    expect(second.saved[0].patch.tier).toBe(4);
    expect(second.rediscovered).toEqual(["hospital.example"]);
  });

  it("a page that never had a status is parked on the first 404 as before", async () => {
    const s = new FakeStore([page({ raw_status: "unknown", http_status: 200 })]);
    await runCrawl(s, fetcherFor(404), { limit: 10, now: () => NOW });
    expect(s.saved[0].patch.raw_status).toBe("unknown");
    expect(s.saved[0].patch.tier).toBe(4);
  });

  it("a server error never changes the stored status", async () => {
    const s = new FakeStore([page()]);
    await runCrawl(s, fetcherFor(503), { limit: 10, now: () => NOW });
    expect(s.saved[0].patch.raw_status).toBeUndefined();
    expect(s.saved[0].check?.new_status).toBeNull();
  });
});

describe("partial-run safety", () => {
  it("a crash in a phase still closes the run row, counted as an error, and rethrows", async () => {
    const s = new FakeStore([], true);
    await expect(runCrawl(s, fetcherFor(200), { limit: 10, now: () => NOW })).rejects.toThrow("db went away");
    expect(s.finished).toHaveLength(1);
    expect(s.finished[0].id).toBe(42);
    expect(s.finished[0].s.errors).toBe(1);
  });

  it("a time limit stops new work, leaves the rest due, and closes the run normally", async () => {
    let t = NOW.getTime();
    const due = [page({ id: 1 }), page({ id: 2, url: "https://hospital.example/b" })];
    const s = new FakeStore(due);
    const lines: string[] = [];
    const clock = () => { const d = new Date(t); t += 60_000; return d; };     // each look at the clock costs one minute
    await runCrawl(s, fetcherFor(404), { limit: 10, now: clock, maxMinutes: 2, log: (l) => lines.push(l) });
    expect(s.saved.length).toBeLessThan(due.length);
    expect(s.finished).toHaveLength(1);
    expect(lines.some((l) => l.startsWith("warning: time limit"))).toBe(true);
  });
});

describe("exit health", () => {
  const stats = (o: Partial<RunStats>): RunStats => ({ ...emptyStats(), ...o });
  it("fails when many pages were due and none was fetched", () => {
    expect(runProblem(stats({ pages_due: 700, errors: 700 }))).toMatch(/runner may be blocked/);
    expect(runProblem(stats({ pages_due: 100, fetched: 30, errors: 70 }))).toMatch(/over 60%/);
  });
  it("passes a normal run, a tiny run and an empty run", () => {
    expect(runProblem(stats({ pages_due: 700, fetched: 640, not_modified: 20, errors: 40 }))).toBeNull();
    expect(runProblem(stats({ pages_due: 5, errors: 5 }))).toBeNull();
    expect(runProblem(stats({}))).toBeNull();
  });
  it("parses and validates --max-minutes", () => {
    expect(parseArgs(["--max-minutes", "75"]).maxMinutes).toBe(75);
    expect(parseArgs(["--max-minutes=30"]).maxMinutes).toBe(30);
    expect(parseArgs([]).maxMinutes).toBeUndefined();
    expect(() => parseArgs(["--max-minutes", "abc"])).toThrow();
    expect(() => parseArgs(["--max-minutes", "0"])).toThrow();
  });
});
