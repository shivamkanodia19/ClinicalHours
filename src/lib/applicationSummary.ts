/**
 * Application-ready summary, pure part: the student's logged hours grouped by place the way application systems ask
 * for them (name, category, dates, total hours, average hours per week, contact), with the student's own notes
 * underneath. Nothing here is written by AI. No React, no network.
 *
 * Category names, checked against each service's official applicant help page (2026-12-02):
 *   CASPA        https://help.liaisonedu.com/CASPA_Applicant_Help_Center/Filling_Out_Your_CASPA_Application/CASPA_Supporting_Information/2_Experiences
 *                Non-Healthcare Employment, Extracurricular Activities, Healthcare Experience, Leadership Experience,
 *                Patient Care Experience, Research, Shadowing, Teaching Experience, Volunteer. Asks for start/end date,
 *                AVERAGE HOURS PER WEEK (no total), supervisor contact. Hours cannot repeat across categories.
 *   AADSAS       https://help.liaisonedu.com/ADEA_AADSAS_Applicant_Help_Center/Filling_Out_Your_ADEA_AADSAS_Application/Supporting_Information/02_Experiences
 *                Academic Enrichment, Dental Experience, Dental Shadowing (In-Person), Dental Shadowing (Virtual),
 *                Employment (paid work OUTSIDE dentistry), Extracurricular Activities, Research, Volunteer (unpaid work
 *                outside dentistry). Asks for dates, average weekly hours, contact.
 *   NursingCAS   https://help.liaisonedu.com/NursingCAS_Applicant_Help_Center/Filling_Out_Your_NursingCAS_Application/Supporting_Information/2_Experiences
 *                Employment, Patient/Healthcare Experience, Community Enrichment. Asks for dates, average weekly hours,
 *                supervisor.
 *   AMCAS        https://students-residents.aamc.org/applying-medical-school-amcas/publication-chapters/adding-work-experience-and-activities
 *                The AAMC page fetched did not list the experience-type dropdown, so the names below are our own
 *                long-standing labels (src/components/dashboard/hourTypes.ts), seen on university pre-health guides
 *                (Georgetown, UMass) but NOT confirmed against the current cycle's dropdown. AMCAS asks for dates, total
 *                completed hours and a contact (title, name, phone or email).
 * Where a service has no matching category the label is our own and `exact` is false; the screen says so.
 */

import { amcasCategory, hourTypeLabel } from "@/components/dashboard/hourTypes";
import { dayDiff, placeKeyMap, placeKeyOf } from "@/components/dashboard/dashboardValue";
import { isGenericPlace, normalizeOrgName } from "@/lib/hoursMatching";
import { parseImportedTotal } from "@/lib/import/hoursImport";
import { isScheduleEnded } from "@/lib/pendingShifts";
import { safeCell } from "@/lib/tracker/csv";
import type { CareLevel } from "@/lib/path";
import Papa from "papaparse";

export interface SummaryEntry {
  id: string;
  organization: string;
  organization_id: string | null;
  activity_type: string;
  care_level: CareLevel | null;
  session_date: string;
  hours: number;
  supervisor_name: string | null;
  notes: string | null;
}

export interface SummarySchedule {
  organization_name: string;
  opportunity_id: string | null;
  paused: boolean;
  starts_on: string;
  ends_on: string | null;
  /** 0 = Sunday. When given, a schedule whose end date has no weekday left counts as ended. */
  weekday?: number;
}

export interface ExperienceCategory {
  label: string;
  /** True when the label is the application system's own category name. */
  exact: boolean;
}

export type SystemName = "AMCAS" | "CASPA" | "AADSAS" | "NursingCAS" | string;

/** The application system's category for one kind of hours. `systemName` is applicationSystem(path).name. */
export function experienceCategory(systemName: SystemName, activityType: string | null | undefined, careLevel: CareLevel | null = null): ExperienceCategory {
  const t = activityType || "clinical_volunteering";
  switch (systemName) {
    case "CASPA": {
      const patientCare = careLevel === "pce";
      switch (t) {
        case "clinical_volunteering":
        case "clinical_employment":
          return { label: patientCare ? "Patient Care Experience" : "Healthcare Experience", exact: true };
        case "shadowing":
          return { label: "Shadowing", exact: true };
        case "volunteering":
        case "community_service":
          return { label: "Volunteer", exact: true };
        case "research":
          return { label: "Research", exact: true };
        case "teaching_tutoring":
          return { label: "Teaching Experience", exact: true };
        case "leadership":
          return { label: "Leadership Experience", exact: true };
        default:
          return { label: "Extracurricular Activities", exact: true };
      }
    }
    case "AADSAS":
      switch (t) {
        // Clinical volunteering is unpaid work; it is "Dental Experience" only at a dental office, which we cannot tell.
        case "clinical_volunteering":
        case "volunteering":
        case "community_service":
          return { label: "Volunteer", exact: true };
        case "clinical_employment":
          return { label: "Employment", exact: true };
        case "shadowing":
          return { label: "Dental Shadowing (In-Person)", exact: true };
        case "research":
          return { label: "Research", exact: true };
        default:
          return { label: "Extracurricular Activities", exact: true };
      }
    case "NursingCAS":
      switch (t) {
        case "clinical_volunteering":
        case "clinical_employment":
        case "shadowing":
          return { label: "Patient/Healthcare Experience", exact: true };
        case "volunteering":
        case "community_service":
          return { label: "Community Enrichment", exact: true };
        default:
          // Research, teaching, leadership: no clear NursingCAS category, so keep ours.
          return { label: hourTypeLabel(t), exact: false };
      }
    case "AMCAS":
      return { label: amcasCategory(t), exact: true };
    default:
      return { label: hourTypeLabel(t), exact: false };
  }
}

export type MissingCode = "contact" | "end_date" | "care_level";

export interface MissingItem {
  code: MissingCode;
  /** The label shown to the student. */
  label: string;
}

export interface SummaryGroup {
  key: string;
  name: string;
  opportunityId: string | null;
  category: ExperienceCategory;
  /** First and last session dates. */
  start: string;
  end: string;
  /** A recurring shift is still running at this place: the experience is current. */
  ongoing: boolean;
  totalHours: number;
  /**
   * Average hours per week over the period the group covers, or null when that is not known: a single day (one
   * entry, or every entry on one date) has no weekly rate. An imported total counts over the period it names.
   */
  avgPerWeek: number | null;
  /** The group includes an imported total for a period, so its dates and weekly average come from that period. */
  hasImportedTotal: boolean;
  sessions: number;
  contact: string;
  entryIds: string[];
  /** Entries with no supervisor, for the one-tap "add a contact" fix. */
  entryIdsWithoutContact: string[];
  /** Pre-PA, clinical groups: entries with no PCE/HCE tag. */
  entryIdsUntagged: string[];
  notes: Array<{ date: string; hours: number; text: string }>;
  missing: MissingItem[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

function isOngoing(g: { opportunityId: string | null; names: Set<string> }, schedules: SummarySchedule[], today: string): boolean {
  return schedules.some((s) => {
    if (s.paused || s.starts_on.slice(0, 10) > today) return false;
    if (s.ends_on && s.ends_on.slice(0, 10) < today) return false;
    if (s.weekday != null && isScheduleEnded({ weekday: s.weekday, starts_on: s.starts_on, ends_on: s.ends_on }, today)) return false;
    if (s.opportunity_id && g.opportunityId) return s.opportunity_id === g.opportunityId;
    return g.names.has(normalizeOrgName(s.organization_name));
  });
}

/** Groups entries by place and category, oldest experience first. */
export function buildApplicationSummary(
  entries: SummaryEntry[],
  schedules: SummarySchedule[],
  systemName: SystemName,
  today: string,
): SummaryGroup[] {
  const idKeyByName = placeKeyMap(entries.map((e) => ({ ...e, organization_id: e.organization_id })));
  const careAsked = systemName === "CASPA";
  const map = new Map<string, { entries: SummaryEntry[]; category: ExperienceCategory; placeKey: string }>();

  for (const e of entries) {
    const placeKey = placeKeyOf(e, idKeyByName);
    const category = experienceCategory(systemName, e.activity_type, e.care_level);
    const key = `${placeKey}||${category.label}`;
    const cur = map.get(key);
    if (cur) cur.entries.push(e);
    else map.set(key, { entries: [e], category, placeKey });
  }

  const groups: SummaryGroup[] = [];
  for (const [key, g] of map) {
    const list = [...g.entries].sort((a, b) => a.session_date.localeCompare(b.session_date));
    const opportunityId = list.find((e) => e.organization_id)?.organization_id ?? null;
    const names = new Set(list.map((e) => normalizeOrgName(e.organization)));
    const ongoing = isOngoing({ opportunityId, names }, schedules, today);
    // Dates: each entry is one day, except an imported total, which covers the period its note names.
    const spans = list.map((e) => {
      const day = e.session_date.slice(0, 10);
      const t = parseImportedTotal(e.notes);
      if (!t) return { start: day, end: day, total: false, ranged: false };
      const tStart = t.start ?? day;
      return { start: tStart < day ? tStart : day, end: day, total: true, ranged: t.start != null };
    });
    const hasImportedTotal = spans.some((x) => x.total);
    const start = spans.reduce((m, x) => (x.start < m ? x.start : m), spans[0].start);
    const lastDate = spans.reduce((m, x) => (x.end > m ? x.end : m), spans[0].end);
    const end = ongoing && lastDate < today ? today : lastDate;
    const total = round2(list.reduce((s, e) => s + (Number(e.hours) || 0), 0));
    // A weekly rate needs a real period. One day, or only single-day totals, has none: never total / 1 week.
    const periodKnown = start !== end || spans.some((x) => x.ranged);
    const avgPerWeek = periodKnown ? round1(weeklyAverage(total, start, end)) : null;
    const contacts = [...new Set(list.map((e) => (e.supervisor_name ?? "").trim()).filter(Boolean))];
    const withoutContact = list.filter((e) => !(e.supervisor_name ?? "").trim()).map((e) => e.id);
    const clinical = list.some((e) => e.activity_type === "clinical_volunteering" || e.activity_type === "clinical_employment");
    const untagged = careAsked && clinical ? list.filter((e) => !e.care_level).map((e) => e.id) : [];

    const missing: MissingItem[] = [];
    if (contacts.length === 0) missing.push({ code: "contact", label: "No contact recorded" });
    if (ongoing && !schedules.some((s) => !s.paused && s.ends_on && s.ends_on.slice(0, 10) >= today && matchesPlace(s, opportunityId, names))) {
      missing.push({ code: "end_date", label: "Add an end date" });
    }
    if (untagged.length > 0) missing.push({ code: "care_level", label: "Not tagged patient care (PCE) or healthcare (HCE)" });

    groups.push({
      key,
      name: list[list.length - 1].organization,
      opportunityId,
      category: g.category,
      start,
      end,
      ongoing,
      totalHours: total,
      avgPerWeek,
      hasImportedTotal,
      sessions: list.length,
      contact: contacts.join(", "),
      entryIds: list.map((e) => e.id),
      entryIdsWithoutContact: withoutContact,
      entryIdsUntagged: untagged,
      notes: list.filter((e) => (e.notes ?? "").trim()).map((e) => ({ date: e.session_date.slice(0, 10), hours: Number(e.hours) || 0, text: (e.notes ?? "").trim() })),
      missing,
    });
  }
  return groups.sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name) || a.category.label.localeCompare(b.category.label));
}

function matchesPlace(s: SummarySchedule, opportunityId: string | null, names: Set<string>): boolean {
  if (s.opportunity_id && opportunityId) return s.opportunity_id === opportunityId;
  return names.has(normalizeOrgName(s.organization_name));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Dec 2026": the month and year application forms ask for. */
export function monthYear(iso: string): string {
  const [y, m] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[m - 1] ?? ""} ${y}`;
}

export function hoursText(n: number): string {
  // The one formatter for summary numbers: thousands separators, at most two decimals ("1,038", "78.98").
  return round2(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/**
 * Average hours per week over a period: total hours / (inclusive days / 7). Aug 1 to Oct 31 is 92 days, so 1,038 hours is 78.98 a week
 * (rounding the period up to whole weeks made it 74.1, which understates what the student actually did).
 */
export function weeklyAverage(total: number, startIso: string, endIso: string): number {
  const days = dayDiff(startIso, endIso) + 1;
  return round2(total / (days / 7));
}

export interface SummaryField {
  label: string;
  value: string;
  /** Shown instead of "Not recorded" when the value is empty and there is a reason. */
  emptyHint?: string;
}

/** Why there is no weekly average, in words for the screen. */
export const NO_WEEKLY_AVERAGE = "Needs more than one day. Add the dates you worked, or import a total with its dates.";

/** The fields to copy, in the order forms ask for them. Empty values are kept so the screen can show "Add ...". */
export function groupFields(g: SummaryGroup): SummaryField[] {
  return [
    { label: "Experience name", value: g.name },
    { label: "Type", value: g.category.label },
    { label: "Start date", value: monthYear(g.start) },
    { label: "End date", value: g.ongoing ? "Present" : monthYear(g.end) },
    { label: "Total hours", value: hoursText(g.totalHours) },
    { label: "Average hours per week", value: g.avgPerWeek == null ? "" : hoursText(g.avgPerWeek), emptyHint: NO_WEEKLY_AVERAGE },
    { label: "Contact", value: g.contact },
  ];
}

export function summaryTotals(groups: SummaryGroup[]): { hours: number; places: number; experiences: number } {
  return {
    hours: round2(groups.reduce((s, g) => s + g.totalHours, 0)),
    // "All places" and "Unspecified place" hold hours but are not a place.
    places: new Set(groups.filter((g) => !isGenericPlace(g.name)).map((g) => g.name.toLowerCase())).size,
    experiences: groups.length,
  };
}

/** CSV with formula-injection protection on every text cell. */
export function summaryToCsv(groups: SummaryGroup[]): string {
  const data = groups.map((g) => [
    safeCell(g.name),
    safeCell(g.category.label),
    monthYear(g.start),
    g.ongoing ? "Present" : monthYear(g.end),
    hoursText(g.totalHours),
    g.avgPerWeek == null ? "" : hoursText(g.avgPerWeek),
    safeCell(g.contact),
    g.sessions,
    safeCell(g.notes.map((n) => `${n.date}: ${n.text}`).join(" | ")),
  ]);
  return Papa.unparse({
    fields: ["Experience", "Type", "Start", "End", "Total hours", "Average hours per week", "Contact", "Sessions", "Your notes"],
    data,
  });
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** A clean, self-contained page the student can print or save as PDF. All text is escaped. */
export function summaryToHtml(groups: SummaryGroup[], systemLabel: string, generated: string): string {
  const t = summaryTotals(groups);
  const body = groups
    .map((g) => {
      const rows = groupFields(g)
        .map((f) => `<tr><th scope="row">${esc(f.label)}</th><td>${f.value ? esc(f.value) : `<em>${f.emptyHint ? "Not available" : "Not recorded"}</em>`}</td></tr>`)
        .join("");
      const notes = g.notes.length
        ? `<h3>Your notes</h3><ul>${g.notes.map((n) => `<li><strong>${esc(monthYear(n.date))}</strong> (${esc(hoursText(n.hours))} h): ${esc(n.text)}</li>`).join("")}</ul>`
        : "";
      return `<section><h2>${esc(g.name)}</h2><table>${rows}</table>${notes}</section>`;
    })
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Experience summary</title>
<style>body{font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;color:#1a1a1a;max-width:720px;margin:2rem auto;padding:0 1rem}h1{font-size:1.4rem;margin:0}p.meta{color:#555;margin:.25rem 0 1.5rem}section{break-inside:avoid;border-top:1px solid #ccc;padding:1rem 0}h2{font-size:1.1rem;margin:0 0 .5rem}h3{font-size:.95rem;margin:1rem 0 .25rem}table{border-collapse:collapse;width:100%}th{text-align:left;font-weight:600;width:11rem;padding:.2rem .5rem .2rem 0;vertical-align:top;color:#444}td{padding:.2rem 0}ul{margin:.25rem 0;padding-left:1.2rem}footer{border-top:1px solid #ccc;margin-top:1rem;padding-top:.75rem;color:#555;font-size:.85rem}@media print{body{margin:0}}</style></head><body>
<h1>Experience summary for ${esc(systemLabel)}</h1><p class="meta">${esc(generated)} · ${esc(hoursText(t.hours))} hours · ${t.experiences} ${t.experiences === 1 ? "experience" : "experiences"}</p>
${body}<footer>Hours, dates and notes come from the student's own log. Check the current ${esc(systemLabel)} instructions for exact categories and limits.</footer></body></html>`;
}
