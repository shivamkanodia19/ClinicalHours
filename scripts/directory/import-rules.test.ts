import { describe, expect, it } from "vitest";
import { cleanWebsite, hrsaDisplayName, hrsaExclusion, makeSlug, niceName, phoneFmt, hasStreetAddress } from "./import-rules.ts";

const site = { locType: "Permanent", setting: "Freestanding", calendar: "Unknown", hours: 40, name: "Casa Grande", address: "115 W 2nd St" };

describe("import rules", () => {
  it("excludes non patient-facing HRSA sites", () => {
    expect(hrsaExclusion(site)).toBeNull();
    expect(hrsaExclusion({ ...site, locType: "Mobile" })).toBe("not_permanent");
    expect(hrsaExclusion({ ...site, setting: "Co-located with School" })).toBe("school_based");
    expect(hrsaExclusion({ ...site, calendar: "Seasonal" })).toBe("seasonal");
    expect(hrsaExclusion({ ...site, name: "Highlands Health Van" })).toBe("name_admin_mobile_school_telehealth");
    expect(hrsaExclusion({ ...site, name: "Family Health - Administration" })).toBe("name_admin_mobile_school_telehealth");
    expect(hrsaExclusion({ ...site, name: "Van Buren Health Center" })).toBeNull();
    expect(hrsaExclusion({ ...site, address: null })).toBe("no_street_address");
  });
  it("requires a real street address", () => {
    expect(hasStreetAddress("4050 East Greenway Road Suite 1")).toBe(true);
    expect(hasStreetAddress("Po Box 754")).toBe(false);
    expect(hasStreetAddress("Princesse Professional Center")).toBe(false);
  });
  it("cleans websites", () => {
    expect(cleanWebsite("WWW.SBCPHD.ORG")).toBe("http://www.sbcphd.org");
    expect(cleanWebsite("https://Example.com/About")).toBe("https://example.com/About");
    expect(cleanWebsite("www.omnifamilyhealth.or")).toBeNull();
    expect(cleanWebsite("n/a")).toBeNull();
    expect(cleanWebsite("info@clinic.org")).toBeNull();
    expect(cleanWebsite("http://facebook.com/x")).toBeNull();
  });
  it("formats phones", () => {
    expect(phoneFmt("859-655-6100")).toBe("(859) 655-6100");
    expect(phoneFmt("1 (602) 855-3500")).toBe("(602) 855-3500");
    expect(phoneFmt("555")).toBeNull();
  });
  it("names and slugs", () => {
    expect(niceName("Family First Hospice, Llc")).toBe("Family First Hospice, LLC");
    expect(niceName("Boise Va Medical Center")).toBe("Boise VA Medical Center");
    expect(hrsaDisplayName("Casa Grande", "Horizon Health And Wellness, Inc.")).toBe("Horizon Health and Wellness - Casa Grande");
    expect(hrsaDisplayName("Valley Family Clinic", "Other Org")).toBe("Valley Family Clinic");
  });
  it("slugs are unique and valid", () => {
    const taken = new Set<string>(["sunrise-hospice-mesa"]);
    const a = makeSlug("Sunrise Hospice", "Mesa", "AZ", taken);
    expect(a).toBe("sunrise-hospice-mesa-az");
    taken.add(a);
    expect(makeSlug("Sunrise Hospice", "Mesa", "AZ", taken)).toBe("sunrise-hospice-mesa-az-2");
    expect(makeSlug("Mesa Hospice", "Mesa", "AZ", new Set())).toBe("mesa-hospice");
    expect(makeSlug("Ab", "X", "TX", new Set())).toMatch(/^[a-z0-9-]{3,120}$/);
  });
});
