import { describe, expect, it } from "vitest";
import {
  buildApplicationSummary,
  experienceCategory,
  groupFields,
  hoursText,
  monthYear,
  summaryToCsv,
  summaryToHtml,
  summaryTotals,
  type SummaryEntry,
  type SummarySchedule,
  weeklyAverage,
} from "./applicationSummary";

const e = (over: Partial<SummaryEntry> = {}): SummaryEntry => ({
  id: Math.random().toString(36).slice(2),
  organization: "Mercy Hospital",
  organization_id: null,
  activity_type: "clinical_volunteering",
  care_level: null,
  session_date: "2026-09-01",
  hours: 4,
  supervisor_name: null,
  notes: null,
  ...over,
});

describe("experienceCategory", () => {
  it("CASPA splits patient care from healthcare experience by the PCE/HCE tag", () => {
    expect(experienceCategory("CASPA", "clinical_employment", "pce")).toEqual({ label: "Patient Care Experience", exact: true });
    expect(experienceCategory("CASPA", "clinical_employment", "hce").label).toBe("Healthcare Experience");
    expect(experienceCategory("CASPA", "clinical_volunteering", null).label).toBe("Healthcare Experience");
    expect(experienceCategory("CASPA", "shadowing").label).toBe("Shadowing");
    expect(experienceCategory("CASPA", "volunteering").label).toBe("Volunteer");
    expect(experienceCategory("CASPA", "community_service").label).toBe("Volunteer");
    expect(experienceCategory("CASPA", "research").label).toBe("Research");
    expect(experienceCategory("CASPA", "teaching_tutoring").label).toBe("Teaching Experience");
    expect(experienceCategory("CASPA", "leadership").label).toBe("Leadership Experience");
    expect(experienceCategory("CASPA", "other").label).toBe("Extracurricular Activities");
  });
  it("AADSAS", () => {
    expect(experienceCategory("AADSAS", "shadowing").label).toBe("Dental Shadowing (In-Person)");
    expect(experienceCategory("AADSAS", "clinical_volunteering").label).toBe("Volunteer");
    expect(experienceCategory("AADSAS", "clinical_employment").label).toBe("Employment");
    expect(experienceCategory("AADSAS", "research").label).toBe("Research");
    expect(experienceCategory("AADSAS", "leadership").label).toBe("Extracurricular Activities");
  });
  it("NursingCAS keeps our own label when it has no category", () => {
    expect(experienceCategory("NursingCAS", "clinical_volunteering").label).toBe("Patient/Healthcare Experience");
    expect(experienceCategory("NursingCAS", "community_service").label).toBe("Community Enrichment");
    expect(experienceCategory("NursingCAS", "research")).toEqual({ label: "Research", exact: false });
  });
  it("AMCAS and neutral wording use the existing labels", () => {
    expect(experienceCategory("AMCAS", "shadowing").label).toBe("Physician Shadowing/Clinical Observation");
    expect(experienceCategory("your application", "shadowing")).toEqual({ label: "Shadowing", exact: false });
  });
  it("defaults a missing type to clinical volunteering", () => {
    expect(experienceCategory("AMCAS", null).label).toBe("Community Service/Volunteer - Medical/Clinical");
  });
});

describe("buildApplicationSummary", () => {
  const today = "2026-12-01";

  it("groups by place, totals hours and dates, and averages per week", () => {
    const g = buildApplicationSummary(
      [
        e({ session_date: "2026-09-01", hours: 4 }),
        e({ session_date: "2026-09-08", hours: 4 }),
        e({ session_date: "2026-09-15", hours: 2 }),
        e({ organization: "Other Clinic", session_date: "2026-10-01", hours: 3 }),
      ],
      [],
      "AMCAS",
      today,
    );
    expect(g).toHaveLength(2);
    const m = g.find((x) => x.name === "Mercy Hospital")!;
    expect(m).toMatchObject({ start: "2026-09-01", end: "2026-09-15", totalHours: 10, sessions: 3, ongoing: false });
    // Sep 1 to Sep 15 = 15 days: 10 / (15 / 7)
    expect(m.avgPerWeek).toBe(4.7);
    expect(g[0].name).toBe("Mercy Hospital"); // oldest first
  });

  it("a single day has no weekly average (never 'hours per week = total')", () => {
    const [g] = buildApplicationSummary([e({ hours: 5 })], [], "AMCAS", today);
    expect(g.avgPerWeek).toBeNull();
    expect(groupFields(g).find((f) => f.label === "Average hours per week")?.value).toBe("");
    // Total hours 5, then an empty weekly-average column.
    expect(summaryToCsv([g])).toContain("Sep 2026,Sep 2026,5,,");
  });

  it("an imported total averages over the period it names (Diego: 120 h over Jan 1 to Feb 28 is not 120 a week)", () => {
    const [g] = buildApplicationSummary(
      [e({ organization: "Mercy Hospital", session_date: "2026-02-28", hours: 120, notes: "Imported total for Jan 1, 2026 to Feb 28, 2026" })],
      [],
      "CASPA",
      today,
    );
    expect(g).toMatchObject({ start: "2026-01-01", end: "2026-02-28", totalHours: 120, hasImportedTotal: true });
    // Jan 1 to Feb 28 = 59 days: 120 / (59 / 7)
    expect(g.avgPerWeek).toBe(14.2);
  });

  it("a total with only one known day has no weekly average", () => {
    const [g] = buildApplicationSummary([e({ session_date: "2026-02-28", hours: 120, notes: "Imported total for Feb 28, 2026" })], [], "CASPA", today);
    expect(g.avgPerWeek).toBeNull();
    expect(g.hasImportedTotal).toBe(true);
  });

  it("a total next to dated sessions spans both", () => {
    const [g] = buildApplicationSummary(
      [
        e({ session_date: "2026-02-28", hours: 90, notes: "Imported total for Jan 1, 2026 to Feb 28, 2026" }),
        e({ session_date: "2026-03-10", hours: 10 }),
      ],
      [],
      "CASPA",
      today,
    );
    expect(g).toMatchObject({ start: "2026-01-01", end: "2026-03-10", totalHours: 100 });
    // Jan 1 to Mar 10 = 69 days: 100 / (69 / 7)
    expect(g.avgPerWeek).toBe(10.1);
  });

  it("'All places' is not a place in the place count", () => {
    const groups = buildApplicationSummary(
      [e({ organization: "Mercy Hospital" }), e({ organization: "All places", session_date: "2026-02-28", hours: 120, notes: "Imported total for Jan 1, 2026 to Feb 28, 2026" }), e({ organization: "Unspecified place", session_date: "2026-03-01" })],
      [],
      "CASPA",
      today,
    );
    expect(summaryTotals(groups)).toMatchObject({ places: 1, experiences: 3 });
  });

  it("matches the same place typed differently and by saved id", () => {
    const g = buildApplicationSummary(
      [
        e({ organization: "St. Luke's Hospital", organization_id: "opp-1" }),
        e({ organization: "St Lukes Hospital", organization_id: null, session_date: "2026-09-08" }),
      ],
      [],
      "AMCAS",
      today,
    );
    expect(g).toHaveLength(1);
    expect(g[0].sessions).toBe(2);
    expect(g[0].opportunityId).toBe("opp-1");
  });

  it("splits one place into one group per category (CASPA cannot repeat hours across categories)", () => {
    const g = buildApplicationSummary(
      [e({ care_level: "pce", hours: 3 }), e({ care_level: "hce", hours: 5, session_date: "2026-09-08" })],
      [],
      "CASPA",
      today,
    );
    expect(g.map((x) => [x.category.label, x.totalHours]).sort()).toEqual([
      ["Healthcare Experience", 5],
      ["Patient Care Experience", 3],
    ]);
  });

  it("different activity types at one place stay separate", () => {
    const g = buildApplicationSummary([e(), e({ activity_type: "shadowing", session_date: "2026-09-08" })], [], "AMCAS", today);
    expect(g).toHaveLength(2);
  });

  it("lists contacts and flags a missing one with the entries that need it", () => {
    const withContact = e({ supervisor_name: "Dr. Smith" });
    const noContact = e({ session_date: "2026-09-08" });
    const [g] = buildApplicationSummary([withContact, noContact], [], "AMCAS", today);
    expect(g.contact).toBe("Dr. Smith");
    expect(g.missing.map((m) => m.code)).not.toContain("contact");
    expect(g.entryIdsWithoutContact).toEqual([noContact.id]);
    const [bare] = buildApplicationSummary([e()], [], "AMCAS", today);
    expect(bare.missing).toEqual([{ code: "contact", label: "No contact recorded" }]);
    expect(bare.contact).toBe("");
  });

  it("collects the student's own notes by date and leaves blank ones out", () => {
    const [g] = buildApplicationSummary(
      [e({ session_date: "2026-09-08", notes: " second " }), e({ session_date: "2026-09-01", notes: "first" }), e({ session_date: "2026-09-15", notes: "  " })],
      [],
      "AMCAS",
      today,
    );
    expect(g.notes.map((n) => n.text)).toEqual(["first", "second"]);
  });

  describe("ongoing places", () => {
    const sched = (over: Partial<SummarySchedule> = {}): SummarySchedule => ({
      organization_name: "Mercy Hospital",
      opportunity_id: null,
      paused: false,
      starts_on: "2026-09-01",
      ends_on: null,
      ...over,
    });
    it("an active schedule makes the experience current and averages to today", () => {
      const [g] = buildApplicationSummary([e({ session_date: "2026-09-01", hours: 4 })], [sched()], "AMCAS", today);
      expect(g.ongoing).toBe(true);
      expect(g.end).toBe(today);
      expect(g.missing.map((m) => m.code)).toContain("end_date");
      expect(groupFields(g).find((f) => f.label === "End date")!.value).toBe("Present");
    });
    it("a paused, ended or other-place schedule does not", () => {
      for (const s of [sched({ paused: true }), sched({ ends_on: "2026-11-01" }), sched({ organization_name: "Elsewhere" })]) {
        const [g] = buildApplicationSummary([e()], [s], "AMCAS", today);
        expect(g.ongoing).toBe(false);
        expect(g.missing.map((m) => m.code)).not.toContain("end_date");
      }
    });
    it("a schedule with a future end date is current but needs no end-date prompt", () => {
      const [g] = buildApplicationSummary([e()], [sched({ ends_on: "2027-05-01" })], "AMCAS", today);
      expect(g.ongoing).toBe(true);
      expect(g.missing.map((m) => m.code)).not.toContain("end_date");
    });
    it("saved-place schedules match by id", () => {
      const [g] = buildApplicationSummary([e({ organization_id: "o1" })], [sched({ opportunity_id: "o1", organization_name: "x" })], "AMCAS", today);
      expect(g.ongoing).toBe(true);
    });
  });

  it("flags untagged clinical hours for CASPA only", () => {
    const [caspa] = buildApplicationSummary([e()], [], "CASPA", today);
    expect(caspa.missing.map((m) => m.code)).toContain("care_level");
    expect(caspa.entryIdsUntagged).toHaveLength(1);
    const [amcas] = buildApplicationSummary([e()], [], "AMCAS", today);
    expect(amcas.missing.map((m) => m.code)).not.toContain("care_level");
    const [shadow] = buildApplicationSummary([e({ activity_type: "shadowing" })], [], "CASPA", today);
    expect(shadow.missing.map((m) => m.code)).not.toContain("care_level");
  });

  it("returns nothing for no entries", () => {
    expect(buildApplicationSummary([], [], "AMCAS", today)).toEqual([]);
  });
});

describe("fields, totals and exports", () => {
  const [g] = buildApplicationSummary(
    [e({ organization: '=HYPERLINK("x")', session_date: "2026-09-01", hours: 4.5, supervisor_name: "Dr. Smith", notes: "<b>saw</b> a \"thing\", ok" })],
    [],
    "AMCAS",
    "2026-12-01",
  );

  it("formats fields in form order", () => {
    expect(groupFields(g).map((f) => f.label)).toEqual(["Experience name", "Type", "Start date", "End date", "Total hours", "Average hours per week", "Contact"]);
    expect(groupFields(g).find((f) => f.label === "Total hours")!.value).toBe("4.5");
    expect(groupFields(g).find((f) => f.label === "Start date")!.value).toBe("Sep 2026");
    expect(monthYear("2027-01-31")).toBe("Jan 2027");
  });

  it("totals", () => {
    expect(summaryTotals([g])).toEqual({ hours: 4.5, places: 1, experiences: 1 });
  });

  it("CSV neutralizes formulas and keeps the student's notes", () => {
    const csv = summaryToCsv([g]);
    expect(csv.split(/\r?\n/)[0]).toBe("Experience,Type,Start,End,Total hours,Average hours per week,Contact,Sessions,Your notes");
    expect(csv).toContain(`'=HYPERLINK`);
    expect(csv).toContain("saw");
  });

  it("HTML escapes everything the student typed", () => {
    const html = summaryToHtml([g], "AMCAS", "Generated Dec 1, 2026");
    expect(html).not.toContain("<b>saw</b>");
    expect(html).toContain("&lt;b&gt;saw&lt;/b&gt;");
    expect(html).toContain("&quot;thing&quot;");
    expect(html).toContain("Experience summary for AMCAS");
    expect(html.startsWith("<!doctype html>")).toBe(true);
  });

  it("HTML marks missing values instead of leaving blanks", () => {
    const [bare] = buildApplicationSummary([e()], [], "AMCAS", "2026-12-01");
    expect(summaryToHtml([bare], "AMCAS", "x")).toContain("Not recorded");
  });
});

describe("one number formatter and the weekly average (round 7, Owen)", () => {
  it("1038 hours reads 1,038, never 1038", () => {
    expect(hoursText(1038)).toBe("1,038");
    expect(hoursText(1048.5)).toBe("1,048.5");
    expect(hoursText(78.984)).toBe("78.98");
    expect(hoursText(0)).toBe("0");
  });
  it("average = total / (inclusive days / 7): Aug 1 to Oct 31 with 1,038 hours is about 79 a week, not 74.1", () => {
    expect(weeklyAverage(1038, "2026-08-01", "2026-10-31")).toBeCloseTo(78.98, 2);
    expect(weeklyAverage(14, "2026-10-01", "2026-10-07")).toBe(14); // exactly one week
  });
});
