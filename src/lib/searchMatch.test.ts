import { describe, expect, it } from "vitest";
import { matchRank, rankByMatch, tokenFilter } from "./searchMatch";

describe("searchMatch", () => {
  it("short tokens are word-start only", () => {
    expect(tokenFilter("osu")).not.toContain("%osu%");
    expect(tokenFilter("osu")).toContain("name.ilike.% osu%");
    expect(tokenFilter("hospital")).toBe("name.ilike.%hospital%,location.ilike.%hospital%");
  });
  it("ranks name-start, then word-start, then the rest", () => {
    const rows = [{ name: "Columbus Osu Total" }, { name: "Neurosurgery Group" }, { name: "OSU Wexner" }];
    expect(rankByMatch(rows, "osu").map((r) => r.name)).toEqual(["OSU Wexner", "Columbus Osu Total", "Neurosurgery Group"]);
    expect(matchRank("Ammonoosuc Health", "osu")).toBe(2);
  });
});
