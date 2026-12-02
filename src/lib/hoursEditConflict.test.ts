import { describe, expect, it } from "vitest";
import { editOutcome } from "./hoursEditConflict";

describe("editOutcome", () => {
  it("saved when the guarded update matched", () => {
    expect(editOutcome(1, true, null)).toBe("saved");
  });
  it("an unmatched guarded update on a row that still exists means another tab changed it (Sam)", () => {
    expect(editOutcome(0, true, true)).toBe("changed_elsewhere");
  });
  it("an unmatched update on a row that is gone means it was deleted", () => {
    expect(editOutcome(0, true, false)).toBe("deleted");
    expect(editOutcome(0, false, null)).toBe("deleted");
  });
  it("an unguarded 'save anyway' never reports a conflict", () => {
    expect(editOutcome(0, false, true)).toBe("deleted");
    expect(editOutcome(1, false, null)).toBe("saved");
  });
});
