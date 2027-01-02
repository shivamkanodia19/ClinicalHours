import { describe, expect, it } from "vitest";
import { groupByState, openSearchHref, splitOpenings } from "./openings";

const item = (status: string, program = "general_volunteer", stateName: string | null = "Texas") => ({ status, program, stateName });

describe("splitOpenings", () => {
  it("lists rolling programs and keeps high school programs apart", () => {
    const s = splitOpenings([
      item("accepting"), item("opening_soon"), item("rolling"), item("rolling", "student_volunteer"),
      item("accepting", "teen_volunteer"), item("rolling", "teen_volunteer"),
    ]);
    expect([s.accepting.length, s.soon.length, s.rolling.length, s.teen.length]).toEqual([1, 1, 2, 2]);
  });
});

describe("groupByState", () => {
  it("sorts states A to Z with unplaced last", () => {
    const groups = groupByState([item("rolling", "x", null), item("rolling"), item("rolling", "x", "Ohio"), item("rolling")]);
    expect(groups.map(([s, l]) => [s, l.length])).toEqual([["Ohio", 1], ["Texas", 2], ["Other", 1]]);
  });
});

describe("openSearchHref", () => {
  it("uses the filter that includes rolling", () => {
    expect(openSearchHref("TX")).toBe("/opportunities?open=1&state=TX");
    expect(openSearchHref("TX", "Fort Worth")).toBe("/opportunities?open=1&state=TX&q=Fort%20Worth");
  });
});
