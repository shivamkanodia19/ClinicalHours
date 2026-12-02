import { describe, expect, it } from "vitest";
import {
  cleanHours,
  displayName,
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
    expect(formatDistance(0.4)).toBe("< 1 mi");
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
    expect(displayName("@heart Hospice")).toBe("heart Hospice");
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
});
