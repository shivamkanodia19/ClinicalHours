import { describe, expect, it } from "vitest";
import { mergeSavedSnapshot } from "../useSavedOpportunities";

describe("mergeSavedSnapshot", () => {
  it("returns the server snapshot when nothing changed locally", () => {
    expect([...mergeSavedSnapshot(["a", "b"], new Map(), 1)].sort()).toEqual(["a", "b"]);
  });

  it("keeps a save made after the snapshot was requested (stale SELECT must not undo it)", () => {
    const writes = new Map([["c", { t: 5, saved: true }]]);
    expect(mergeSavedSnapshot(["a"], writes, 3).has("c")).toBe(true);
  });

  it("keeps an unsave made after the snapshot was requested", () => {
    const writes = new Map([["a", { t: 5, saved: false }]]);
    expect(mergeSavedSnapshot(["a", "b"], writes, 3).has("a")).toBe(false);
  });

  it("trusts the server for writes older than the request", () => {
    const writes = new Map([["a", { t: 2, saved: false }]]);
    expect(mergeSavedSnapshot(["a"], writes, 3).has("a")).toBe(true);
  });
});
