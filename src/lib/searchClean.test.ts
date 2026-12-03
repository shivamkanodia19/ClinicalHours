import { describe, expect, it } from "vitest";
import { cleanSearchQuery, matchesQuery } from "./searchMatch";

describe("cleanSearchQuery (round 7: 'volunteer Los Angeles' returned 0)", () => {
  it("strips generic words and keeps the place", () => {
    expect(cleanSearchQuery("volunteer Los Angeles")).toBe("Los Angeles");
    expect(cleanSearchQuery("clinical volunteering in Boston")).toBe("Boston");
    expect(cleanSearchQuery("shadowing opportunities near me")).toBe("");
    expect(cleanSearchQuery("hospital volunteer opportunities in Austin, TX")).toBe("Austin, TX");
  });
  it("keeps hospital when it is the query or part of a name", () => {
    expect(cleanSearchQuery("hospital")).toBe("hospital");
    expect(cleanSearchQuery("Mercy Hospital")).toBe("Mercy Hospital");
  });
  it("the remainder matches a Los Angeles listing by location; the raw query did not", () => {
    expect(matchesQuery("Cedars-Sinai", "Los Angeles, CA", cleanSearchQuery("volunteer Los Angeles"))).toBe(true);
    expect(matchesQuery("Cedars-Sinai", "Los Angeles, CA", "volunteer Los Angeles")).toBe(false);
  });
});
