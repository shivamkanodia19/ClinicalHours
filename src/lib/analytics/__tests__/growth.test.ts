import { describe, expect, it } from "vitest";
import { activationSteps, fillRows, listingStatusLabel, signupsByWeek, weekStart } from "../growth";

describe("growth helpers", () => {
  it("weekStart returns the UTC Monday", () => {
    expect(weekStart("2026-12-02")).toBe("2026-11-30"); // Wednesday
    expect(weekStart("2026-11-30")).toBe("2026-11-30"); // Monday
    expect(weekStart("2026-12-06")).toBe("2026-11-30"); // Sunday belongs to the Monday before
  });

  it("signupsByWeek sums Google and email per Monday week, oldest first", () => {
    const weeks = signupsByWeek([
      { day: "2026-12-01", google: 3, email: 1 },
      { day: "2026-11-25", google: 28, email: 5 },
      { day: "2026-11-30", google: 1, email: 0 },
    ]);
    expect(weeks).toEqual([
      { start: "2026-11-23", google: 28, email: 5, total: 33 },
      { start: "2026-11-30", google: 4, email: 1, total: 5 },
    ]);
  });

  it("activationSteps uses the eligible cohort as the base for 'came back'", () => {
    const steps = activationSteps({
      signed_up: 100,
      onboarded: 20,
      saved: 40,
      hours: 10,
      journal: 5,
      returned_eligible: 50,
      returned: 10,
    });
    expect(steps.map((s) => s.rate)).toEqual([1, 0.2, 0.4, 0.1, 0.05, 0.2]);
    expect(steps[5].base).toBe(50);
  });

  it("activationSteps has null rates for an empty cohort instead of NaN", () => {
    const steps = activationSteps({ signed_up: 0, onboarded: 0, saved: 0, hours: 0, journal: 0, returned_eligible: 0, returned: 0 });
    expect(steps.every((s) => s.rate === null)).toBe(true);
  });

  it("fillRows labels fields and sorts most-filled first", () => {
    const rows = fillRows({
      total: 200,
      fields: [
        { key: "linkedin", filled: 1 },
        { key: "full_name", filled: 200 },
        { key: "gpa", filled: 80 },
      ],
    });
    expect(rows.map((r) => r.label)).toEqual(["Name", "GPA", "LinkedIn"]);
    expect(rows[1].rate).toBeCloseTo(0.4);
  });

  it("listingStatusLabel falls back to the raw status", () => {
    expect(listingStatusLabel("broken")).toBe("Broken link");
    expect(listingStatusLabel("weird")).toBe("weird");
  });
});
