import { describe, expect, it } from "vitest";
import {
  advisorTargets, benchmarkView, completenessPercent, profileFields, dedupeContacts, googleFill, groupExperiences, applicationChoiceToProfile, applicationYearOptions,
  isProfileComplete, normalizeLinkedIn, profileUnlocks, stageForCycle, stateToCode, tallyBy, thisCycleYear, totalHours,
  type KitEntry,
} from "./profileLogic";

describe("stateToCode", () => {
  it("maps names and codes", () => {
    expect(stateToCode("Texas")).toBe("TX");
    expect(stateToCode("new york")).toBe("NY");
    expect(stateToCode("tx")).toBe("TX");
    expect(stateToCode("ZZ")).toBeNull();
    expect(stateToCode("")).toBeNull();
  });
});

describe("journey", () => {
  const dec = new Date(2026, 11, 1);
  const mar = new Date(2026, 2, 1);
  it("next June", () => {
    expect(thisCycleYear(dec)).toBe(2027);
    expect(thisCycleYear(mar)).toBe(2026);
  });
  it("one option list: explicit years then Not sure yet and Already accepted", () => {
    expect(applicationYearOptions(dec)).toEqual([
      { key: "2027", label: "2027" },
      { key: "2028", label: "2028" },
      { key: "2029", label: "2029" },
      { key: "2030", label: "2030" },
      { key: "exploring", label: "Not sure yet" },
      { key: "accepted", label: "Already accepted" },
    ]);
  });
  it("maps choices to profile columns", () => {
    expect(applicationChoiceToProfile("2027", dec)).toEqual({ application_cycle: 2027, journey_stage: "applying" });
    expect(applicationChoiceToProfile("2029", dec)).toEqual({ application_cycle: 2029, journey_stage: "building" });
    expect(applicationChoiceToProfile("exploring", dec)).toEqual({ application_cycle: null, journey_stage: "exploring" });
    expect(applicationChoiceToProfile("accepted", dec)).toEqual({ application_cycle: null, journey_stage: "accepted" });
  });
  it("stage for year", () => {
    expect(stageForCycle(2027, dec)).toBe("applying");
    expect(stageForCycle(2029, dec)).toBe("building");
    expect(stageForCycle(null, dec)).toBe("exploring");
  });
});

describe("completeness", () => {
  it("scores and unlocks", () => {
    expect(completenessPercent({})).toBe(0);
    const p = { full_name: "Ada L", university: "Duke University", graduation_year: 2028 };
    expect(completenessPercent(p)).toBe(30);
    const u = profileUnlocks(p);
    expect(u.find((x) => x.feature === "Application kit")?.done).toBe(true);
    expect(u.find((x) => x.feature === "Class benchmark")?.done).toBe(true);
    expect(u.find((x) => x.feature === "Pace to your cycle")?.done).toBe(false);
    expect(u.find((x) => x.feature === "Hospital applications")?.done).toBe(false);
  });
  it("covers phone, LinkedIn, GPA, resume and major in the unlocks list", () => {
    const hospital = (p: Parameters<typeof profileUnlocks>[0]) => profileUnlocks(p).find((x) => x.feature === "Hospital applications");
    expect(hospital({})?.needs).toMatch(/Phone, LinkedIn, GPA, resume and major/);
    expect(hospital({ phone: "5125550100" })?.done).toBe(true);
    expect(hospital({ gpa: 3.7 })?.done).toBe(true);
    expect(hospital({ major: "Biology" })?.done).toBe(true);
  });
  it("counts phone and GPA, so five filled fields never read as four", () => {
    const p = { full_name: "Nia R", university: "CU Denver", graduation_year: 2028, phone: "3035550100", gpa: 3.6 };
    const fields = profileFields(p);
    expect(fields.filter((f) => f.done)).toHaveLength(5);
    expect(fields.filter((f) => !f.done).map((f) => f.label)).toEqual(["Application year", "Major", "City and state", "Resume", "LinkedIn"]);
  });
  it("drops application year and major for high school", () => {
    const labels = profileFields({ pre_med_track: "high_school" }).map((f) => f.label);
    expect(labels).not.toContain("Application year");
    expect(labels).not.toContain("Major");
  });
  it("treats Anonymous User as unnamed", () => {
    expect(completenessPercent({ full_name: "Anonymous User" })).toBe(0);
  });
});

describe("benchmarkView", () => {
  it("needs year", () => expect(benchmarkView({ graduation_year: null }).kind).toBe("need_year"));
  it("small cohort -> bands", () => {
    const v = benchmarkView({ graduation_year: 2028, cohort_size: 4, my_hours: 120 });
    expect(v).toEqual({ kind: "bands", hours: 120, nextBand: 150, reached: [100] });
  });
  it("large cohort -> percentile", () => {
    const v = benchmarkView({ graduation_year: 2028, cohort_size: 30, my_hours: 90, median_hours: 60, percentile: 72.4 });
    expect(v).toEqual({ kind: "cohort", percentile: 72, classYear: 2028, median: 60 });
  });
  it("no hours logged -> bands, never 'ahead of 0%'", () => {
    const v = benchmarkView({ graduation_year: 2028, cohort_size: 44, my_hours: 0, median_hours: 0, percentile: 0 });
    expect(v).toEqual({ kind: "bands", hours: 0, nextBand: 100, reached: [] });
  });
  it("median 0 cohort -> bands", () => {
    const v = benchmarkView({ graduation_year: 2028, cohort_size: 44, my_hours: 12, median_hours: 0, percentile: 90 });
    expect(v.kind).toBe("bands");
  });
  it("all bands reached", () => {
    const v = benchmarkView({ graduation_year: 2028, cohort_size: 0, my_hours: 300 });
    expect(v).toEqual({ kind: "bands", hours: 300, nextBand: null, reached: [100, 150, 250] });
  });
});

describe("kit aggregation", () => {
  const entries: KitEntry[] = [
    { activity_type: "clinical", hours: 10, site: "A Hospital", entry_date: "2026-01-05", supervisor_name: null },
    { activity_type: "shadowing", hours: 4.5, site: "B Clinic", entry_date: "2026-02-01", supervisor_name: "Dr. Lee" },
    { activity_type: "clinical", hours: 6, site: "A Hospital", entry_date: "2026-03-09", supervisor_name: "Nurse Kim" },
  ];
  it("tallies", () => {
    expect(totalHours(entries)).toBe(20.5);
    expect(tallyBy(entries, (e) => e.activity_type ?? "")).toEqual([
      { label: "clinical", hours: 16 },
      { label: "shadowing", hours: 4.5 },
    ]);
  });
  it("groups experiences", () => {
    const g = groupExperiences(entries);
    expect(g[0]).toMatchObject({ site: "A Hospital", hours: 16, firstDate: "2026-01-05", lastDate: "2026-03-09", supervisor: "Nurse Kim" });
    expect(g[1].supervisor).toBe("Dr. Lee");
  });
  it("dedupes contacts", () => {
    const c = dedupeContacts([
      { name: "Dr. Lee", email: "l@x.org", site: "A" },
      { name: "dr. lee", email: "L@x.org", site: "B" },
      { name: null, email: null, site: "C" },
    ]);
    expect(c).toHaveLength(1);
  });
});

describe("misc", () => {
  it("normalizes linkedin", () => {
    expect(normalizeLinkedIn("linkedin.com/in/ada")).toBe("https://linkedin.com/in/ada");
    expect(normalizeLinkedIn("")).toBe("");
  });
  it("google fill only fills blanks", () => {
    expect(googleFill({ full_name: "Anonymous User", avatar_url: null }, { name: "Ada Lovelace", picture: "https://x/y.png" })).toEqual({
      full_name: "Ada Lovelace",
      avatar_url: "https://x/y.png",
    });
    expect(googleFill({ full_name: "Ada", avatar_url: "u" }, { name: "Other", picture: "p" })).toEqual({});
    expect(googleFill(null, undefined)).toEqual({});
  });
});

describe("isProfileComplete", () => {
  it("needs school, graduation year and state", () => {
    expect(isProfileComplete({ university: "OSU", graduation_year: 2028, state: "OH" })).toBe(true);
    expect(isProfileComplete({ university: "OSU", graduation_year: 2028, state: " " })).toBe(false);
    expect(isProfileComplete({ university: "", graduation_year: 2028, state: "OH" })).toBe(false);
    expect(isProfileComplete(null)).toBe(false);
  });
});

describe("advisor targets by path", () => {
  it("uses path-specific bands and hides them for nursing and high school", () => {
    expect(advisorTargets("pre_pa")).toEqual({ bands: [500, 1000, 2000], unit: "patient care hours" });
    expect(advisorTargets("pre_dental")).toEqual({ bands: [50, 100, 150], unit: "shadowing hours" });
    expect(advisorTargets("pre_med")?.bands).toEqual([100, 150, 250]);
    expect(advisorTargets(null)?.bands).toEqual([100, 150, 250]);
    expect(advisorTargets("pre_nursing")).toBeNull();
    expect(advisorTargets("high_school")).toBeNull();
  });
  it("measures the bands view against the given list and keeps a saved year out of need_year", () => {
    const v = benchmarkView({ graduation_year: 2028, cohort_size: 0, my_hours: 600 }, 0, [500, 1000, 2000]);
    expect(v).toEqual({ kind: "bands", hours: 600, nextBand: 1000, reached: [500] });
    expect(benchmarkView({ graduation_year: null }).kind).toBe("need_year");
  });
});
