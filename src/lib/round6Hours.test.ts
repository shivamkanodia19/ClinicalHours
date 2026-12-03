import { describe, expect, it } from "vitest";
import { pendingShifts, type ShiftScheduleLike } from "./pendingShifts";
import { activitiesFileName, applicationSystem } from "./path";
import { formatHours } from "@/components/dashboard/goals";
import { parseHoursInput, problemMessage, validateHoursRow } from "./import/hoursImport";
import { UNDO_MS } from "./undoRemove";

const REF = new Date(2026, 11, 2);
const TODAY = "2026-12-02"; // a Wednesday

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
const dates = (r: ReturnType<typeof pendingShifts>) => r.map((p) => p.date);

describe("ended schedules (round 6, Zoe)", () => {
  it("keeps only occurrences up to the end date, marked as from an ended schedule", () => {
    // Ended Mon Nov 23: the Tuesdays through Nov 17 are earlier shifts that were never confirmed.
    const out = pendingShifts([sched({ starts_on: "2026-10-27", ends_on: "2026-11-23" })], [], TODAY);
    expect(dates(out)).toEqual(["2026-10-27", "2026-11-03", "2026-11-10", "2026-11-17"]);
    expect(out.every((p) => p.ended === true)).toBe(true);
  });
  it("a schedule that is still running is never marked ended", () => {
    const out = pendingShifts([sched({ starts_on: "2026-11-17", ends_on: "2026-12-30" })], [], TODAY);
    expect(dates(out)).toEqual(["2026-11-17", "2026-11-24", "2026-12-01"]);
    expect(out.some((p) => p.ended)).toBe(false);
  });
  it("a schedule ended today still offers its earlier shifts, marked ended", () => {
    const out = pendingShifts([sched({ weekday: 3, starts_on: "2026-11-18", ends_on: TODAY })], [], TODAY);
    expect(dates(out)).toEqual(["2026-11-18", "2026-11-25", "2026-12-02"]);
    expect(out.every((p) => p.ended)).toBe(true);
  });
  it("Undo for End stays up ten seconds", () => {
    expect(UNDO_MS).toBeGreaterThanOrEqual(10_000);
  });
});

describe("activitiesFileName (round 6: no AMCAS file name for a pre-PA)", () => {
  it("follows the student's application service", () => {
    expect(activitiesFileName(applicationSystem("pre_med"))).toBe("amcas-activities");
    expect(activitiesFileName(applicationSystem("pre_pa"))).toBe("caspa-activities");
    expect(activitiesFileName(applicationSystem("pre_nursing"))).toBe("nursingcas-activities");
    expect(activitiesFileName(applicationSystem("pre_dental"))).toBe("aadsas-activities");
  });
  it("is plain 'activities' when no service is named", () => {
    expect(activitiesFileName(applicationSystem("high_school"))).toBe("activities");
    expect(activitiesFileName({ name: "your application", named: false })).toBe("activities");
  });
});

describe("formatHours: one formatter with thousands separators (round 6)", () => {
  it("never prints 2000 beside 2,000", () => {
    expect(formatHours(2000)).toBe("2,000");
    expect(formatHours(1234.56)).toBe("1,234.56");
    expect(formatHours(0.25)).toBe("0.25");
    expect(formatHours(0.75)).toBe("0.75");
    expect(formatHours(999)).toBe("999");
    expect(formatHours(0)).toBe("0");
    expect(formatHours(12)).toBe("12");
    expect(formatHours(12.5)).toBe("12.5");
  });
});

describe('import preview: a plain "Total 9.5 hrs" line (round 6, Ivy)', () => {
  const res = parseHoursInput("Total 9.5 hrs\n3/3/2026 Mercy General 4 hours", { ref: REF });
  const row = res.rows.find((r) => r.hours === 9.5)!;
  it("becomes a row that says what is missing, never a silent dead row", () => {
    expect(row).toBeTruthy();
    expect(row.totalNoPeriod).toBe(true);
    const problems = validateHoursRow(row, TODAY);
    expect(problems).toEqual(expect.arrayContaining(["missing_date", "missing_org"]));
    expect(problemMessage("missing_date", row, TODAY)).toMatch(/looks like a total.*period or date.*remove the row/i);
  });
  it("an ordinary line is not marked as a total without a period", () => {
    expect(res.rows.find((r) => r.hours === 4)?.totalNoPeriod).toBeUndefined();
  });
});
