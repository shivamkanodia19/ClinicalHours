import { describe, expect, it } from "vitest";
import { setupFlags, setupProgress, setupSummary } from "./setupChecklist";

describe("setup checklist", () => {
  it("names the remaining steps", () => {
    const p = setupProgress([true, true, false, false]);
    expect(p).toMatchObject({ done: 2, total: 4, complete: false, remaining: ["log your first shift", "start your journal"] });
    expect(setupSummary(p)).toBe("2 of 4 setup steps done. Left: log your first shift and start your journal.");
  });
  it("names a single remaining step", () => {
    expect(setupSummary(setupProgress([true, true, true, false]))).toBe("3 of 4 setup steps done. Left: start your journal.");
  });
  it("is complete when all four are done", () => {
    const p = setupProgress([true, true, true, true]);
    expect(p.complete).toBe(true);
    expect(p.remaining).toEqual([]);
  });
});

describe("setupFlags", () => {
  it("one logged shift with zero journal entries leaves the journal step open", () => {
    const p = setupProgress(setupFlags({ hasLocation: true, savedCount: 1, totalHours: 4.5, journalCount: 0 }));
    expect(p.done).toBe(3);
    expect(p.complete).toBe(false);
    expect(p.remaining).toEqual(["start your journal"]);
  });
  it("a journal entry completes the last step", () => {
    expect(setupProgress(setupFlags({ hasLocation: true, savedCount: 2, totalHours: 1, journalCount: 1 })).complete).toBe(true);
  });
  it("a journal entry alone does not credit hours or places", () => {
    expect(setupFlags({ hasLocation: false, savedCount: 0, totalHours: 0, journalCount: 3 })).toEqual([false, false, false, true]);
  });
});
