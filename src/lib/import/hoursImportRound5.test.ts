import { describe, expect, it } from "vitest";
import {
  describeBadDate,
  matchActivity,
  parseHoursInput,
  parseImportedTotal,
  parsePeriod,
  problemMessage,
  validateHoursRow,
} from "./hoursImport";
import { isGenericPlace } from "@/lib/hoursMatching";

const REF = new Date(2026, 11, 2); // 2 Dec 2026
const TODAY = "2026-12-02";

describe("invalid dates (Diego, 2/30/2026)", () => {
  const res = parseHoursInput("Date,Organization,Hours\n2/30/2026,Mercy General,4", { ref: REF });
  const row = res.rows[0];
  it("keeps the text the student typed so the cell can be fixed", () => {
    expect(row.date).toBe("");
    expect(row.rawDate).toBe("2/30/2026");
  });
  it("gives a specific reason, not just 'Needs a date'", () => {
    expect(validateHoursRow(row, TODAY)).toEqual(["invalid_date"]);
    expect(problemMessage("invalid_date", row, TODAY)).toBe("Feb 30 isn't a real date (February 2026 has 28 days).");
  });
  it("describes other unreadable dates", () => {
    expect(describeBadDate("13/45/2026")).toMatch(/isn't/);
    expect(describeBadDate("soonish")).toContain("couldn't read");
    expect(describeBadDate("")).toBe("Add a date");
  });
  it("a blank date is 'missing', not 'invalid'", () => {
    const r = parseHoursInput("Date,Organization,Hours\n,Mercy General,4", { ref: REF }).rows[0];
    expect(validateHoursRow(r, TODAY)).toEqual(["missing_date"]);
  });
});

describe("period totals", () => {
  it("reads a leading Total label before a range", () => {
    const res = parseHoursInput("Date,Organization,Hours\nTotal 1/1/2026 to 2/28/2026,Mercy General,120", { ref: REF });
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0]).toMatchObject({ date: "2026-02-28", isTotal: true, hours: 120, period: { start: "2026-01-01", end: "2026-02-28" } });
    expect(res.rows[0].notes).toBe("Imported total for Jan 1, 2026 to Feb 28, 2026");
    expect(validateHoursRow(res.rows[0], TODAY)).toEqual([]);
  });
  it("reads 'Totals', dashes and 'through'", () => {
    expect(parsePeriod("Totals: 1/1/2026 - 2/28/2026", REF)?.range).toEqual({ start: "2026-01-01", end: "2026-02-28" });
    expect(parsePeriod("1/1/2026 – 2/28/2026", REF)?.range).toEqual({ start: "2026-01-01", end: "2026-02-28" });
    expect(parsePeriod("Jan 2026 through Feb 2026", REF)?.range).toEqual({ start: "2026-01-01", end: "2026-02-28" });
    expect(parsePeriod("Total 1/1/2026 to 2/28/2026", REF)?.labelled).toBe(true);
  });
  it("reads a month-year as that whole month (Ava, 'Total Oct 2026')", () => {
    const res = parseHoursInput("Date,Organization,Hours\nTotal Oct 2026,Mercy General,40\nOct 2026,Hope Clinic,12", { ref: REF });
    expect(res.rows.map((r) => [r.date, r.isTotal, r.period])).toEqual([
      ["2026-10-31", true, { start: "2026-10-01", end: "2026-10-31" }],
      ["2026-10-31", true, { start: "2026-10-01", end: "2026-10-31" }],
    ]);
  });
  it("a month still running is dated today, with the whole month in the note", () => {
    const r = parseHoursInput("Date,Organization,Hours\nDec 2026,Mercy General,10", { ref: REF }).rows[0];
    expect(r.date).toBe(TODAY);
    expect(r.notes).toBe("Imported total for Dec 1, 2026 to Dec 31, 2026");
    expect(validateHoursRow(r, TODAY)).toEqual([]);
  });
  it("text lines with a Total label or a month-year read too", () => {
    const res = parseHoursInput("Total 1/1/2026 to 2/28/2026 Mercy General 120 hours\nOct 2026 Hope Clinic 12 hours", { ref: REF });
    expect(res.rows.map((r) => [r.date, r.isTotal, r.organization, r.hours])).toEqual([
      ["2026-02-28", true, "Mercy General", 120],
      ["2026-10-31", true, "Hope Clinic", 12],
    ]);
  });
  it("a total that names one day is marked a total with no period", () => {
    const r = parseHoursInput("Date,Organization,Hours\nTotal 2/28/2026,Mercy General,120", { ref: REF }).rows[0];
    expect(r).toMatchObject({ date: "2026-02-28", isTotal: true, period: null });
    expect(parseImportedTotal(r.notes)).toEqual({ start: null, end: "2026-02-28" });
  });
  it("drops the sheet's own grand-total line so hours are not counted twice", () => {
    const res = parseHoursInput("Date,Organization,Hours\n3/3/2026,Mercy,4\nTotal,,4", { ref: REF });
    expect(res.rows).toHaveLength(1);
    expect(res.dropped).toBe(1);
  });
  it("parseImportedTotal reads the marker back", () => {
    expect(parseImportedTotal("Imported total for Jan 1, 2026 to Feb 28, 2026. Role: scribe")).toEqual({ start: "2026-01-01", end: "2026-02-28" });
    expect(parseImportedTotal("Helped in the ER")).toBeNull();
    expect(parseImportedTotal(null)).toBeNull();
  });
});

describe("a place that is not a place", () => {
  it("'All places' and blanks are flagged, never taken as a place", () => {
    const res = parseHoursInput("Start,End,Organization,Hours\n1/1/2026,2/28/2026,All places,120\n3/1/2026,3/1/2026,,3\n3/2/2026,3/2/2026,Various,2", { ref: REF });
    expect(res.rows.map((r) => [r.organization, r.placeGeneric])).toEqual([
      ["", true],
      ["", true],
      ["", true],
    ]);
    expect(validateHoursRow(res.rows[0], TODAY)).toEqual(["missing_org"]);
    expect(problemMessage("missing_org", res.rows[0])).toContain("No single place was given");
    // what the sheet said is kept
    expect(res.rows[0].notes).toContain("Place in your sheet: All places");
  });
  it("a real place is untouched", () => {
    expect(parseHoursInput("Date,Organization,Hours\n3/3/2026,Mercy General,4", { ref: REF }).rows[0]).toMatchObject({ organization: "Mercy General", placeGeneric: false });
  });
  it("isGenericPlace", () => {
    for (const n of ["All places", "all", "Various", "Unspecified place", "N/A", "Multiple sites", "", "  "]) expect(isGenericPlace(n)).toBe(true);
    for (const n of ["Mercy General", "Other Hospital", "St. Luke's"]) expect(isGenericPlace(n)).toBe(false);
  });
});

describe("activity names", () => {
  it("maps the names the app shows, including AMCAS categories, and keeps unmatched text in notes", () => {
    expect(matchActivity("Physician Shadowing/Clinical Observation")).toBe("shadowing");
    expect(matchActivity("Paid Employment - Medical/Clinical")).toBe("clinical_employment");
    expect(matchActivity("Research/Lab")).toBe("research");
    const r = parseHoursInput("Date,Organization,Activity,Hours\n3/3/2026,Mercy,Underwater basket weaving,4", { ref: REF }).rows[0];
    expect(r.notes).toBe("Role: Underwater basket weaving");
    const exact = parseHoursInput("Date,Organization,Activity,Hours\n3/3/2026,Mercy,Physician Shadowing/Clinical Observation,4", { ref: REF }).rows[0];
    expect(exact.activity_type).toBe("shadowing");
    expect(exact.notes).toBe("");
  });
  it("'Patient Care Experience' sets the PCE tag when no care column does", () => {
    const r = parseHoursInput("Date,Organization,Activity,Hours\n3/3/2026,Mercy,Patient Care Experience,4", { ref: REF }).rows[0];
    expect(r.care_level).toBe("pce");
  });
});
