import { describe, expect, it } from "vitest";
import { hoursToCsv, hoursRowsToCsv, type HoursExportRow } from "./hoursCsv";
import { flagDuplicates, parseHoursInput, summarizeRows, validateHoursRow, type HoursDraft } from "./import/hoursImport";
import { UNSPECIFIED_PLACE } from "./hoursMatching";

const REF = new Date(2026, 11, 2); // 2 Dec 2026
const TODAY = "2026-12-02";

/** What the import dialog writes to experience_entries for a draft (see hoursImportData.insertImported). */
const stored = (d: HoursDraft): HoursExportRow => ({
  entry_date: d.date,
  organization: d.organization.trim(),
  activity_type: d.activity_type,
  hours: d.hours,
  supervisor_name: d.supervisor.trim() || null,
  care_level: d.care_level,
  notes: d.notes.trim() || null,
});

const PASTE = [
  "Date,Place,Hours,Activity,Supervisor,Notes,Care level",
  "3/3/2026,Mercy General,4,Clinical volunteering,Dr. Lee,\"Triage, then \"\"intake\"\" forms\",PCE",
  "3/10/2026,Mercy General,3.5,Shadowing,,=SUM(A1:A2) is how I tracked it,HCE",
  "3/17/2026,Hope Clinic,2.25,Research,,-notes start with a dash,",
  "Total 1/1/2026 to 2/28/2026,Mercy General,120,Clinical volunteering,,,PCE",
  "Total 9/1/2025 to 12/31/2025,All places,300,Clinical volunteering,,,HCE",
  "Total 2/28/2026,Various,40,Clinical volunteering,,Counted by my supervisor,",
].join("\n");

describe("hours CSV: export then import back (round 6, Ethan)", () => {
  const first = parseHoursInput(PASTE, { ref: REF });
  // The "All places" and "Various" totals were given the stand-in place in the preview ("Use Unspecified place").
  first.rows.forEach((r) => {
    if (!r.organization) r.organization = UNSPECIFIED_PLACE;
  });
  it("the first import reads every row, totals included", () => {
    expect(first.rows).toHaveLength(6);
    expect(first.rows.filter((r) => r.isTotal)).toHaveLength(3);
    expect(first.rows.every((r) => validateHoursRow(r, TODAY).length === 0)).toBe(true);
  });

  const entries = first.rows.map(stored);
  const csv = hoursToCsv(entries, { categoryHeader: "Experience category", category: () => "Community Service/Volunteer - Medical/Clinical", careColumn: true });

  it("writes the period of a total, the care level and the place exactly as stored", () => {
    const lines = csv.split(/\r?\n/);
    expect(lines[0]).toBe("Date,Organization,Activity,Experience category,Care level,Hours,Supervisor,Notes,Period start,Period end");
    expect(csv).toContain("Unspecified place");
    expect(csv).toContain("2026-01-01,2026-02-28");
    expect(csv).toContain("Patient care (PCE)");
    expect(csv).toContain("Healthcare (HCE)");
    // Formula-looking cells are neutralized with a leading apostrophe, as on every other export.
    expect(csv).toContain("'=SUM(A1:A2)");
  });

  const back = parseHoursInput(csv, { ref: REF });

  it("reads every exported row back, byte for byte, with nothing flagged", () => {
    expect(back.readable).toBe(true);
    expect(back.rows).toHaveLength(first.rows.length);
    expect(back.rows.map((r) => validateHoursRow(r, TODAY))).toEqual(back.rows.map(() => []));
  });

  it("keeps totals as totals with their period (not one 120-hour day)", () => {
    const totals = back.rows.filter((r) => r.isTotal);
    expect(totals).toHaveLength(3);
    expect(totals.map((r) => r.period)).toEqual([
      { start: "2025-09-01", end: "2025-12-31" },
      { start: "2026-01-01", end: "2026-02-28" },
      null, // "Total 2/28/2026" named one day only
    ]);
    expect(totals.every((r) => r.placeGeneric !== true)).toBe(true);
  });

  it("accepts Unspecified place as a place, not a gap", () => {
    const unspecified = back.rows.filter((r) => r.organization === UNSPECIFIED_PLACE);
    expect(unspecified).toHaveLength(2);
    expect(unspecified.every((r) => !r.placeGeneric)).toBe(true);
  });

  it("round-trips care level, notes with commas, quotes and a leading =, and the total marker without doubling it", () => {
    const get = (date: string, hours: number) => back.rows.find((r) => r.date === date && r.hours === hours)!;
    expect(get("2026-03-03", 4).notes).toBe('Triage, then "intake" forms');
    expect(get("2026-03-03", 4).care_level).toBe("pce");
    expect(get("2026-03-10", 3.5).notes).toBe("=SUM(A1:A2) is how I tracked it");
    expect(get("2026-03-10", 3.5).care_level).toBe("hce");
    expect(get("2026-03-17", 2.25).notes).toBe("-notes start with a dash");
    expect(get("2026-02-28", 120).notes).toBe("Imported total for Jan 1, 2026 to Feb 28, 2026");
    expect(get("2026-02-28", 40).notes).toBe("Place in your sheet: Various. Imported total for Feb 28, 2026. Counted by my supervisor");
    expect(get("2026-02-28", 40).care_level).toBeNull();
  });

  it("every row skips as a duplicate when nothing changed", () => {
    const existing = entries.map((e) => ({ date: e.entry_date, organization: e.organization, hours: e.hours ?? 0 }));
    expect(flagDuplicates(back.rows, existing)).toEqual(back.rows.map(() => true));
  });

  it("a second export of the re-import is identical (stable)", () => {
    const again = hoursToCsv(back.rows.map(stored), { categoryHeader: "Experience category", category: () => "Community Service/Volunteer - Medical/Clinical", careColumn: true });
    expect(again).toBe(csv);
  });

  it("place counts agree: Unspecified place is not a place", () => {
    expect(summarizeRows(back.rows).places).toBe(2);
  });
});

describe("older exports and the settings download", () => {
  it("a round 5 export (no period columns) still reads totals back from the note", () => {
    const old = [
      "Date,Organization,Activity,Experience category,Care level,Hours,Supervisor,Notes",
      '2026-02-28,Mercy General,Clinical volunteering,Community Service/Volunteer - Medical/Clinical,,120,,Imported total for Jan 1, 2026 to Feb 28, 2026',
    ].join("\n");
    // The unquoted commas in the note make this a messy row; the quoted form is what the app wrote.
    const quoted = old.replace("Imported total for Jan 1, 2026 to Feb 28, 2026", '"Imported total for Jan 1, 2026 to Feb 28, 2026"');
    const r = parseHoursInput(quoted, { ref: REF }).rows[0];
    expect(r).toMatchObject({ isTotal: true, hours: 120, date: "2026-02-28", period: { start: "2026-01-01", end: "2026-02-28" } });
    expect(validateHoursRow(r, TODAY)).toEqual([]);
  });

  it("the settings export uses the same columns, so it imports too", () => {
    const csv = hoursRowsToCsv([
      { entry_date: "2026-03-03", organization: UNSPECIFIED_PLACE, activity_type: "clinical_volunteering", hours: 120, supervisor_name: null, care_level: "pce", moment: "Imported total for Jan 1, 2026 to Mar 3, 2026" },
    ]);
    const r = parseHoursInput(csv, { ref: REF }).rows[0];
    expect(r).toMatchObject({ organization: UNSPECIFIED_PLACE, isTotal: true, care_level: "pce", hours: 120 });
    expect(validateHoursRow(r, TODAY)).toEqual([]);
  });
});
