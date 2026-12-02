import { describe, expect, it } from "vitest";
import { momentsSummary } from "./HoursLogMoments";

describe("momentsSummary", () => {
  it("says how many sessions have notes so an unlabeled short list is never mistaken for all sessions", () => {
    expect(momentsSummary([{ moment: "Held a hand" }, { moment: "" }, { moment: "  " }])).toBe("3 sessions, 1 with a note");
    expect(momentsSummary([{ moment: "" }])).toBe("1 session, 0 with notes");
    expect(momentsSummary([{ moment: "a" }, { moment: "b" }])).toBe("2 sessions, 2 with notes");
  });
});
