import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script, no type declarations
import { decideHeartbeat } from "./analytics-heartbeat.mjs";

const healthy = { page_views: 1700, events: 4400, events_all: 12000, signups: 11, signup_events: 6 };

describe("analytics heartbeat decision", () => {
  it("passes a normal 48 hours", () => {
    expect(decideHeartbeat(healthy)).toEqual({ ok: true, problems: [] });
  });

  it("fails when nothing at all was stored (the 26-day outage)", () => {
    const v = decideHeartbeat({ page_views: 0, events: 0, events_all: 0, signups: 0, signup_events: 0 });
    expect(v.ok).toBe(false);
    expect(v.problems[0]).toMatch(/No events of any kind/);
  });

  it("fails and says so when rows exist but all are flagged", () => {
    const v = decideHeartbeat({ ...healthy, page_views: 0, events: 0, events_all: 300 });
    expect(v.ok).toBe(false);
    expect(v.problems[0]).toMatch(/all flagged/);
  });

  it("fails when accounts are created but sign-up events are missing", () => {
    const v = decideHeartbeat({ ...healthy, signups: 10, signup_events: 1 });
    expect(v.ok).toBe(false);
    expect(v.problems.join(" ")).toMatch(/10 accounts.*only 1 sign-up events/);
  });

  it("tolerates undercounting up to half, and ignores tiny samples", () => {
    expect(decideHeartbeat({ ...healthy, signups: 10, signup_events: 5 }).ok).toBe(true);
    expect(decideHeartbeat({ ...healthy, signups: 3, signup_events: 0 }).ok).toBe(true);
  });

  it("treats missing or garbage counts as zero", () => {
    expect(decideHeartbeat({}).ok).toBe(false);
    expect(decideHeartbeat(null).ok).toBe(false);
  });
});
