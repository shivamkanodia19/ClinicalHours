import { describe, expect, it } from "vitest";
import {
  firstOnOrAfter,
  isScheduleEnded,
  isShiftLogged,
  localDate,
  localMinutes,
  pendingShifts,
  shiftDateLabel,
  startsOnAfterEdit,
  timeLabel,
  timeToMinutes,
  weekdayOf,
  type ShiftEntryLike,
  type ShiftScheduleLike,
} from "./pendingShifts";

// 2026-12-01 is a Tuesday.
const sched = (over: Partial<ShiftScheduleLike> = {}): ShiftScheduleLike => ({
  id: "s1",
  opportunity_id: null,
  organization_name: "Mercy Hospital",
  activity_type: "clinical_volunteering",
  care_level: null,
  weekday: 2,
  start_time: null,
  hours: 4,
  starts_on: "2026-10-01",
  ends_on: null,
  paused: false,
  ...over,
});
const entry = (date: string, org: string | null = "Mercy Hospital", opp: string | null = null): ShiftEntryLike => ({
  opportunity_id: opp,
  organization: org,
  entry_date: date,
});
const dates = (r: ReturnType<typeof pendingShifts>) => r.map((p) => p.date);

describe("weekday math", () => {
  it("knows weekdays of calendar dates", () => {
    expect(weekdayOf("2026-12-01")).toBe(2);
    expect(weekdayOf("2026-12-06")).toBe(0);
    expect(weekdayOf("2024-02-29")).toBe(4);
  });
  it("finds the first matching weekday on or after a date", () => {
    expect(firstOnOrAfter("2026-12-01", 2)).toBe("2026-12-01");
    expect(firstOnOrAfter("2026-12-02", 2)).toBe("2026-12-08");
    expect(firstOnOrAfter("2026-12-31", 5)).toBe("2027-01-01");
  });
});

describe("pendingShifts", () => {
  it("lists each occurrence up to today, oldest first, and includes today", () => {
    const r = pendingShifts([sched({ starts_on: "2026-11-10" })], [], "2026-12-01");
    expect(dates(r)).toEqual(["2026-11-10", "2026-11-17", "2026-11-24", "2026-12-01"]);
    expect(r[0]).toMatchObject({ key: "s1|2026-11-10", hours: 4, organization_name: "Mercy Hospital", scheduleId: "s1" });
  });

  it("offers nothing before the schedule starts", () => {
    expect(pendingShifts([sched({ starts_on: "2026-12-02" })], [], "2026-12-01")).toEqual([]);
    expect(dates(pendingShifts([sched({ starts_on: "2026-12-01" })], [], "2026-12-01"))).toEqual(["2026-12-01"]);
  });

  it("starts on the first matching weekday after a start date that is not that weekday", () => {
    // starts Wed Nov 11: first Tuesday is Nov 17
    expect(dates(pendingShifts([sched({ starts_on: "2026-11-11" })], [], "2026-12-01"))).toEqual(["2026-11-17", "2026-11-24", "2026-12-01"]);
  });

  it("stops at the end date, inclusive", () => {
    const r = pendingShifts([sched({ starts_on: "2026-11-10", ends_on: "2026-11-24" })], [], "2026-12-01");
    expect(dates(r)).toEqual(["2026-11-10", "2026-11-17", "2026-11-24"]);
  });

  it("an end date in the future does not matter", () => {
    const r = pendingShifts([sched({ starts_on: "2026-11-24", ends_on: "2027-05-01" })], [], "2026-12-01");
    expect(dates(r)).toEqual(["2026-11-24", "2026-12-01"]);
  });

  it("paused schedules only offer shifts from the last two weeks, flagged paused", () => {
    const out = pendingShifts([sched({ paused: true })], [], "2026-12-01");
    expect(out.length).toBeGreaterThan(0);
    expect(out.length).toBeLessThanOrEqual(2);
    expect(out.every((p) => p.paused)).toBe(true);
  });

  it("drops dates that already have an entry for the place (name match is forgiving)", () => {
    const r = pendingShifts(
      [sched({ starts_on: "2026-11-10", organization_name: "St. Luke's Hospital" })],
      [entry("2026-11-17", "St Lukes Hospital")],
      "2026-12-01",
    );
    expect(dates(r)).toEqual(["2026-11-10", "2026-11-24", "2026-12-01"]);
  });

  it("an entry for another place on the same day does not hide the shift", () => {
    const r = pendingShifts([sched({ starts_on: "2026-12-01" })], [entry("2026-12-01", "Other Clinic")], "2026-12-01");
    expect(dates(r)).toEqual(["2026-12-01"]);
  });

  it("matches saved places by id, and never by name across two different ids", () => {
    const s = sched({ starts_on: "2026-12-01", opportunity_id: "opp-1" });
    expect(pendingShifts([s], [entry("2026-12-01", null, "opp-1")], "2026-12-01")).toEqual([]);
    expect(dates(pendingShifts([s], [entry("2026-12-01", "Mercy Hospital", "opp-2")], "2026-12-01"))).toEqual(["2026-12-01"]);
  });

  it("an entry linked to a saved place still hides a free-text schedule of the same name", () => {
    const s = sched({ starts_on: "2026-12-01", opportunity_id: null });
    expect(pendingShifts([s], [entry("2026-12-01", "mercy hospital", "opp-1")], "2026-12-01")).toEqual([]);
  });

  it("two schedules at the same place on the same weekday are both pending", () => {
    const r = pendingShifts([sched({ id: "a" }), sched({ id: "b" })], [], "2026-12-01");
    expect(r.filter((p) => p.date === "2026-12-01").map((p) => p.scheduleId).sort()).toEqual(["a", "b"]);
  });

  it("an entry with source_schedule_id hides only its own schedule's shift", () => {
    const e: ShiftEntryLike = { ...entry("2026-12-01"), source_schedule_id: "a", source_shift_date: "2026-12-01" };
    const r = pendingShifts([sched({ id: "a" }), sched({ id: "b" })], [e], "2026-12-01");
    const today = r.filter((p) => p.date === "2026-12-01").map((p) => p.scheduleId);
    expect(today).toEqual(["b"]);
  });

  it("keys a sourced entry by its source shift date, not the (editable) entry date", () => {
    const e: ShiftEntryLike = { ...entry("2026-12-02"), source_schedule_id: "a", source_shift_date: "2026-12-01" };
    const r = pendingShifts([sched({ id: "a" })], [e], "2026-12-01");
    expect(dates(r)).not.toContain("2026-12-01");
  });

  it("entries without source_schedule_id still match by place and date", () => {
    const r = pendingShifts([sched({ id: "a" }), sched({ id: "b" })], [entry("2026-12-01")], "2026-12-01");
    expect(r.filter((p) => p.date === "2026-12-01")).toEqual([]);
  });

  it("isShiftLogged follows the same rule", () => {
    const shift = { opportunity_id: null, organization_name: "Mercy Hospital", date: "2026-12-01", scheduleId: "b" };
    const e: ShiftEntryLike = { ...entry("2026-12-01"), source_schedule_id: "a", source_shift_date: "2026-12-01" };
    expect(isShiftLogged(shift, [e])).toBe(false);
    expect(isShiftLogged({ ...shift, scheduleId: "a" }, [e])).toBe(true);
    expect(isShiftLogged(shift, [entry("2026-12-01")])).toBe(true);
  });

  it("drops skipped dates, only for that schedule", () => {
    const a = sched({ id: "a", starts_on: "2026-11-24" });
    const b = sched({ id: "b", starts_on: "2026-11-24", organization_name: "Clinic B" });
    const r = pendingShifts([a, b], [], "2026-12-01", [{ schedule_id: "a", shift_date: "2026-11-24" }]);
    expect(r.map((p) => `${p.scheduleId}:${p.date}`)).toEqual(["b:2026-11-24", "b:2026-12-01", "a:2026-12-01"]);
  });

  it("an older unconfirmed shift stays pending after a later one is confirmed", () => {
    const r = pendingShifts([sched({ starts_on: "2026-11-10" })], [entry("2026-11-24")], "2026-12-01");
    expect(dates(r)).toEqual(["2026-11-10", "2026-11-17", "2026-12-01"]);
  });

  it("caps at the last 8 weeks", () => {
    const r = pendingShifts([sched({ starts_on: "2026-01-06" })], [], "2026-12-01");
    expect(r).toHaveLength(8);
    expect(r[0].date).toBe("2026-10-13");
    expect(r[7].date).toBe("2026-12-01");
  });

  it("the cap boundary: today minus 55 days is in, minus 56 is out", () => {
    // today Tue Dec 1: 55 days back = Oct 7 (Wed), 56 days back = Oct 6 (Tue, out)
    const r = pendingShifts([sched({ weekday: 3, starts_on: "2026-01-01" })], [], "2026-12-01");
    expect(r[0].date).toBe("2026-10-07");
    const t = pendingShifts([sched({ weekday: 2, starts_on: "2026-01-01" })], [], "2026-12-01");
    expect(t[0].date).toBe("2026-10-13");
  });

  it("handles year boundaries", () => {
    const r = pendingShifts([sched({ weekday: 5, starts_on: "2026-12-20" })], [], "2027-01-05");
    expect(dates(r)).toEqual(["2026-12-25", "2027-01-01"]);
  });

  it("handles a leap day", () => {
    const r = pendingShifts([sched({ weekday: 4, starts_on: "2024-02-20" })], [], "2024-03-02");
    expect(dates(r)).toEqual(["2024-02-22", "2024-02-29"]);
  });

  it("ignores broken schedules", () => {
    expect(pendingShifts([sched({ weekday: 9 }), sched({ hours: 0 })], [], "2026-12-01")).toEqual([]);
  });

  it("accepts date-times in date columns", () => {
    const r = pendingShifts([sched({ starts_on: "2026-12-01T00:00:00Z" })], [entry("2026-12-01T00:00:00")], "2026-12-01");
    expect(r).toEqual([]);
  });

  it("is deterministic when schedules overlap on a day (sorted by date, then place)", () => {
    const r = pendingShifts(
      [sched({ id: "z", organization_name: "Zeta Clinic", starts_on: "2026-12-01" }), sched({ id: "a", organization_name: "Alpha Clinic", starts_on: "2026-12-01" })],
      [],
      "2026-12-01",
    );
    expect(r.map((p) => p.organization_name)).toEqual(["Alpha Clinic", "Zeta Clinic"]);
  });
});

describe("today's shift and the clock", () => {
  const s = sched({ starts_on: "2026-12-01", start_time: "16:00:00", hours: 4 });
  it("is held back until the shift has probably ended", () => {
    expect(pendingShifts([s], [], "2026-12-01", [], 12 * 60)).toEqual([]);
    expect(pendingShifts([s], [], "2026-12-01", [], 19 * 60 + 59)).toEqual([]);
    expect(dates(pendingShifts([s], [], "2026-12-01", [], 20 * 60))).toEqual(["2026-12-01"]);
  });
  it("shows today's shift when no clock is given or the schedule has no start time", () => {
    expect(dates(pendingShifts([s], [], "2026-12-01"))).toEqual(["2026-12-01"]);
    expect(dates(pendingShifts([sched({ starts_on: "2026-12-01" })], [], "2026-12-01", [], 60))).toEqual(["2026-12-01"]);
  });
  it("a shift that runs past midnight is offered the next day, not before", () => {
    const night = sched({ starts_on: "2026-12-01", start_time: "22:00", hours: 4 });
    expect(pendingShifts([night], [], "2026-12-01", [], 23 * 60 + 59)).toEqual([]);
    expect(dates(pendingShifts([night], [], "2026-12-02", [], 0))).toEqual(["2026-12-01"]);
  });
  it("only today is held back; yesterday's shift is always offered", () => {
    const yesterday = sched({ weekday: 2, starts_on: "2026-12-01", start_time: "16:00", hours: 4 });
    expect(dates(pendingShifts([yesterday], [], "2026-12-02", [], 60))).toEqual(["2026-12-01"]);
  });
});

describe("local dates, midnight and DST", () => {
  // Dates built with the local constructor are the same wall-clock instant in any time zone the tests run in.
  it("localDate uses the local calendar day, not UTC", () => {
    expect(localDate(new Date(2026, 11, 1, 0, 0, 1))).toBe("2026-12-01");
    expect(localDate(new Date(2026, 11, 1, 23, 59, 59))).toBe("2026-12-01");
    expect(localDate(new Date(2026, 11, 2, 0, 0, 0))).toBe("2026-12-02");
    expect(localMinutes(new Date(2026, 11, 1, 23, 59))).toBe(23 * 60 + 59);
    expect(localMinutes(new Date(2026, 11, 1, 0, 0))).toBe(0);
  });

  it("one minute before and after midnight moves the shift correctly", () => {
    const s = sched({ weekday: 2, starts_on: "2026-12-01" });
    const before = pendingShifts([s], [], localDate(new Date(2026, 11, 1, 23, 59)));
    const after = pendingShifts([s], [], localDate(new Date(2026, 11, 2, 0, 1)));
    expect(dates(before)).toEqual(["2026-12-01"]);
    expect(dates(after)).toEqual(["2026-12-01"]);
    const nextTuesday = pendingShifts([s], [], localDate(new Date(2026, 11, 8, 0, 1)));
    expect(dates(nextTuesday)).toEqual(["2026-12-01", "2026-12-08"]);
  });

  it("keeps weekly spacing across US spring-forward (Mar 8 2026) and fall-back (Nov 1 2026)", () => {
    const sun = sched({ weekday: 0, starts_on: "2026-02-22" });
    const spring = pendingShifts([sun], [], localDate(new Date(2026, 2, 15, 12)));
    expect(dates(spring)).toEqual(["2026-02-22", "2026-03-01", "2026-03-08", "2026-03-15"]);
    const fall = pendingShifts([sched({ weekday: 0, starts_on: "2026-10-18" })], [], localDate(new Date(2026, 10, 8, 12)));
    expect(dates(fall)).toEqual(["2026-10-18", "2026-10-25", "2026-11-01", "2026-11-08"]);
    expect(fall.every((p) => weekdayOf(p.date) === 0)).toBe(true);
  });

  it("the shift on the DST change day itself is offered once, on the right date", () => {
    const r = pendingShifts([sched({ weekday: 0, starts_on: "2026-03-08" })], [entry("2026-03-01")], "2026-03-08");
    expect(dates(r)).toEqual(["2026-03-08"]);
    const f = pendingShifts([sched({ weekday: 0, starts_on: "2026-11-01" })], [], "2026-11-01");
    expect(dates(f)).toEqual(["2026-11-01"]);
  });

  it("an 8-week window across a DST change still has exactly 8 weekly occurrences", () => {
    const r = pendingShifts([sched({ weekday: 6, starts_on: "2026-01-01" })], [], "2026-03-14");
    expect(r).toHaveLength(8);
    expect(r.every((p) => weekdayOf(p.date) === 6)).toBe(true);
  });
});

describe("labels", () => {
  it("formats the row date", () => {
    expect(shiftDateLabel("2026-12-01")).toBe("Tue Dec 1");
    expect(shiftDateLabel("2027-01-31")).toBe("Sun Jan 31");
  });
  it("formats times", () => {
    expect(timeLabel("16:00:00")).toBe("4:00 PM");
    expect(timeLabel("00:30")).toBe("12:30 AM");
    expect(timeLabel("12:00")).toBe("12:00 PM");
    expect(timeLabel(null)).toBe("");
    expect(timeToMinutes("25:00")).toBeNull();
    expect(timeToMinutes("9:05")).toBe(545);
  });
});

describe("isScheduleEnded", () => {
  // 2026-12-02 is a Wednesday; Lena's Tuesday shift, ended on Wed Dec 2.
  it("a schedule ended today is ended at once (the round-5 'Ended but still listed' bug)", () => {
    expect(isScheduleEnded({ weekday: 2, starts_on: "2026-10-01", ends_on: "2026-12-02" }, "2026-12-02")).toBe(true);
  });
  it("an end date before the next occurrence counts as ended", () => {
    expect(isScheduleEnded({ weekday: 2, starts_on: "2026-10-01", ends_on: "2026-12-04" }, "2026-12-02")).toBe(true);
  });
  it("an end date on or after the next occurrence is still live", () => {
    expect(isScheduleEnded({ weekday: 2, starts_on: "2026-10-01", ends_on: "2026-12-08" }, "2026-12-02")).toBe(false);
    expect(isScheduleEnded({ weekday: 2, starts_on: "2026-10-01", ends_on: null }, "2026-12-02")).toBe(false);
  });
  it("a schedule that has not started yet is live when its first shift is on or before the end", () => {
    expect(isScheduleEnded({ weekday: 2, starts_on: "2026-12-08", ends_on: "2026-12-08" }, "2026-12-02")).toBe(false);
  });
});

describe("isShiftLogged", () => {
  const shift = { opportunity_id: null, organization_name: "Mercy Hospital", date: "2026-12-01" };
  it("is true for an entry on the same date at the same place", () => {
    expect(isShiftLogged(shift, [entry("2026-12-01", "mercy hospital")])).toBe(true);
  });
  it("is false for another date or another place", () => {
    expect(isShiftLogged(shift, [entry("2026-11-24"), entry("2026-12-01", "St Luke's")])).toBe(false);
  });
});

describe("startsOnAfterEdit", () => {
  const old = { weekday: 2, opportunity_id: "o1", organization_name: "Mercy Hospital", starts_on: "2026-09-01" };
  it("moves the start to today when the weekday changes", () => {
    expect(startsOnAfterEdit(old, { ...old, weekday: 3 }, "2026-12-03")).toBe("2026-12-03");
  });
  it("moves the start to today when the place changes", () => {
    expect(startsOnAfterEdit(old, { ...old, opportunity_id: null, organization_name: "Other Clinic" }, "2026-12-03")).toBe("2026-12-03");
  });
  it("keeps a future start date", () => {
    expect(startsOnAfterEdit({ ...old, starts_on: "2027-01-05" }, { ...old, starts_on: "2027-01-05", weekday: 4 }, "2026-12-03")).toBe("2027-01-05");
  });
  it("leaves hours-only edits alone", () => {
    expect(startsOnAfterEdit(old, { ...old }, "2026-12-03")).toBe("2026-09-01");
  });
  it("respects a start date the student changed", () => {
    expect(startsOnAfterEdit(old, { ...old, weekday: 3, starts_on: "2026-11-01" }, "2026-12-03")).toBe("2026-11-01");
  });
});
