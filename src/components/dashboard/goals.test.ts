// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { formatDeadline, goalProgressText, paceStatus, formatPercent, hoursLabel, hoursPhrase, parseGoalInput, perWeekLabel, readHoursGoal, resolveHoursGoal, DEFAULT_HOURS_GOAL } from "./goals";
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
  it("uses the path default only when no goal is stored", () => {
    expect(readHoursGoal("pre_pa")).toBe(2000);
    expect(readHoursGoal("high_school")).toBe(50);
  });
  it("never overrides a goal the student set", () => {
    vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "ch_hours_goal" ? "300" : null) });
    try {
      expect(readHoursGoal("pre_pa")).toBe(300);
      expect(readHoursGoal("high_school")).toBe(300);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("goal wording", () => {
  it("non-numbers ask for a number of hours", () => {
    expect(parseGoalInput("abc", 0)).toEqual({ ok: false, error: "Enter a number of hours" });
    expect(parseGoalInput("", 0)).toEqual({ ok: false, error: "Enter a number of hours" });
  });
  it("a goal below logged hours reads as reached", () => {
    expect(goalProgressText(4.5, 3)).toBe("Goal reached: 4.5 hours logged (goal 3)");
    expect(goalProgressText(3, 3)).toBe("Goal reached: 3 hours logged (goal 3)");
    expect(goalProgressText(5, 10)).toBe("5 of 10 hour goal logged (50%)");
  });
});

describe("paceStatus", () => {
  const now = new Date(2026, 11, 1);
  const base = { goal: 150, applyYear: 2027, now };
  it("is never behind at 0 recent hours", () => {
    expect(paceStatus({ ...base, totalHours: 0, recentPace: 0 }).kind).toBe("no_recent");
    expect(paceStatus({ ...base, totalHours: 40, recentPace: 0 }).kind).toBe("no_recent");
  });
  it("is behind only when the recent rate is below the needed rate", () => {
    expect(paceStatus({ ...base, totalHours: 10, recentPace: 0.5 }).kind).toBe("behind");
    expect(paceStatus({ ...base, totalHours: 10, recentPace: 50 }).kind).toBe("on_pace");
  });
  it("is not behind when current equals needed", () => {
    const first = paceStatus({ ...base, totalHours: 10, recentPace: 1 });
    if (first.kind === "no_recent" || first.kind === "behind" || first.kind === "on_pace") {
      expect(paceStatus({ ...base, totalHours: 10, recentPace: first.needed }).kind).toBe("on_pace");
      // equal at the displayed 0.1 precision
      expect(paceStatus({ ...base, totalHours: 10, recentPace: first.needed + 0.01 }).kind).toBe("on_pace");
    } else throw new Error("expected a pace");
  });
  it("needs a deadline", () => {
    expect(paceStatus({ ...base, applyYear: null, totalHours: 10, recentPace: 1 }).kind).toBe("no_deadline");
  });
  it("handles a reached goal and a passed deadline", () => {
    expect(paceStatus({ ...base, totalHours: 200, recentPace: 1 }).kind).toBe("goal_reached");
    expect(paceStatus({ ...base, applyYear: 2026, totalHours: 10, recentPace: 1 }).kind).toBe("deadline_passed");
  });
  it("names the deadline date", () => {
    expect(formatDeadline(2027)).toBe("June 1, 2027");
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

describe("resolveHoursGoal", () => {
  it("the account goal wins over this browser and the path default", () => {
    expect(resolveHoursGoal({ profileGoal: 400, storedGoal: 300, path: "pre_pa" })).toMatchObject({ goal: 400, syncUp: false });
  });
  it("an account with no goal takes the browser goal and asks to sync it up once", () => {
    expect(resolveHoursGoal({ profileGoal: null, storedGoal: 300, path: "pre_pa" })).toMatchObject({ goal: 300, syncUp: true });
  });
  it("does not sync up while the profile is loading or for guests", () => {
    expect(resolveHoursGoal({ profileGoal: undefined, storedGoal: 300, path: null })).toMatchObject({ goal: 300, syncUp: false });
  });
  it("a browser goal whose account write never finished beats the older account goal and syncs up", () => {
    expect(resolveHoursGoal({ profileGoal: 250, storedGoal: 100, storedUnsynced: true, path: "pre_med" })).toMatchObject({ goal: 100, syncUp: true });
  });
  it("an unsynced flag does nothing once the account already holds that goal", () => {
    expect(resolveHoursGoal({ profileGoal: 100, storedGoal: 100, storedUnsynced: true, path: "pre_med" })).toMatchObject({ goal: 100, syncUp: false });
  });
  it("falls back to the path default when nothing is set", () => {
    expect(resolveHoursGoal({ profileGoal: null, storedGoal: null, path: "pre_pa" })).toMatchObject({ goal: 2000, syncUp: false });
    expect(resolveHoursGoal({ profileGoal: undefined, storedGoal: null, path: null })).toMatchObject({ goal: DEFAULT_HOURS_GOAL, syncUp: false });
  });
});

describe("hoursPhrase (round 7: 'Deleted 1 hrs')", () => {
  it("agrees with the number", () => {
    expect(hoursPhrase(1)).toBe("1 hour");
    expect(hoursPhrase(2.5)).toBe("2.5 hours");
    expect(hoursPhrase(0)).toBe("0 hours");
    expect(hoursPhrase(1048.5)).toBe("1,048.5 hours");
  });
});
