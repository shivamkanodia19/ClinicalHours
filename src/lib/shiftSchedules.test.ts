import { describe, expect, it } from "vitest";
import { isMissingTable, scheduleHref, validateScheduleInput } from "./shiftSchedules";

describe("isMissingTable", () => {
  it("recognizes a table that is not in the database yet", () => {
    expect(isMissingTable({ code: "42P01", message: 'relation "public.shift_schedules" does not exist' })).toBe(true);
    expect(isMissingTable({ code: "PGRST205", message: "Could not find the table 'public.shift_schedules' in the schema cache" })).toBe(true);
    expect(isMissingTable({ message: "Could not find the table" })).toBe(true);
  });
  it("does not treat other errors as missing", () => {
    expect(isMissingTable({ code: "42501", message: "permission denied" })).toBe(false);
    expect(isMissingTable({ message: "Failed to fetch" })).toBe(false);
    expect(isMissingTable(null)).toBe(false);
  });
});

describe("validateScheduleInput", () => {
  const ok = { organization_name: "Mercy", weekday: 2, hours: 4, starts_on: "2026-12-01", ends_on: null };
  it("accepts a good schedule", () => expect(validateScheduleInput(ok)).toBe(""));
  it("rejects bad input", () => {
    expect(validateScheduleInput({ ...ok, organization_name: "  " })).not.toBe("");
    expect(validateScheduleInput({ ...ok, weekday: -1 })).not.toBe("");
    expect(validateScheduleInput({ ...ok, weekday: 7 })).not.toBe("");
    expect(validateScheduleInput({ ...ok, hours: 0 })).not.toBe("");
    expect(validateScheduleInput({ ...ok, hours: NaN })).not.toBe("");
    expect(validateScheduleInput({ ...ok, hours: 24.5 })).not.toBe("");
    expect(validateScheduleInput({ ...ok, starts_on: "" })).not.toBe("");
    expect(validateScheduleInput({ ...ok, ends_on: "2026-11-01" })).not.toBe("");
    expect(validateScheduleInput({ ...ok, hours: 24 })).toBe("");
  });
});

describe("scheduleHref", () => {
  it("links a saved place by id and a free-text one by name", () => {
    expect(scheduleHref({ opportunityId: "abc", name: "X" })).toBe("/hours?schedule=1&src=tracker_accepted&opp=abc");
    expect(scheduleHref({ opportunityId: null, name: "My Clinic & Co" })).toBe("/hours?schedule=1&src=tracker_accepted&org=My+Clinic+%26+Co");
  });
});
