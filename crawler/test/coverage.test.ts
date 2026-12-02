import { describe, expect, it } from "vitest";
import { computeCoverage, nameTokens, statesAllLocations, type Member } from "../src/coverage.ts";

const m = (id: string, name: string, city: string | null, st: string | null, scope: Member["scope"] = "system", host: string | null = null, sys: string | null = null): Member =>
  ({ id, scope, name, city, state_code: st, website_host: host, system_key: sys });
const cov = (members: Member[], text: string, sys: string, host = "example.org", title = "") =>
  Object.fromEntries(computeCoverage(members, text, title, sys, host));

describe("nameTokens", () => {
  it("drops generic words, digits and the system brand", () => {
    expect(nameTokens("Boston Medical Center - East Newton Campus", "bmc.org")).toEqual(["boston", "newton"]);
    expect(nameTokens("Apla Health - 3741 S. la Brea", "aplahealth.org")).toEqual(["brea"]);
    expect(nameTokens("Community Hospital", "x.org")).toEqual([]);
  });
});

// Eval cases from the 2026-12-02 audit. Page text is a short paraphrase of what the auditor quoted, not stored page content.
describe("audited examples: a system page only speaks for facilities it names", () => {
  it("Beverly Hospital page covers the three sites it lists, not BayRidge in Lynn", () => {
    const text = "We are currently accepting volunteer applications for a variety of opportunities at Beverly Hospital, Addison Gilbert Hospital and Lahey Outpatient Center Danvers.";
    const c = cov([
      m("beverly", "Northeast Hospital Corporation - Beverly Campus", "Beverly", "MA", "system", "beverlyhospital.org"),
      m("addison", "Addison Gilbert Hospital", "Gloucester", "MA"),
      m("bayridge", "BayRidge Hospital", "Lynn", "MA"),
    ], text, "beverlyhospital.org", "beverlyhospital.org");
    // "Beverly" is the system brand and the city, so the name alone cannot tell this campus from the system: stays unverified (recall loss, by design)
    expect(c).toEqual({ beverly: "unverified", addison: "named", bayridge: "unverified" });
  });

  it("BMC page names Main, Brighton and South, not East Newton", () => {
    const text = "Applications are open NOW for BMC Main, BMC Brighton, and BMC South! Boston Medical Center volunteer services.";
    const c = cov([m("a", "Boston Medical Center", "Boston", "MA", "system", "bmc.org"), m("b", "Boston Medical Center - East Newton Campus", "Newton", "MA")], text, "bmc.org", "www.bmc.org");
    expect(c).toEqual({ a: "named", b: "unverified" });
  });

  it("Cape Fear junior program page names no single hospital", () => {
    const text = "We are now accepting applications for the 2027 Summer program! Cape Fear Valley Junior Volunteer Program.";
    const c = cov([m("a", "Bladen County Hospital", "Elizabethtown", "NC"), m("b", "Cape Fear Valley Health Hoke Hospital", "Raeford", "NC"),
      m("c", "Highsmith-Rainey Memorial Hospital", "Fayetteville", "NC")], text, "capefearvalley.com");
    expect(Object.values(c)).toEqual(["unverified", "unverified", "unverified"]);
  });

  it("APLA food pantry list does not cover other APLA centers, and a brand-only word is not a name", () => {
    const text = "We are now accepting applications for the following volunteer opportunities: Food Pantry at CDU/MLK, David Geffen Center and NOLP San Fernando. APLA Health.";
    const c = cov([m("a", "Apla Health - 3741 S. la Brea", "Los Angeles", "CA"), m("b", "Apla Health & Wellness - Long Beach Center", "Long Beach", "CA")], text, "aplahealth.org");
    expect(c).toEqual({ a: "unverified", b: "unverified" });
  });

  it("LVHN generic page never names Hazleton or Schuylkill", () => {
    const text = "Lehigh Valley Health Network volunteers. We are accepting applications.";
    const c = cov([m("a", "Lehigh Valley Hospital-Hazleton", "Hazleton", "PA"), m("b", "Coordinated Health Orthopedic Hospital", "Bethlehem", "PA")], text, "lvhn.org");
    expect(c.a).toBe("unverified");
    expect(c.b).toBe("unverified");
  });

  it("Froedtert Hospital page does not cover Pleasant Prairie or Mequon", () => {
    const text = "Froedtert Hospital volunteer program, Milwaukee, Wisconsin. The college application is now open for the Spring 2027 semester.";
    const c = cov([m("a", "Froedtert Pleasant Prairie Hospital", "Pleasant Prairie", "WI"), m("b", "Mequon Health Center", "Mequon", "WI")], text, "froedtert.com");
    expect(c).toEqual({ a: "unverified", b: "unverified" });
  });

  it("a city together with its state counts as naming the facility; a city alone does not", () => {
    const withState = "Volunteer at our Waco, Texas location. Applications are open.";
    const cityOnly = "Our Waco partners are mentioned here. Applications are open.";
    const members = [m("w", "Community Hospital", "Waco", "TX")];
    expect(cov([...members, m("z", "Other Clinic", "Austin", "TX")], withState, "x.org").w).toBe("named");
    expect(cov([...members, m("z", "Other Clinic", "Austin", "TX")], cityOnly, "x.org").w).toBe("unverified");
  });

  it("the system page is the facility page when the system has one listing", () => {
    expect(cov([m("a", "Tiny Clinic", "Anywhere", "TX", "system", "tiny.org", "tiny.org")], "Apply today.", "tiny.org").a).toBe("sole_member");
  });

  it("a page of another organisation attached by a seed link is not the sole member's page (Marshfield page, Memorial Medical Ctr)", () => {
    const c = cov([m("a", "Memorial Medical Ctr", "Springfield", "IL", "system", "memorialmed.org", "memorialmed.org"),
      m("b", "Marshfield Medical Center", "Marshfield", "WI", "system", "marshfieldclinic.org", "marshfieldclinic.org")],
      "Volunteer teens at Marshfield Medical Center.", "marshfieldclinic.org", "www.marshfieldclinic.org");
    expect(c.a).toBe("unverified");
    expect(c.b).toBe("sole_member");
  });

  it("an explicit all-locations statement covers every member", () => {
    expect(statesAllLocations("All volunteers at our hospitals must be 18 or older.")).toBe(false);
    expect(statesAllLocations("Applications are open at all of our hospitals.")).toBe(true);
    expect(statesAllLocations("Volunteer at any campus you choose.")).toBe(true);
    const c = cov([m("a", "North Clinic", "A", "TX", "system", null, "grp.org"), m("b", "South Clinic", "B", "TX", "system", null, "grp.org"),
      m("z", "Unrelated Clinic", "C", "TX", "system", "other.org", "other.org")], "Apply to volunteer at all of our campuses.", "grp.org");
    expect(c).toEqual({ a: "all_locations", b: "all_locations", z: "unverified" });
  });

  it("a facility-scope page must live on the facility's own domain (Huntsville TX vs a Canadian auxiliary)", () => {
    const own = m("a", "Parkland Memorial Hospital", "Dallas", "TX", "facility", "parklandhealth.org");
    const wrong = m("h", "Huntsville Memorial Hospital", "Huntsville", "TX", "facility", "huntsvillememorial.com");
    expect(cov([own], "Volunteer", "parkland", "www.parklandhealth.org").a).toBe("facility_page");
    expect(cov([wrong], "Huntsville Hospital Auxiliary, Ontario", "x", "www.mahc.ca").h).toBe("unverified");
  });

  it("an exact-name facility page on another domain is accepted only when its text names the facility (Parkland vs St. Vincent)", () => {
    const parkland = m("p", "Parkland Memorial Hospital", "Dallas", "TX", "facility", "parklandhospital.com");
    expect(cov([parkland], "Volunteer at Parkland. Complete the online application.", "parklandhospital.com", "www.parklandhealth.org").p).toBe("named");
    const stv = m("s", "St. Vincent Doctors Hospital", "Little Rock", "AR", "facility", "stvincenthealth.com");
    expect(cov([stv], "St. Vincent Medical Center volunteers, Portland. 6 month commitment.", "stvincenthealth.com", "www.providence.org").s).toBe("unverified");
  });
});
