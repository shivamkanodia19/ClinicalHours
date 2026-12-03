import { describe, expect, it } from "vitest";
import { hoursRowsToCsv } from "./hoursCsv";

describe("hoursRowsToCsv", () => {
  it("neutralizes formula cells and includes the care level", () => {
    const csv = hoursRowsToCsv([
      { entry_date: "2026-10-02", organization: "=cmd()", activity_type: "scribing", hours: 3, supervisor_name: "@x", care_level: "pce", moment: "-1+1" },
      { entry_date: "2026-10-01", organization: "Clinic", activity_type: null, hours: 1.5, supervisor_name: null, moment: null },
    ]);
    const lines = csv.split(/\r?\n/);
    expect(lines[0]).toBe("Date,Organization,Activity,Care level,Hours,Supervisor,Notes,Period start,Period end");
    expect(lines[1]).toBe("2026-10-01,Clinic,Clinical volunteering,,1.5,,,,");
    expect(lines[2]).toContain("'=cmd()");
    expect(lines[2]).toContain("PCE");
    expect(lines[2]).toContain("'@x");
    expect(lines[2]).toContain("'-1+1");
  });
});
