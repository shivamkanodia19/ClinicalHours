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

import { beginEdit, conflictFound, reloadFromLatest, saveAnyway, savedWith } from "./hoursEditConflict";

/** A one-row "server" with the updated_at guard, to play the two-tab story through the state machine. */
function fakeRow(initial: string) {
  let stamp = initial;
  let n = 0;
  return {
    stamp: () => stamp,
    otherTabSaves: () => (stamp = `T${++n + 1}`),
    /** Guarded update: matches only when the guard equals the row's current stamp. Returns rows changed. */
    update: (guard: string | null) => {
      if (guard !== null && guard !== stamp) return 0;
      stamp = `T${++n + 100}`;
      return 1;
    },
  };
}

describe("two-tab edit: conflict state machine (round 6, Ethan)", () => {
  it("Save anyway saves once, with the fresh stamp, and does not raise the warning again", () => {
    const row = fakeRow("T1");
    let g = beginEdit(row.stamp());
    row.otherTabSaves(); // the other tab saves first
    expect(editOutcome(row.update(g.stamp), g.stamp !== null, true)).toBe("changed_elsewhere");
    g = conflictFound(g, row.stamp());
    g = saveAnyway(g);
    expect(g).toEqual({ stamp: row.stamp(), conflict: null });
    expect(editOutcome(row.update(g.stamp), g.stamp !== null, true)).toBe("saved");
  });

  it("Reload moves the guard to the newest row, so the next Save is not a conflict", () => {
    const row = fakeRow("T1");
    let g = beginEdit(row.stamp());
    row.otherTabSaves();
    expect(row.update(g.stamp)).toBe(0);
    g = conflictFound(g, row.stamp());
    g = reloadFromLatest(g);
    expect(g.conflict).toBeNull();
    expect(g.stamp).toBe(row.stamp());
    expect(editOutcome(row.update(g.stamp), true, true)).toBe("saved");
  });

  it("without Reload the old stamp keeps conflicting (why the warning used to repeat)", () => {
    const row = fakeRow("T1");
    const g = beginEdit(row.stamp());
    row.otherTabSaves();
    expect(row.update(g.stamp)).toBe(0);
    expect(row.update(g.stamp)).toBe(0);
  });

  it("a third write after Save anyway is a new conflict with its own stamp", () => {
    const row = fakeRow("T1");
    let g = beginEdit(row.stamp());
    row.otherTabSaves();
    g = saveAnyway(conflictFound(g, row.stamp()));
    row.otherTabSaves(); // another save lands before ours
    expect(row.update(g.stamp)).toBe(0);
    g = conflictFound(g, row.stamp());
    expect(g.conflict?.latest).toBe(row.stamp());
  });

  it("reload and save anyway with no conflict recorded change nothing", () => {
    const g = beginEdit("T1");
    expect(reloadFromLatest(g)).toBe(g);
    expect(saveAnyway(g)).toBe(g);
    expect(savedWith("T9")).toEqual({ stamp: "T9", conflict: null });
  });
});
