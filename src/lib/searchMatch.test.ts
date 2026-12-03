import { describe, expect, it } from "vitest";
import { abbreviateTrailingState, matchRank, matchesQuery, nameSearchFilter, rankByMatch, tokenFilter } from "./searchMatch";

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

describe("searchMatch round 4", () => {
  it("matchesQuery applies the word-start rule to RPC rows", () => {
    expect(matchesQuery("Urosurgical Associates", "Boston, MA", "osu")).toBe(false);
    expect(matchesQuery("Ammonoosuc Health", "Littleton, NH", "osu")).toBe(false);
    expect(matchesQuery("OSU Wexner Medical Center", "Columbus, OH", "osu")).toBe(true);
    expect(matchesQuery("Columbus Osu Total", "Columbus, OH", "osu")).toBe(true);
    expect(matchesQuery("St. David's", "Austin, TX", "austin tx")).toBe(true);
    expect(matchesQuery("St. David's", "Austin, TX", "austin ny")).toBe(false);
    expect(matchesQuery("Mayo Hospital", "Rochester, MN", "ospital")).toBe(true);
  });
  it("name-only filters skip the location columns", () => {
    expect(tokenFilter("osu", { nameOnly: true })).not.toContain("location");
    expect(tokenFilter("hospital", { nameOnly: true })).toBe("name.ilike.%hospital%");
    expect(nameSearchFilter("")).toBeNull();
    expect(nameSearchFilter("osu")).toContain("name.ilike.% osu%");
    expect(nameSearchFilter("osu col")).toMatch(/^and\(or\(/);
  });
});

describe("searchMatch reliability batch C", () => {
  it("turns a trailing state name into its code", () => {
    expect(abbreviateTrailingState("Houston, Texas")).toBe("Houston, tx");
    expect(abbreviateTrailingState("houston texas")).toBe("houston tx");
    expect(abbreviateTrailingState("Albany New York")).toBe("Albany ny");
    expect(abbreviateTrailingState("Charleston West Virginia")).toBe("Charleston wv");
    expect(abbreviateTrailingState("Kansas City Kansas")).toBe("Kansas City ks");
  });
  it("leaves a state name alone when it starts the query or is the whole query", () => {
    expect(abbreviateTrailingState("Texas Children's")).toBe("Texas Children's");
    expect(abbreviateTrailingState("Washington Hospital Center")).toBe("Washington Hospital Center");
    expect(abbreviateTrailingState("Texas")).toBe("Texas");
    expect(abbreviateTrailingState("West Virginia")).toBe("West Virginia");
    expect(abbreviateTrailingState("")).toBe("");
  });
  it("accepts saint/st and mount/mt spellings as whole words", () => {
    expect(tokenFilter("saint")).toContain("name.ilike.st.%");
    expect(tokenFilter("st")).toContain("name.ilike.% saint %");
    expect(tokenFilter("mount", { nameOnly: true })).toContain("name.ilike.mt.%");
    expect(tokenFilter("hospital")).toBe("name.ilike.%hospital%,location.ilike.%hospital%");
    expect(matchesQuery("St. Jude Children's Research Hospital", "Memphis, TN", "saint jude")).toBe(true);
    expect(matchesQuery("Saint Jude Medical Center", "Fullerton, CA", "st jude")).toBe(true);
    expect(matchesQuery("Mt. Sinai Hospital", "New York, NY", "mount sinai")).toBe(true);
    expect(matchesQuery("Stanford Jude Clinic", "Palo Alto, CA", "saint jude")).toBe(false);
  });
});
