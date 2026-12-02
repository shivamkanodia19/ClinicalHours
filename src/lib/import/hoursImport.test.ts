import { describe, expect, it } from "vitest";
import {
  flagDuplicates,
  matchActivity,
  matchRowsToPlaces,
  parseDateRange,
  parseHours,
  parseHoursInput,
  parseLooseDate,
  summarizeRows,
  summaryText,
  validateHoursRow,
} from "./hoursImport";
import { hoursRowsToCsv } from "@/lib/hoursCsv";
import { HOUR_TYPES, amcasCategory, hourTypeLabel } from "@/components/dashboard/hourTypes";
import { safeCell } from "@/lib/tracker/csv";

const REF = new Date(2026, 11, 2); // 2 Dec 2026
const TODAY = "2026-12-02";

describe("parseHours", () => {
  it.each([
    ["3", 3],
    ["3.5", 3.5],
    ["3h", 3],
    ["3 hrs", 3],
    ["3 hours", 3],
    ["3:30", 3.5],
    ["1h 30m", 1.5],
    ["90 min", 1.5],
    ["3,5", 3.5],
    ["1,200", 1200],
    [" 2.25 ", 2.25],
  ])("%s -> %s", (raw, want) => expect(parseHours(raw)).toBe(want));
  it.each(["", "abc", "3 apples", "12/3", "3:75"])("rejects %j", (raw) => expect(parseHours(raw)).toBeNull());
});

describe("dates", () => {
  it("reads ISO, US, long and month-year forms", () => {
    expect(parseLooseDate("2025-03-03", REF)).toBe("2025-03-03");
    expect(parseLooseDate("3/3/2025", REF)).toBe("2025-03-03");
    expect(parseLooseDate("Mar 3 2025", REF)).toBe("2025-03-03");
    expect(parseLooseDate("March 3, 2025", REF)).toBe("2025-03-03");
    expect(parseLooseDate("Jan 2024", REF, "start")).toBe("2024-01-01");
    expect(parseLooseDate("Feb 2024", REF, "end")).toBe("2024-02-29");
    expect(parseLooseDate("present", REF)).toBe(TODAY);
    expect(parseLooseDate("nope", REF)).toBeNull();
  });
  it("reads ranges written several ways", () => {
    expect(parseDateRange("1/2/2024 - 5/30/2024", REF)).toEqual({ start: "2024-01-02", end: "2024-05-30" });
    expect(parseDateRange("1/2/2024-5/30/2024", REF)).toEqual({ start: "2024-01-02", end: "2024-05-30" });
    expect(parseDateRange("2024-01-02 to 2024-05-30", REF)).toEqual({ start: "2024-01-02", end: "2024-05-30" });
    expect(parseDateRange("Jan 2024 to Present", REF)).toEqual({ start: "2024-01-01", end: TODAY });
    expect(parseDateRange("3/3/2025", REF)).toBeNull();
  });
});

describe("pasted spreadsheet cells (tab separated)", () => {
  const sheet = [
    "Date\tHospital\tHours\tRole\tSupervisor\tNotes",
    "3/3/2025\tMercy General\t4\tER volunteer\tDr. Lee\tHelped transport patients",
    "3/10/2025\tMercy General\t3.5\t\t\t",
    "Mar 17 2025\tSt. Luke's\t3h\tShadowing\tDr. Patel\t\"Saw a rounds,\nthen clinic\"",
  ].join("\n");
  const res = parseHoursInput(sheet, { ref: REF });

  it("detects the header and maps columns by synonym", () => {
    expect(res.mode).toBe("table");
    expect(res.headerDetected).toBe(true);
    expect(res.rows).toHaveLength(3);
    expect(res.mapping.organization).toBe(1);
  });
  it("reads each field", () => {
    const [a, b, c] = res.rows;
    expect(a).toMatchObject({ date: "2025-03-03", organization: "Mercy General", hours: 4, supervisor: "Dr. Lee", activity_type: "clinical_volunteering" });
    expect(a.notes).toBe("Role: ER volunteer. Helped transport patients");
    expect(b).toMatchObject({ date: "2025-03-10", hours: 3.5, notes: "" });
    expect(c).toMatchObject({ date: "2025-03-17", hours: 3, activity_type: "shadowing" });
    expect(c.notes).toBe("Saw a rounds,\nthen clinic");
  });
});

describe("CSV", () => {
  it("handles quoted commas and unknown columns", () => {
    const csv = 'Date,Organization,Hours,Mood\n2025-04-01,"Hope Clinic, North",2,happy\n2025-04-02,Hope Clinic,2,ok';
    const res = parseHoursInput(csv, { ref: REF });
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0].organization).toBe("Hope Clinic, North");
    expect(res.ignoredColumns).toEqual(["Mood"]);
  });
  it("strips a code fence from an AI answer", () => {
    const res = parseHoursInput("```csv\nDate,Organization,Hours\n2025-04-01,Hope Clinic,2\n```", { ref: REF });
    expect(res.rows).toHaveLength(1);
  });
  it("finds columns without a header from what the cells look like", () => {
    const res = parseHoursInput("3/3/2025\tMercy General\t4\n3/10/2025\tMercy General\t3.5", { ref: REF });
    expect(res.headerDetected).toBe(false);
    expect(res.rows.map((r) => [r.date, r.organization, r.hours])).toEqual([
      ["2025-03-03", "Mercy General", 4],
      ["2025-03-10", "Mercy General", 3.5],
    ]);
  });
  it("lets the student point at the hours column when the header is unfamiliar", () => {
    const text = "Date,Place,Amount\n2025-04-01,Hope Clinic,2";
    const first = parseHoursInput(text, { ref: REF });
    expect(first.readable).toBe(false);
    expect(first.headers).toEqual(["Date", "Place", "Amount"]);
    const fixed = parseHoursInput(text, { ref: REF, mapping: { date: 0, organization: 1, hours: 2 } });
    expect(fixed.rows).toHaveLength(1);
  });
});

describe("totals rows", () => {
  it("turns a date range into one entry dated the end, with a note", () => {
    const res = parseHoursInput("Start date,End date,Organization,Hours\n1/2/2024,5/30/2024,Mercy General,120", { ref: REF });
    expect(res.rows).toHaveLength(1);
    const r = res.rows[0];
    expect(r).toMatchObject({ date: "2024-05-30", hours: 120, isTotal: true, organization: "Mercy General" });
    expect(r.notes).toBe("Imported total for Jan 2, 2024 to May 30, 2024");
    expect(validateHoursRow(r, TODAY)).toEqual([]);
  });
  it("accepts the range in the date column", () => {
    const res = parseHoursInput("Date,Organization,Hours\nJan 2024 - May 2024,Mercy General,120", { ref: REF });
    expect(res.rows[0]).toMatchObject({ date: "2024-05-31", isTotal: true, hours: 120 });
  });
  it("only a total may exceed 24 hours", () => {
    const res = parseHoursInput("Date,Organization,Hours\n2025-04-01,Hope Clinic,30\n2025-01-01 to 2025-04-01,Hope Clinic,30", { ref: REF });
    expect(validateHoursRow(res.rows[0], TODAY)).toEqual(["hours_over_24"]);
    expect(validateHoursRow(res.rows[1], TODAY)).toEqual([]);
  });
});

describe("messy text", () => {
  const text = [
    "My volunteer hours",
    "- 3/3/2025 Mercy General 4 hours",
    "- Hope Clinic: 120 hours from Jan 2024 to May 2024",
    "Mar 17 2025 at St. Luke's, 3h 30m",
    "Nowhere Clinic 2",
  ].join("\n");
  const res = parseHoursInput(text, { ref: REF });
  it("reads lines and drops headings", () => {
    expect(res.mode).toBe("text");
    expect(res.rows).toHaveLength(4);
    expect(res.dropped).toBe(1);
  });
  it("pulls out date, hours and place", () => {
    expect(res.rows[0]).toMatchObject({ date: "2025-03-03", hours: 4, organization: "Mercy General" });
    expect(res.rows[1]).toMatchObject({ date: "2024-05-31", hours: 120, organization: "Hope Clinic", isTotal: true });
    expect(res.rows[2]).toMatchObject({ date: "2025-03-17", hours: 3.5 });
    expect(res.rows[2].organization).toBe("St. Luke's");
  });
  it("keeps a row with no date so the student can add one", () => {
    expect(res.rows[3]).toMatchObject({ organization: "Nowhere Clinic", hours: 2, date: "" });
    expect(validateHoursRow(res.rows[3], TODAY)).toEqual(["missing_date"]);
  });
  it("is unreadable when there is only prose", () => {
    const prose = parseHoursInput("I did a lot of volunteering last year at a few places and loved it", { ref: REF });
    expect(prose.readable).toBe(false);
    expect(prose.rows).toEqual([]);
    expect(parseHoursInput("   ", { ref: REF }).readable).toBe(false);
  });
});

describe("validation", () => {
  const ok = { id: 1, date: "2025-03-03", organization: "X", hours: 3, activity_type: "other", supervisor: "", notes: "", care_level: null, isTotal: false } as const;
  it("flags each problem", () => {
    expect(validateHoursRow({ ...ok }, TODAY)).toEqual([]);
    expect(validateHoursRow({ ...ok, date: "" }, TODAY)).toEqual(["missing_date"]);
    expect(validateHoursRow({ ...ok, date: "2027-01-01" }, TODAY)).toEqual(["future_date"]);
    expect(validateHoursRow({ ...ok, hours: null }, TODAY)).toEqual(["missing_hours"]);
    expect(validateHoursRow({ ...ok, hours: 0 }, TODAY)).toEqual(["missing_hours"]);
    expect(validateHoursRow({ ...ok, hours: 25 }, TODAY)).toEqual(["hours_over_24"]);
    expect(validateHoursRow({ ...ok, organization: " " }, TODAY)).toEqual(["missing_org"]);
  });
});

describe("saved places and duplicates", () => {
  it("matches typed names with the existing matcher", () => {
    const rows = parseHoursInput("Date,Organization,Hours\n2025-03-03,St Lukes,4\n2025-03-04,Elsewhere,2", { ref: REF }).rows;
    const m = matchRowsToPlaces(rows, [{ id: "p1", name: "St. Luke's" }]);
    expect(m[0]?.id).toBe("p1");
    expect(m[1]).toBeNull();
  });
  it("flags rows that match an existing entry on date, place and hours", () => {
    const rows = parseHoursInput("Date,Organization,Hours\n2025-03-03,St Lukes,4\n2025-03-03,St Lukes,5", { ref: REF }).rows;
    expect(flagDuplicates(rows, [{ date: "2025-03-03", organization: "St. Luke's", hours: 4 }])).toEqual([true, false]);
  });
  it("summarizes", () => {
    const s = summarizeRows([
      { organization: "A", hours: 4 },
      { organization: "a", hours: 2.5 },
      { organization: "B", hours: 1 },
    ]);
    expect(s).toEqual({ sessions: 3, hours: 7.5, places: 2 });
    expect(summaryText(s)).toBe("Added 3 sessions, 7.5 hours across 2 places");
    expect(summaryText({ sessions: 1, hours: 1, places: 1 })).toBe("Added 1 session, 1 hour across 1 place");
  });
});

describe("activity", () => {
  it("maps labels, values and roles", () => {
    for (const t of HOUR_TYPES) expect(matchActivity(t.label)).toBe(t.value);
    expect(matchActivity("ER volunteer")).toBe("clinical_volunteering");
    expect(matchActivity("physician shadowing")).toBe("shadowing");
    expect(matchActivity("")).toBeNull();
  });
});

describe("round trip", () => {
  it("reads the account's own Hours CSV export back", () => {
    const rows = [
      { entry_date: "2025-03-03", organization: "Mercy General", activity_type: "clinical_volunteering", hours: 4, supervisor_name: "Dr. Lee", moment: "Helped, a lot", care_level: "pce" },
      { entry_date: "2025-03-10", organization: "=Evil, Clinic", activity_type: "shadowing", hours: 3.5, supervisor_name: null, moment: null },
    ];
    const res = parseHoursInput(hoursRowsToCsv(rows), { ref: REF });
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0]).toMatchObject({ date: "2025-03-03", organization: "Mercy General", hours: 4, supervisor: "Dr. Lee", notes: "Helped, a lot", care_level: "pce" });
    // the export adds a leading apostrophe to formula-looking cells; import removes it
    expect(res.rows[1].organization).toBe("=Evil, Clinic");
    expect(res.rows[1].activity_type).toBe("shadowing");
  });
  it("reads the Hours page spreadsheet export back", () => {
    const header = "Date,Organization,Activity,Experience category,Hours,Supervisor,Notes";
    const csvCell = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`;
    const logs = [
      { d: "2025-03-03", o: "Mercy General", t: "clinical_volunteering", h: 4, s: "Dr. Lee", n: 'Said "hi", left' },
      { d: "2025-03-10", o: "Hope Clinic", t: "shadowing", h: 3.5, s: "", n: "" },
      { d: "2025-03-11", o: "-dash start", t: "research", h: 2, s: "", n: "" },
    ];
    const body = logs.map((l) => [l.d, safeCell(l.o), hourTypeLabel(l.t), amcasCategory(l.t), l.h, safeCell(l.s), safeCell(l.n)].map(csvCell).join(","));
    const res = parseHoursInput([header, ...body].join("\n"), { ref: REF });
    expect(res.ignoredColumns).toEqual([]);
    expect(res.rows.map((r) => [r.date, r.organization, r.activity_type, r.hours, r.supervisor, r.notes])).toEqual(
      logs.map((l) => [l.d, l.o, l.t, l.h, l.s, l.n]),
    );
  });
  it("reads the Hours page export with a Care level column", () => {
    const csv =
      "Date,Organization,Activity,AMCAS experience type,Care level,Hours,Supervisor,Notes\n2025-03-03,Mercy,Shadowing,Physician Shadowing/Clinical Observation,Healthcare (HCE),4,,";
    const r = parseHoursInput(csv, { ref: REF }).rows[0];
    expect(r).toMatchObject({ activity_type: "shadowing", care_level: "hce", hours: 4 });
  });
});

describe("AI helper prompt", () => {
  it("asks for the exact columns the parser reads, including a period in the Date column for totals", async () => {
    const { HOURS_IMPORT_PROMPT } = await import("./llmPrompts");
    expect(HOURS_IMPORT_PROMPT).toContain("Date,Organization,Activity,Hours,Supervisor,Notes");
    const answer = "Date,Organization,Activity,Hours,Supervisor,Notes\n2025-03-03,Mercy General,Clinical volunteering,4,,\n2024-01-02 to 2024-05-30,Hope Clinic,Shadowing,120,Dr. Lee,";
    const res = parseHoursInput(answer, { ref: REF });
    expect(res.rows.map((r) => [r.date, r.hours, r.isTotal, r.activity_type])).toEqual([
      ["2025-03-03", 4, false, "clinical_volunteering"],
      ["2024-05-30", 120, true, "shadowing"],
    ]);
  });
});
