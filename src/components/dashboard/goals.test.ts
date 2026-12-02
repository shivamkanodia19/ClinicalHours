// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { formatPercent, hoursLabel, parseGoalInput, perWeekLabel, readHoursGoal, DEFAULT_HOURS_GOAL } from "./goals";
import { getGraduationYears } from "@/lib/data/graduationYears";
import { splitCityState } from "@/components/onboarding/onboardingLogic";

describe("parseGoalInput", () => {
  it.each(["", "  ", "0", "-5", "abc", "1e999"])("rejects %j with a message", (raw) => {
    const r = parseGoalInput(raw, 0);
    expect(r.ok).toBe(false);
    if (r.ok === false) expect(r.error.length).toBeGreaterThan(0);
  });
  it("rejects goals over the cap", () => {
    expect(parseGoalInput("10000", 0).ok).toBe(false);
  });
  it("accepts a goal below logged hours and flags it", () => {
    expect(parseGoalInput("5", 9)).toEqual({ ok: true, value: 5, alreadyPassed: true });
  });
  it("accepts a normal goal and rounds", () => {
    expect(parseGoalInput(" 200.4 ", 9)).toEqual({ ok: true, value: 200, alreadyPassed: false });
  });
  it("can be parsed repeatedly with no state carried over", () => {
    expect(parseGoalInput("100", 0)).toMatchObject({ ok: true, value: 100 });
    expect(parseGoalInput("250", 0)).toMatchObject({ ok: true, value: 250 });
    expect(parseGoalInput("0", 0).ok).toBe(false);
    expect(parseGoalInput("300", 0)).toMatchObject({ ok: true, value: 300 });
  });
  it("reads the default goal when nothing is stored", () => {
    expect(readHoursGoal()).toBe(DEFAULT_HOURS_GOAL);
  });
});

describe("labels", () => {
  it("pluralizes hours and hrs/wk", () => {
    expect(hoursLabel(1)).toBe("1 hr");
    expect(hoursLabel(2)).toBe("2 hrs");
    expect(perWeekLabel(1)).toBe("1 hr/wk");
    expect(perWeekLabel(1.5)).toBe("1.5 hrs/wk");
  });
  it("shows <1% for small progress and 0% for none", () => {
    expect(formatPercent(0, 2000)).toBe("0%");
    expect(formatPercent(9, 2000)).toBe("<1%");
    expect(formatPercent(100, 2000)).toBe("5%");
  });
});

describe("getGraduationYears", () => {
  it("never offers a past year, from the current date", () => {
    expect(getGraduationYears(new Date("2026-12-01"))[0]).toBe(2027);
    expect(getGraduationYears(new Date("2026-03-01"))[0]).toBe(2026);
  });
  it("keeps a saved year so it still shows selected", () => {
    expect(getGraduationYears(new Date("2026-12-01"), 2026)[0]).toBe(2026);
  });
});

describe("splitCityState", () => {
  it("fills the state from a 'City, State' pick", () => {
    expect(splitCityState("Columbus, Ohio")).toEqual({ city: "Columbus", state: "OH" });
  });
  it("leaves a plain city alone", () => {
    expect(splitCityState("Austin")).toEqual({ city: "Austin", state: null });
    expect(splitCityState("Paris, France")).toEqual({ city: "Paris, France", state: null });
  });
});
