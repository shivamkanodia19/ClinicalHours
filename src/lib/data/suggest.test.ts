import { describe, expect, it } from "vitest";
import { suggestOptions } from "./suggest";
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
