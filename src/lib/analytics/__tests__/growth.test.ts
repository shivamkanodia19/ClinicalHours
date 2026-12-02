import { describe, expect, it } from "vitest";
import { activationSteps, breakdownRows, fillRows, groupFeatureActions, listingStatusLabel, signupsByWeek, week2Headline, weekStart } from "../growth";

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

  const seg = (dim: "all" | "method" | "entry", key: string, o: Partial<Record<string, number>> = {}) => ({
    dim,
    key,
    signed_up: 0,
    onboarded: 0,
    saved: 0,
    hours: 0,
    journal: 0,
    returned_eligible: 0,
    returned: 0,
    week2_eligible: 0,
    week2_returned: 0,
    ...o,
  });

  it("breakdownRows gives Google then email with shares, and zero rows instead of NaN", () => {
    const rows = breakdownRows(
      [seg("method", "email", { signed_up: 10, saved: 2, week2_eligible: 5, week2_returned: 1 }), seg("method", "google", { signed_up: 20, saved: 1 })],
      "method",
    );
    expect(rows.map((r) => r.label)).toEqual(["Google", "Email and password"]);
    expect(rows[0].saved).toBeCloseTo(0.05);
    expect(rows[1].saved).toBeCloseTo(0.2);
    expect(rows[1].week2).toBeCloseTo(0.2);
    expect(rows[0].week2).toBeNull();
    expect(breakdownRows([], "method").every((r) => r.signedUp === 0 && r.saved === null)).toBe(true);
  });

  it("breakdownRows keeps entry types in fixed order, drops empty ones, always shows 'Not recorded'", () => {
    const rows = breakdownRows(
      [seg("entry", "not_recorded", { signed_up: 90 }), seg("entry", "home", { signed_up: 6 }), seg("entry", "listing", { signed_up: 3 }), seg("entry", "guide", { signed_up: 0 })],
      "entry",
    );
    expect(rows.map((r) => r.key)).toEqual(["listing", "home", "not_recorded"]);
    expect(breakdownRows([], "entry").map((r) => r.key)).toEqual(["not_recorded"]);
  });

  it("week2Headline reads the 'all' segment", () => {
    expect(week2Headline([seg("all", "all", { week2_eligible: 40, week2_returned: 6 })])).toEqual({ returned: 6, eligible: 40, rate: 0.15 });
    expect(week2Headline([])).toEqual({ returned: 0, eligible: 0, rate: null });
  });

  it("groupFeatureActions groups any feature/action strings, busiest first, with no allow-list", () => {
    const groups = groupFeatureActions([
      { tool: "hours", action: "import_completed", count: 2, users: 2 },
      { tool: "brand_new", action: "x", count: 9, users: 4 },
      { tool: "hours", action: "import_opened", count: 5, users: 3 },
    ]);
    expect(groups.map((g) => [g.feature, g.uses])).toEqual([["brand_new", 9], ["hours", 7]]);
    expect(groups[1].actions.map((a) => a.action)).toEqual(["import_opened", "import_completed"]);
  });

  it("listingStatusLabel falls back to the raw status", () => {
    expect(listingStatusLabel("broken")).toBe("Broken link");
    expect(listingStatusLabel("weird")).toBe("weird");
  });
});
