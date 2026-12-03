import { describe, expect, it } from "vitest";
import { fromDayTwo, isFirstDay, milestoneAskAllowed, topPrompt } from "./promptOrder";

const now = new Date("2026-12-10T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

describe("topPrompt: one at a time, in order", () => {
  it("round 7: the setup line does not hide the start card or the shifts card (both show from the first load)", () => {
    expect(topPrompt({ setupVisible: true, noHours: true, pendingShifts: 0 })).toBe("start");
    expect(topPrompt({ setupVisible: true, noHours: true, pendingShifts: 2 })).toBe("shifts");
  });
  it("setup alone holds back the cards after it", () => {
    expect(topPrompt({ setupVisible: true, noHours: false, pendingShifts: 0 })).toBe("setup");
  });
  it("then the start card for a student with no hours", () => {
    expect(topPrompt({ setupVisible: false, noHours: true, pendingShifts: 0 })).toBe("start");
  });
  it("then shifts to confirm (a student with shifts waiting has started)", () => {
    expect(topPrompt({ setupVisible: false, noHours: false, pendingShifts: 1 })).toBe("shifts");
    expect(topPrompt({ setupVisible: false, noHours: true, pendingShifts: 1 })).toBe("shifts");
  });
  it("then nothing", () => {
    expect(topPrompt({ setupVisible: false, noHours: false, pendingShifts: 0 })).toBeNull();
  });
});

describe("first day and day two", () => {
  it("an account under 24 hours old is on its first day", () => {
    expect(isFirstDay(ago(0.5), now)).toBe(true);
    expect(fromDayTwo(ago(0.5), now)).toBe(false);
    expect(fromDayTwo(ago(1.1), now)).toBe(true);
  });
  it("an unknown age counts as first day (nothing optional shows)", () => {
    expect(isFirstDay(null, now)).toBe(true);
    expect(isFirstDay("not a date", now)).toBe(true);
  });
});

describe("milestone ask", () => {
  it("needs 7 days AND the 3-action milestone", () => {
    expect(milestoneAskAllowed({ createdAt: ago(1), sessions: 5, saved: 5, now })).toBe(false);
    expect(milestoneAskAllowed({ createdAt: ago(6.9), sessions: 3, saved: 0, now })).toBe(false);
    expect(milestoneAskAllowed({ createdAt: ago(8), sessions: 2, saved: 2, now })).toBe(false);
    expect(milestoneAskAllowed({ createdAt: ago(8), sessions: 3, saved: 0, now })).toBe(true);
    expect(milestoneAskAllowed({ createdAt: ago(8), sessions: 0, saved: 3, now })).toBe(true);
    expect(milestoneAskAllowed({ createdAt: null, sessions: 9, saved: 9, now })).toBe(false);
  });
});
