import { describe, expect, it } from "vitest";
import Papa from "papaparse";
import { flagAlreadyTracked, parseDateCell, parseImport, rowsToCsv, safeCell } from "./csv";
import { mergeRows } from "./rows";

describe("parseDateCell", () => {
  it("accepts ISO and US formats, rejects junk and impossible dates", () => {
    expect(parseDateCell("2026-03-05")).toBe("2026-03-05");
    expect(parseDateCell("3/5/2026")).toBe("2026-03-05");
    expect(parseDateCell("3/5/26")).toBe("2026-03-05");
    expect(parseDateCell("2026-02-30")).toBeNull();
    expect(parseDateCell("next week")).toBeNull();
    expect(parseDateCell("")).toBeNull();
  });
});

describe("parseImport", () => {
  it("maps flexible headers and normalizes values", () => {
    const csv = [
      "Clinic,Position,Stage,Date applied,Due date,Hours,Notes,Email",
      'Mercy Hospital,Volunteer,applied,3/1/2026,2026-04-01,"12.5","Met ""Dr. P""",a@b.org',
      ",,,,,,,",
      "Free Clinic,,bogus,,,abc,,",
    ].join("\n");
    const r = parseImport(csv);
    expect(r.missingSiteColumn).toBe(false);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({
      organization_name: "Mercy Hospital",
      role_title: "Volunteer",
      status: "Applied",
      applied_on: "2026-03-01",
      deadline: "2026-04-01",
      hours: 12.5,
      notes: 'Met "Dr. P"',
      contact_email: "a@b.org",
    });
    expect(r.rows[1]).toMatchObject({ status: "Saved", hours: null });
  });
  it("warns per cell about invalid dates, unknown statuses and bad hours", () => {
    const r = parseImport("Site,Status,Applied,Follow-up,Hours\nA,Applied,2026-13-40,,5\nB,Hired,2026-01-02,3/4/2026,lots\nC,,,,");
    expect(r.rows[0].applied_on).toBeNull();
    expect(r.warnings.map((w) => [w.row, w.field])).toEqual([[1, "Applied"], [2, "Status"], [2, "Hours"]]);
    expect(r.warnings[0]).toMatchObject({ site: "A", value: "2026-13-40" });
    expect(parseImport("Site\nA").warnings).toEqual([]);
  });
  it("skips rows with no name and reports a missing site column", () => {
    expect(parseImport("Site,Role\n,Scribe\nA,B").skipped).toBe(1);
    expect(parseImport("Foo,Bar\n1,2").missingSiteColumn).toBe(true);
  });
  it("clips overlong fields to DB limits", () => {
    const r = parseImport(`Site\n${"x".repeat(500)}`);
    expect(r.rows[0].organization_name).toHaveLength(200);
  });
});

describe("rowsToCsv", () => {
  it("round-trips and neutralizes formulas", () => {
    expect(safeCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(safeCell("Mercy")).toBe("Mercy");
    const rows = mergeRows(
      [],
      [
        {
          id: "c",
          organization_name: "=cmd",
          role_title: "Scribe, night",
          location: null,
          website: null,
          status: "Applied",
          applied_on: "2026-03-01",
          deadline: null,
          follow_up_on: null,
          contact_name: null,
          contact_email: null,
          hours: 3,
          notes: null,
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
    );
    const csv = rowsToCsv(rows);
    const back = Papa.parse<string[]>(csv).data;
    expect(back[0][0]).toBe("Site");
    expect(back[1][0]).toBe("'=cmd");
    expect(back[1][1]).toBe("Scribe, night");
    expect(back[1][8]).toBe("3");
  });
});

describe("flagAlreadyTracked", () => {
  it("flags rows whose place is already in the tracker, ignoring case, punctuation and import suffixes", () => {
    const rows = [
      { organization_name: "Massachusetts General Hospital" },
      { organization_name: "the Valle del Sol_502" },
      { organization_name: "Brand New Clinic" },
    ];
    expect(flagAlreadyTracked(rows, ["massachusetts general hospital", "Valle del Sol", "Other"])).toEqual([true, true, false]);
    expect(flagAlreadyTracked(rows, [])).toEqual([false, false, false]);
  });
});
