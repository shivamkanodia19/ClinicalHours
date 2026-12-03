import { describe, expect, it } from "vitest";
import {
  PATH_CHOICES,
  applicationSystem,
  asksApplicationYear,
  careLevelTotals,
  defaultGoalForPath,
  normalizePath,
  tracksCareLevel,
} from "./path";

describe("path", () => {
  it("offers the six paths", () => {
    expect(PATH_CHOICES.map((c) => c.key)).toEqual(["pre_med", "pre_pa", "pre_nursing", "pre_dental", "high_school", "other"]);
  });
  it("normalizes column values", () => {
    expect(normalizePath("pre_pa")).toBe("pre_pa");
    expect(normalizePath("Pre-med track")).toBeNull();
    expect(normalizePath(null)).toBeNull();
  });
  it("defaults the goal by path", () => {
    expect(defaultGoalForPath("pre_pa")).toBe(2000);
    expect(defaultGoalForPath("pre_med")).toBe(150);
    expect(defaultGoalForPath("pre_dental")).toBe(100);
    expect(defaultGoalForPath("pre_nursing")).toBe(100);
    expect(defaultGoalForPath("high_school")).toBe(50);
    expect(defaultGoalForPath(null)).toBe(150);
  });
  it("names the application system", () => {
    expect(applicationSystem("pre_pa").name).toBe("CASPA");
    expect(applicationSystem("pre_dental").name).toBe("AADSAS");
    expect(applicationSystem("pre_nursing").name).toBe("NursingCAS");
    expect(applicationSystem("pre_med").name).toBe("AMCAS");
    expect(applicationSystem(null)).toEqual({ name: "your application", named: false });
    expect(applicationSystem("high_school")).toEqual({ name: "your application", named: false });
  });
  it("skips year and major for high school only", () => {
    expect(asksApplicationYear("high_school")).toBe(false);
    expect(asksApplicationYear("pre_pa")).toBe(true);
    expect(asksApplicationYear(null)).toBe(true);
  });
  it("tracks care level for pre-PA only", () => {
    expect(tracksCareLevel("pre_pa")).toBe(true);
    expect(tracksCareLevel("pre_med")).toBe(false);
  });
  it("totals PCE, HCE and untagged separately", () => {
    expect(
      careLevelTotals([
        { hours: 10, care_level: "pce" },
        { hours: 2.5, care_level: "hce" },
        { hours: 4, care_level: null },
        { hours: 5, care_level: "pce" },
      ]),
    ).toEqual({ pce: 15, hce: 2.5, untagged: 4 });
  });
});

import { showsAmcasTools, usesAmcas } from "./path";

describe("usesAmcas", () => {
  it("is true for pre-med and for no path yet, false for every other path", () => {
    expect(usesAmcas("pre_med")).toBe(true);
    expect(usesAmcas(null)).toBe(false); // before a path is chosen the wording is neutral
    expect(showsAmcasTools(null)).toBe(true); // marketing lists keep the AMCAS tools in view
    expect(showsAmcasTools("pre_nursing")).toBe(false);
    for (const p of ["pre_pa", "pre_dental", "pre_nursing", "high_school", "other"] as const) expect(usesAmcas(p)).toBe(false);
  });
});
