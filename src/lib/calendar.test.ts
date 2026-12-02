import { describe, expect, it } from "vitest";
import { createOpportunityReminder, generateIcsContent, generateWeeklyShiftIcs, weeklyShiftHasOccurrence } from "./calendar";

describe("generateIcsContent", () => {
  const ics = generateIcsContent(createOpportunityReminder("St. Mary's, Austin", new Date("2026-12-10T14:00:00Z"), "Austin, TX"));
  const lines = ics.split("\r\n");

  it("alerts at the event time inside the event", () => {
    const start = lines.indexOf("BEGIN:VALARM");
    const end = lines.indexOf("END:VALARM");
    expect(start).toBeGreaterThan(lines.indexOf("BEGIN:VEVENT"));
    expect(end).toBeGreaterThan(start);
    expect(end).toBeLessThan(lines.indexOf("END:VEVENT"));
    expect(lines.slice(start, end)).toContain("TRIGGER:PT0S");
    expect(lines.slice(start, end)).toContain("ACTION:DISPLAY");
  });

  it("still describes the event", () => {
    expect(lines).toContain("DTSTART:20261210T140000Z");
    expect(ics).toContain("SUMMARY:Follow up: St. Mary's\\, Austin");
  });
});

describe("generateWeeklyShiftIcs", () => {
  const base = { id: "abc", place: "Mercy Hospital", weekday: 2, firstDate: "2026-12-01", startTime: "16:00:00", hours: 4, untilDate: null, logUrl: "https://example.com/hours?confirm=1" };
  const lines = (o = {}) => generateWeeklyShiftIcs({ ...base, ...o }, new Date("2026-11-30T12:00:00Z")).split("\r\n");

  it("repeats weekly on the right day at local wall-clock time, alerting at the end of the shift", () => {
    const l = lines();
    expect(l).toContain("DTSTART:20261201T160000");
    expect(l).toContain("DTEND:20261201T200000");
    expect(l).toContain("RRULE:FREQ=WEEKLY;BYDAY=TU");
    expect(l).toContain("UID:shift-abc@clinicalhours.org");
    expect(l).toContain("TRIGGER;RELATED=END:PT0S");
    expect(l).toContain("DESCRIPTION:Log your shift at Mercy Hospital");
    expect(l.join("\n")).toContain("hours?confirm=1");
  });
  it("a shift past midnight ends on the next day", () => {
    expect(lines({ startTime: "22:00", hours: 4 })).toContain("DTEND:20261202T020000");
  });
  it("ends the recurrence on the end date", () => {
    expect(lines({ untilDate: "2027-03-30" })).toContain("RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20270330T235959");
  });
  it("without a start time it is a timed 5 PM event, not all-day, with the alert at its end", () => {
    const l = lines({ startTime: null, untilDate: "2027-03-30" });
    expect(l).toContain("DTSTART:20261201T170000");
    expect(l).toContain("DTEND:20261201T210000");
    expect(l).toContain("RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20270330T235959");
    expect(l).toContain("TRIGGER;RELATED=END:PT0S");
    expect(l.join("\n")).not.toContain("VALUE=DATE");
  });
  it("never emits UNTIL before DTSTART: an ended schedule gets no file", () => {
    // Lena: ended Dec 2, the next Tuesday is Dec 8.
    expect(generateWeeklyShiftIcs({ ...base, firstDate: "2026-12-08", untilDate: "2026-12-02" })).toBe("");
    expect(weeklyShiftHasOccurrence({ firstDate: "2026-12-08", untilDate: "2026-12-02" })).toBe(false);
    expect(weeklyShiftHasOccurrence({ firstDate: "2026-12-08", untilDate: "2026-12-08" })).toBe(true);
    expect(weeklyShiftHasOccurrence({ firstDate: "2026-12-08", untilDate: null })).toBe(true);
  });
  it("folds long lines to 75 octets", () => {
    const l = generateWeeklyShiftIcs({ ...base, place: "A".repeat(200) }).split("\r\n");
    expect(l.every((x) => new TextEncoder().encode(x).length <= 75)).toBe(true);
  });
});
