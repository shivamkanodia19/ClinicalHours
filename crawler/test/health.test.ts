import { describe, expect, it } from "vitest";
import { evaluateHeartbeat, summarizeSpotcheck, type HeartbeatInput, type RunRow, type SpotResult } from "../src/health.ts";

const NOW = new Date("2026-12-03T11:00:00Z");
const run = (over: Partial<RunRow> = {}): RunRow => ({
  id: 12, started_at: "2026-12-03T07:17:00Z", finished_at: "2026-12-03T08:20:00Z", pages_due: 500, fetched: 480, not_modified: 10, errors: 20, git_sha: "aaa", ...over,
});
const input = (over: Partial<HeartbeatInput> = {}): HeartbeatInput => ({ now: NOW, runs: [run(), run({ id: 11, finished_at: "2026-12-02T08:20:00Z" })], dueNow: 100, positiveNow: 300, gained: 5, lost: 3, ...over });

describe("heartbeat", () => {
  it("passes on a normal day", () => {
    const v = evaluateHeartbeat(input());
    expect(v.ok).toBe(true);
    expect(v.problems).toEqual([]);
  });
  it("fails when the last successful run is too old (scheduled run never started)", () => {
    const v = evaluateHeartbeat(input({ now: new Date("2026-12-05T11:00:00Z") }));
    expect(v.ok).toBe(false);
    expect(v.problems[0]).toMatch(/skipped or died/);
  });
  it("checks the directory refresh age when given, even with no crawl run", () => {
    expect(evaluateHeartbeat(input({ directoryRefreshedAt: "2026-12-03T06:10:00Z" })).ok).toBe(true);
    expect(evaluateHeartbeat(input({ directoryRefreshedAt: "2026-12-02T18:10:00Z" })).problems.join()).toMatch(/directory refresh last succeeded 17 h ago/);
    expect(evaluateHeartbeat(input({ directoryRefreshedAt: null })).problems.join()).toMatch(/never succeeded/);
    expect(evaluateHeartbeat(input({ runs: [], directoryRefreshedAt: "2026-12-01T00:00:00Z" })).problems.join()).toMatch(/directory refresh/);
    expect(evaluateHeartbeat(input()).notes.join()).not.toMatch(/directory refresh/);
  });
  it("checks pg_cron jobs when given: latest failed or switched off is a problem, an old failure is a note", () => {
    const job = (o = {}) => ({ jobname: "directory_refresh_entries", active: true, last_status: "succeeded", failed_24h: 0, ...o });
    expect(evaluateHeartbeat(input({ cronJobs: [job(), job({ jobname: "run_retention_weekly", last_status: null })] })).ok).toBe(true);
    expect(evaluateHeartbeat(input({ cronJobs: [job({ last_status: "failed", failed_24h: 2 })] })).problems.join()).toMatch(/directory_refresh_entries: the latest run failed \(2 failed/);
    expect(evaluateHeartbeat(input({ cronJobs: [job({ active: false })] })).problems.join()).toMatch(/switched off/);
    const recovered = evaluateHeartbeat(input({ cronJobs: [job({ failed_24h: 1 })] }));
    expect(recovered.ok).toBe(true);
    expect(recovered.notes.join()).toMatch(/1 failed run/);
    expect(evaluateHeartbeat(input()).problems).toEqual([]);   // not checked when absent
  });
  it("fails when there is no run at all, or none crawled anything", () => {
    expect(evaluateHeartbeat(input({ runs: [] })).ok).toBe(false);
    expect(evaluateHeartbeat(input({ runs: [run({ fetched: 0, not_modified: 0, errors: 9 })] })).problems.join()).toMatch(/none of the recent runs crawled/);
  });
  it("fails when the latest run crawled 0 pages although pages were due", () => {
    const v = evaluateHeartbeat(input({ runs: [run({ fetched: 0, not_modified: 0 }), run({ id: 11, finished_at: "2026-12-03T00:30:00Z" })] }));
    expect(v.problems.join()).toMatch(/crawled 0 pages/);
  });
  it("fails on a high error rate but not a small run", () => {
    expect(evaluateHeartbeat(input({ runs: [run({ errors: 250 })] })).problems.join()).toMatch(/errors for 500 due pages/);
    expect(evaluateHeartbeat(input({ runs: [run({ pages_due: 8, fetched: 3, errors: 5 })] })).ok).toBe(true);
  });
  it("fails on a backlog", () => {
    expect(evaluateHeartbeat(input({ dueNow: 2500 })).problems.join()).toMatch(/falling behind/);
  });
  it("fails when the positive share swings in one run with the same code, only notes it when the code changed", () => {
    const swing = { positiveNow: 200, gained: 0, lost: 100 };
    expect(evaluateHeartbeat(input(swing)).problems.join()).toMatch(/possible site-wide breakage/);
    const changed = evaluateHeartbeat(input({ ...swing, runs: [run({ git_sha: "bbb" }), run({ id: 11, finished_at: "2026-12-02T08:20:00Z" })] }));
    expect(changed.ok).toBe(true);
    expect(changed.notes.join()).toMatch(/reclassification is expected/);
  });
  it("ignores a small absolute swing", () => {
    expect(evaluateHeartbeat(input({ positiveNow: 20, gained: 0, lost: 6 })).ok).toBe(true);
  });
});

const spot = (over: Partial<SpotResult> = {}): SpotResult => ({
  label: "Facility", url: "https://x.org/volunteer", fetched: true, storedStatus: "rolling", freshStatus: "rolling", storedCoverage: "named", freshCoverage: "named", ...over,
});
describe("spot-check", () => {
  const many = (n: number, over: Partial<SpotResult> = {}) => Array.from({ length: n }, () => spot(over));
  it("passes when nothing moved", () => expect(summarizeSpotcheck(many(25)).ok).toBe(true));
  it("fails above the flip threshold", () => {
    const s = summarizeSpotcheck([...many(15), ...many(10, { freshStatus: "unknown" })]);
    expect(s.flips).toHaveLength(10);
    expect(s.ok).toBe(false);
  });
  it("fails when sources stop being about the facility", () => {
    const s = summarizeSpotcheck([...many(21), ...many(4, { freshCoverage: "unverified" })]);
    expect(s.lostCoverage).toHaveLength(4);
    expect(s.problems.join()).toMatch(/no longer about the facility/);
  });
  it("fetch failures are not flips, and a mostly unreachable sample proves nothing", () => {
    const s = summarizeSpotcheck([...many(8), ...many(17, { fetched: false, freshStatus: undefined })]);
    expect(s.flips).toHaveLength(0);
    expect(s.ok).toBe(false);
    expect(s.problems[0]).toMatch(/proves nothing/);
  });
});
