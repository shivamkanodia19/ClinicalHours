import { describe, expect, it } from "vitest";
import { setupProgress, setupSummary } from "./setupChecklist";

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
