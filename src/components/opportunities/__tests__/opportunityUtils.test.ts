import { describe, expect, it } from "vitest";
import {
  cleanHours,
  displayName,
  requirementsBoilerplate,
  formatLocation,
  humanizeDescription,
  ensureHttps,
  formatDistance,
  formatNear,
  haversineMiles,
  hostOf,
  opportunityPath,
  parseLocation,
  parseNear,
  parseZip,
  resolveNear,
} from "../opportunityUtils";

describe("opportunityUtils", () => {
  it("ensureHttps adds a scheme only when missing", () => {
    expect(ensureHttps("example.org")).toBe("https://example.org");
    expect(ensureHttps("http://example.org")).toBe("http://example.org");
    expect(ensureHttps("")).toBe("");
  });

  it("hostOf strips www and tolerates bad input", () => {
    expect(hostOf("www.hospital.org/volunteer")).toBe("hospital.org");
    expect(hostOf(null)).toBeNull();
    expect(hostOf("not a url with spaces")).toBeNull();
  });

  it("parseLocation splits city and state", () => {
    expect(parseLocation("Austin, TX")).toEqual({ city: "Austin", state: "TX" });
    expect(parseLocation("Somewhere")).toEqual({ city: "Somewhere", state: null });
    expect(parseLocation(null)).toEqual({ city: "", state: null });
  });

  it("opportunityPath prefers slug over id", () => {
    expect(opportunityPath({ slug: "st-davids-austin-tx", id: "1" })).toBe("/opportunities/st-davids-austin-tx");
    expect(opportunityPath({ slug: null, id: "abc" })).toBe("/opportunities/abc");
  });

  it("cleanHours hides machine-looking values", () => {
    expect(cleanHours("4-8 hours/week")).toBe("4-8 hours/week");
    expect(cleanHours("30.267153")).toBeNull();
    expect(cleanHours("  ")).toBeNull();
  });

  it("formatDistance rounds sensibly", () => {
    expect(formatDistance(0.04)).toBe("< 0.1 mi");
    expect(formatDistance(0.4)).toBe("0.4 mi");
    expect(formatDistance(3.25)).toBe("3.3 mi");
    expect(formatDistance(42.6)).toBe("43 mi");
    expect(formatDistance(null)).toBeNull();
  });

  it("haversineMiles is roughly right for Austin to Dallas", () => {
    const d = haversineMiles(30.2672, -97.7431, 32.7767, -96.797);
    expect(d).toBeGreaterThan(175);
    expect(d).toBeLessThan(190);
  });

  it("parseNear and formatNear round-trip with coarse precision", () => {
    expect(parseNear("30.27,-97.74")).toEqual({ lat: 30.27, lng: -97.74 });
    expect(parseNear("200,10")).toBeNull();
    expect(parseNear("abc")).toBeNull();
    expect(formatNear({ lat: 30.26715, lng: -97.74306 })).toBe("30.27,-97.74");
  });
});

describe("display cleanup", () => {
  it("cleans names", () => {
    expect(displayName("@heart Hospice")).toBe("Heart Hospice");
    expect(displayName("_bluestone Health Center")).toBe("Bluestone Health Center");
    expect(displayName("1 Care Hospice")).toBe("1 Care Hospice");
    expect(displayName(null)).toBe("");
    expect(displayName("Columbus Va Ambulatory Care Center")).toBe("Columbus VA Ambulatory Care Center");
    expect(displayName("Osu Total Care")).toBe("OSU Total Care");
    expect(displayName("Usaf Academy Clinic")).toBe("USAF Academy Clinic");
    expect(displayName("Harris Ctyhosp Dist")).toBe("Harris Ctyhosp Dist");
    expect(displayName("Vance Clinic")).toBe("Vance Clinic");
    expect(displayName("10Th Medical Group")).toBe("10th Medical Group");
  });
  it("adds the state only when missing", () => {
    expect(formatLocation("Austin", "TX")).toBe("Austin, TX");
    expect(formatLocation("Austin, TX", "TX")).toBe("Austin, TX");
    expect(formatLocation("Austin", null)).toBe("Austin");
  });
  it("humanizes raw hospital fields", () => {
    expect(humanizeDescription("General Acute Care Hospital. Ownership: Proprietary. Beds: 22. Helipad: Y. Trauma: III")).toBe(
      "General Acute Care Hospital. For-profit. 22 beds. Helipad on site. Trauma center, level III.",
    );
    expect(humanizeDescription("General Acute Care Hospital. Ownership: Non-profit. Helipad: N")).toBe(
      "General Acute Care Hospital. Non-profit.",
    );
    expect(humanizeDescription("Plain text.")).toBe("Plain text.");
  });

  it("parseZip accepts only 5-digit ZIPs (optionally ZIP+4)", () => {
    expect(parseZip("08540")).toBe("08540");
    expect(parseZip(" 08540-1234 ")).toBe("08540");
    expect(parseZip("0854")).toBeNull();
    expect(parseZip("Houston 77030")).toBeNull();
    expect(parseZip(null)).toBeNull();
  });

  describe("resolveNear", () => {
    const a = { lat: 1, lng: 2 };
    const b = { lat: 3, lng: 4 };
    const c = { lat: 5, lng: 6 };
    const base = { urlNear: null, zip: null, zipLoc: null, homeLoc: null, stateCode: "", sortAz: false };
    it("prefers an explicit ?near, then a ZIP, then the profile city", () => {
      expect(resolveNear({ ...base, urlNear: a, zip: "08540", zipLoc: b, homeLoc: c })).toEqual({ near: a, kind: "you" });
      expect(resolveNear({ ...base, zip: "08540", zipLoc: b, homeLoc: c })).toEqual({ near: b, kind: "zip" });
      expect(resolveNear({ ...base, homeLoc: c })).toEqual({ near: c, kind: "home" });
    });
    it("does not fall back to the profile city when the ZIP is unresolved, a state is picked, or A to Z is chosen", () => {
      expect(resolveNear({ ...base, zip: "08540", homeLoc: c }).near).toBeNull();
      expect(resolveNear({ ...base, stateCode: "TX", homeLoc: c }).near).toBeNull();
      expect(resolveNear({ ...base, sortAz: true, homeLoc: c }).near).toBeNull();
    });
    it("is A to Z with no location at all", () => {
      expect(resolveNear(base)).toEqual({ near: null, kind: null });
    });
  });
});

describe("requirementsBoilerplate", () => {
  it("varies by listing type", () => {
    expect(requirementsBoilerplate("hospice")).toContain("Hospice volunteer programs");
    expect(requirementsBoilerplate("hospice")).not.toContain("Most hospital programs");
    expect(requirementsBoilerplate("emt")).toContain("EMT");
    expect(requirementsBoilerplate("hospital")).toContain("Most hospital programs");
  });
});
