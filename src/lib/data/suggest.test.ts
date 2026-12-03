import { describe, expect, it } from "vitest";
import { schoolState, suggestOptions } from "./suggest";
import { COMMON_UNIVERSITIES } from "./universities";

describe("suggestOptions", () => {
  it("finds schools the datalist never matched", () => {
    expect(suggestOptions("University of Illinois Chi", COMMON_UNIVERSITIES)[0]).toBe("University of Illinois Chicago");
    expect(suggestOptions("ohio state", COMMON_UNIVERSITIES)).toContain("Ohio State University");
    expect(suggestOptions("OHIO STATE", COMMON_UNIVERSITIES)).toContain("Ohio State University");
  });
  it("matches abbreviations and short names", () => {
    expect(suggestOptions("UIC", COMMON_UNIVERSITIES)[0]).toBe("University of Illinois Chicago");
    expect(suggestOptions("osu", COMMON_UNIVERSITIES)).toContain("Ohio State University");
    expect(suggestOptions("ucla", COMMON_UNIVERSITIES)[0]).toBe("University of California, Los Angeles");
    expect(suggestOptions("penn state", COMMON_UNIVERSITIES)[0]).toBe("Pennsylvania State University");
    expect(suggestOptions("UT Austin", COMMON_UNIVERSITIES)[0]).toBe("University of Texas at Austin");
  });
  it("matches substrings and ignores punctuation", () => {
    expect(suggestOptions("chapel hill", COMMON_UNIVERSITIES)[0]).toBe("University of North Carolina at Chapel Hill");
    expect(suggestOptions("st louis", COMMON_UNIVERSITIES)).toContain("Washington University in St. Louis");
  });
  it("returns nothing for empty input, exact matches or unknown schools", () => {
    expect(suggestOptions("", COMMON_UNIVERSITIES)).toEqual([]);
    expect(suggestOptions("Yale University", COMMON_UNIVERSITIES)).not.toContain("Yale University");
    expect(suggestOptions("Zzyzx College of Nothing", COMMON_UNIVERSITIES)).toEqual([]);
  });
});

describe("suggestOptions: systems and home state", () => {
  it('"UT" lists UT campuses before Tennessee, Utah and Dartmouth', () => {
    const r = suggestOptions("UT", COMMON_UNIVERSITIES);
    expect(r).toContain("University of Texas at Dallas");
    expect(r.slice(0, 6).every((s) => s.startsWith("University of Texas"))).toBe(true);
    expect(r).not.toContain("Dartmouth College");
  });
  it("puts a Texas student's UT campuses first and a Tennessee student's UT first", () => {
    expect(suggestOptions("ut", COMMON_UNIVERSITIES, 3, "TX").every((s) => s.startsWith("University of Texas"))).toBe(true);
    expect(suggestOptions("ut", COMMON_UNIVERSITIES, 6, "Tennessee")[0]).toBe("University of Tennessee");
  });
  it("finds named campuses and other systems", () => {
    expect(suggestOptions("UT Dallas", COMMON_UNIVERSITIES)[0]).toBe("University of Texas at Dallas");
    expect(suggestOptions("UTEP", COMMON_UNIVERSITIES)[0]).toBe("University of Texas at El Paso");
    expect(suggestOptions("UTRGV", COMMON_UNIVERSITIES)[0]).toBe("University of Texas Rio Grande Valley");
    expect(suggestOptions("UC", COMMON_UNIVERSITIES).every((s) => s.startsWith("University of California"))).toBe(true);
    expect(suggestOptions("CSU", COMMON_UNIVERSITIES).length).toBeGreaterThan(3);
    expect(suggestOptions("SUNY", COMMON_UNIVERSITIES)).toContain("Stony Brook University");
    expect(suggestOptions("CUNY", COMMON_UNIVERSITIES)).toContain("Hunter College");
  });
  it("reads a school's state from its name or the table", () => {
    expect(schoolState("University of Texas at Dallas")).toBe("TX");
    expect(schoolState("West Virginia University")).toBe("WV");
    expect(schoolState("Washington University in St. Louis")).toBe("MO");
    expect(schoolState("Rice University")).toBe("TX");
  });
});
