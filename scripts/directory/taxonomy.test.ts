import { describe, expect, it } from "vitest";
import { classifyCategory, classifyTags, TAXONOMY_VERSION } from "./classify.ts";
import { nameScore, nameTokens, normalizeHost, parseLocation, systemKey, haversineKm } from "./lib.ts";

const cat = (name: string, legacyType = "hospital", extra: object = {}) =>
  classifyCategory({ name, legacyType, ...extra }).category;

describe("classifyCategory", () => {
  it("CMS hospital match wins", () => {
    expect(cat("Anything Goes", "clinic", { cmsHospital: { ccn: "010001", type: "Acute Care Hospitals" } })).toBe("hospital");
  });
  it("HRSA match gives CHC unless the row is clearly a hospital", () => {
    expect(cat("Family Health Center of Worcester", "clinic", { hrsaSite: { id: "BPS-1" } })).toBe("community_health_center");
    expect(cat("Waterbury Hospital", "hospital", { hrsaSite: { id: "BPS-1" } })).toBe("hospital");
  });
  it("free clinic by name", () => {
    expect(cat("Charlotte Free Medical Clinic", "clinic")).toBe("free_clinic");
    expect(cat("Volunteers in Medicine Hilton Head", "clinic")).toBe("free_clinic");
  });
  it("hospice by name, and a hospital sharing a hospice's name stays a hospital", () => {
    expect(cat("The Denver Hospice", "clinic")).toBe("hospice");
    expect(cat("Campbell County Memorial Hospital", "hospital", { cmsHospice: { ccn: "531519" } })).toBe("hospital");
  });
  it("EMS only from the name, never from legacy type", () => {
    expect(cat("Metro Ambulance Service", "clinic")).toBe("ems");
    expect(cat("Memorial Health Care Systems", "emt")).toBe("hospital");
    expect(cat("Stems Health Regenerative Medicine", "emt")).not.toBe("ems");
  });
  it("mislabeled clinics that are hospitals become hospital", () => {
    expect(cat("Hancock Medical Center", "clinic")).toBe("hospital");
    expect(cat("MERCY MED CTR OF OSHKOSH", "hospital")).toBe("hospital");
    expect(cat("RICHLAND HSPTL", "hospital")).toBe("hospital");
  });
  it("non-clinical and outpatient names", () => {
    expect(cat("Serene Home Nursing Agency")).toBe("other");
    expect(cat("Prince William Ambulatory Surgery Center, L.L.C.")).toBe("clinic");
    expect(cat("Destin ER")).toBe("clinic");
    expect(cat("efe")).toBe("other");
  });
  it("legacy clinic falls back to clinic", () => {
    expect(cat("Springfield Clinic Wabash", "clinic")).toBe("clinic");
  });
});

describe("classifyTags", () => {
  it("derives tags from CMS type and names", () => {
    const sig = { name: "Rady Children's Hospital", legacyType: "hospital", cmsHospital: { ccn: "1", type: "Childrens" } };
    expect(classifyTags(sig, "hospital")).toEqual(["pediatric"]);
    expect(classifyTags({ name: "Lake Butler Hospital", legacyType: "hospital", cmsHospital: { ccn: "2", type: "Critical Access Hospitals" } }, "hospital")).toEqual(["critical_access"]);
    expect(classifyTags({ name: "Robley Rex VA Medical Center", legacyType: "clinic" }, "hospital")).toEqual(["va"]);
    expect(classifyTags({ name: "Silver Hill Hospital", legacyType: "hospital", cmsHospital: { ccn: "3", type: "Psychiatric" } }, "hospital")).toEqual(["behavioral"]);
  });
  it("only emits allowed tags", () => {
    const ok = new Set(["va", "pediatric", "behavioral", "rehab_ltc", "academic", "critical_access", "rural"]);
    for (const n of ["University Children's Behavioral Rehab Hospital VA", "x"]) {
      for (const t of classifyTags({ name: n, legacyType: "hospital" }, "hospital")) expect(ok.has(t)).toBe(true);
    }
  });
  it("has a version string", () => expect(TAXONOMY_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/));
});

describe("parseLocation", () => {
  it("parses City, ST", () => expect(parseLocation("Houston, TX")).toMatchObject({ city: "Houston", state: "TX", junk: false }));
  it("maps full state names", () => expect(parseLocation("Austin, Texas")).toMatchObject({ city: "Austin", state: "TX" }));
  it("flags junk", () => {
    for (const j of ["Batch CSV 5 (Raghav)", "Texas Hospitals", "West Coast Hospitals", "Middle Region", "College Station, US"]) {
      expect(parseLocation(j).state).toBeNull();
      expect(parseLocation(j).junk).toBe(true);
    }
  });
  it("city only is kept; ambiguous state names are flagged for coordinate resolution", () => {
    expect(parseLocation("Springfield")).toMatchObject({ city: "Springfield", state: null, junk: false });
    expect(parseLocation("Washington").ambiguousState).toBe("WA");
  });
  it("rejects non-US codes", () => expect(parseLocation("Koror, PW").state).toBeNull());
});

describe("hosts", () => {
  it("normalizes like the SQL trigger", () => {
    expect(normalizeHost(" HTTPS://WWW.Foo.org:8080/a?b ")).toBe("foo.org");
    expect(normalizeHost("www2.x.edu/y")).toBe("x.edu");
    expect(normalizeHost("www.libertascenter.org/‎")).toBe("libertascenter.org");
    expect(normalizeHost(null)).toBeNull();
  });
  it("system_key is the registrable domain; platforms and per-facility gov hosts keep the host", () => {
    expect(systemKey("my.aurorahealthcare.org")).toBe("aurorahealthcare.org");
    expect(systemKey("atriumhealth.org")).toBe("atriumhealth.org");
    expect(systemKey("foo.wixsite.com")).toBe("foo.wixsite.com");
    expect(systemKey("boston.va.gov")).toBe("boston.va.gov");
    expect(systemKey("www.smsh.state.ms.us".replace(/^www\./, ""))).toBe("state.ms.us");
    expect(systemKey("localhost")).toBeNull();
  });
});

describe("matching helpers", () => {
  it("normalizes abbreviations", () => expect(nameTokens("St. Mary's Med Ctr")).toEqual(["saint", "marys", "medical", "center"]));
  it("exact names score 1; city words alone do not match", () => {
    expect(nameScore(nameTokens("Mercy Hospital Lebanon"), nameTokens("MERCY HOSPITAL LEBANON"))).toBe(1);
    const city = new Set(["san", "diego"]);
    expect(nameScore(nameTokens("Kaiser San Diego Medical Center"), nameTokens("San Diego Family Health"), city)).toBeLessThan(0.8);
  });
  it("haversine sanity", () => expect(haversineKm(40.7128, -74.006, 34.0522, -118.2437)).toBeGreaterThan(3900));
});
