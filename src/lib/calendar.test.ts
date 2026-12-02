import { describe, expect, it } from "vitest";
import { createOpportunityReminder, generateIcsContent } from "./calendar";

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
