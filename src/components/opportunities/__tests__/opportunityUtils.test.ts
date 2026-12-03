import { describe, expect, it } from "vitest";
import {
  cleanHours,
  addressWithPlace,
  displayAddress,
  displayName,
  farNote,
  formatChecked,
  resultCountText,
  sortByDisplayName,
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
  typeLabel,
} from "../opportunityUtils";

describe("import labels never render", () => {
  it("formatLocation falls back to city and state columns", () => {
    expect(formatLocation("Batch CSV 5 (Raghav)", "TN", "Nashville")).toBe("Nashville, TN");
    expect(formatLocation("Texas Hospitals", "TX", null)).toBe("Texas");
    expect(formatLocation("Batch 4 (Central/South)", null, null)).toBe("");
    expect(formatLocation("Batch 3 (Mid)", "VA", "")).toBe("Virginia");
  });
  it("does not mistake real places for junk (Mechanicsville contains csv)", () => {
    expect(formatLocation("Mechanicsville, VA", "VA", "Mechanicsville")).toBe("Mechanicsville, VA");
    expect(formatLocation("Austin", "TX")).toBe("Austin, TX");
  });
  it("typeLabel hides batch labels but keeps real types", () => {
    expect(typeLabel("Batch CSV 5 (Raghav)")).toBe("Opportunity");
    expect(typeLabel("hospital")).toBe("Hospital");
    expect(typeLabel("emt")).toBe("EMT");
  });
});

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
  it("round 7: no 'look-alike site' and no 'Apartment 103' on the listing", () => {
    expect(
      humanizeDescription("Federally designated community health center look-alike site operated by Peninsula Healthcare Connection in Palo Alto, CA."),
    ).toBe("Community health center operated by Peninsula Healthcare Connection in Palo Alto, CA.");
    expect(displayAddress("33 Encina Ave, Apartment 103")).toBe("33 Encina Ave");
    expect(displayAddress("12 Main St Apt. 4B")).toBe("12 Main St");
    expect(displayAddress("500 Oak Blvd, Suite 200")).toBe("500 Oak Blvd, Suite 200");
    expect(displayAddress(null)).toBe("");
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

describe("round 4 data trust helpers", () => {
  it("displayName strips import row suffixes", () => {
    expect(displayName("Valle del Sol_502")).toBe("Valle del Sol");
    expect(displayName("Valle del Sol_mesa_334")).toBe("Valle del Sol mesa");
    expect(displayName("Valle del Sol_ Maryvale_8410")).toBe("Valle del Sol Maryvale");
    expect(displayName("_Foo Clinic")).toBe("Foo Clinic");
    expect(displayName("Route 66 Clinic")).toBe("Route 66 Clinic");
  });
  it("sortByDisplayName orders by what is shown, stably", () => {
    const rows = [{ name: "Charter Hospice" }, { name: "_Absolute Hospice" }, { name: "Beta" }];
    expect(sortByDisplayName(rows).map((r) => r.name)).toEqual(["_Absolute Hospice", "Beta", "Charter Hospice"]);
  });
  it("farNote only speaks up past 50 miles", () => {
    expect(farNote(12)).toBeNull();
    expect(farNote(50)).toBeNull();
    expect(farNote(400.4)).toBe("Nearest match is 400 mi away.");
    expect(farNote(undefined)).toBeNull();
  });
  it("resultCountText is exact when known and honest when not", () => {
    expect(resultCountText({ shown: 24, total: 1234, hasMore: true })).toBe("1,234 places");
    expect(resultCountText({ shown: 24, total: null, hasMore: true })).toBe("Showing first 24");
    expect(resultCountText({ shown: 24, total: null, hasMore: true, scope: "within 50 mi of you" })).toBe("Showing first 24 within 50 mi of you");
    expect(resultCountText({ shown: 1, total: null, hasMore: false })).toBe("1 place");
  });
  it("formatChecked labels the verified month as details, not as a status check", () => {
    expect(formatChecked("2026-11-15T12:00:00Z")).toBe("Details verified Nov 2026");
    expect(formatChecked(null)).toBeNull();
  });
});

describe("addressWithPlace", () => {
  it("does not repeat a city and state the address already has", () => {
    expect(addressWithPlace("Dallas, TX 75246", "Dallas, TX")).toBe("Dallas, TX 75246");
    expect(addressWithPlace("100 Main St, Dallas, TX 75246", "Dallas, TX")).toBe("100 Main St, Dallas, TX 75246");
    expect(addressWithPlace("100 Main St, Dallas TX 75246", "Dallas, TX")).toBe("100 Main St, Dallas TX 75246");
  });
  it("adds the place when the address is only a street", () => {
    expect(addressWithPlace("100 Main St", "Dallas, TX")).toBe("100 Main St, Dallas, TX");
    expect(addressWithPlace(null, "Dallas, TX")).toBe("Dallas, TX");
  });
});
