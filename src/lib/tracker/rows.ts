/** Pure row model for the application tracker (saved ClinicalHours sites + the student's own clinics). */

import { displayName } from "@/components/opportunities/opportunityUtils";

export const TRACKER_STATUSES = [
  "Saved",
  "Researching",
  "Applied",
  "Waiting",
  "Interview",
  "Accepted",
  "Rejected",
  "Archived",
] as const;
export type TrackerStatus = (typeof TRACKER_STATUSES)[number];

export type RowKind = "clinicalhours" | "custom";

export interface TrackerRow {
  /** Stable React key: `${kind}:${id}`. */
  key: string;
  /** saved_opportunities.id or tracker_items.id. */
  id: string;
  kind: RowKind;
  opportunityId: string | null;
  slug: string | null;
  name: string;
  type: string | null;
  location: string | null;
  website: string | null;
  role: string;
  status: TrackerStatus;
  appliedOn: string | null;
  deadline: string | null;
  followUp: string | null;
  contactName: string;
  contactEmail: string;
  /** Hours shown for the row: logged hours, plus (own clinics) the typed prior hours. */
  hours: number | null;
  /** Own clinics only: the hours the student typed on the row, counted on top of logged hours. */
  priorHours?: number | null;
  /** Hours the student logged on /hours for this place (matched by id or by name). */
  loggedHours?: number;
  notes: string;
  createdAt: string;
}

export interface SavedInput {
  id: string;
  opportunity_id: string;
  status: string | null;
  notes: string | null;
  deadline: string | null;
  reminder_date: string | null;
  applied_on: string | null;
  contact_name: string | null;
  contact_email: string | null;
  role_title: string | null;
  created_at: string;
  opportunities:
    | { id: string; name: string; slug?: string | null; type: string | null; location: string | null; website: string | null }
    | Array<{ id: string; name: string; slug?: string | null; type: string | null; location: string | null; website: string | null }>
    | null;
}

export interface CustomInput {
  id: string;
  organization_name: string;
  role_title: string | null;
  location: string | null;
  website: string | null;
  status: string;
  applied_on: string | null;
  deadline: string | null;
  follow_up_on: string | null;
  contact_name: string | null;
  contact_email: string | null;
  hours: number | null;
  notes: string | null;
  created_at: string;
}

/** True when the value is blank or exactly one of the tracker statuses (case-insensitive). */
export function isKnownStatus(value: string | null | undefined): boolean {
  const v = (value ?? "").trim().toLowerCase();
  return v === "" || TRACKER_STATUSES.some((s) => s.toLowerCase() === v);
}

export function normalizeStatus(value: string | null | undefined): TrackerStatus {
  const v = (value ?? "").trim().toLowerCase();
  const hit = TRACKER_STATUSES.find((s) => s.toLowerCase() === v);
  return hit ?? "Saved";
}

/**
 * YYYY-MM-DD from a date or timestamp string. saved_opportunities.reminder_date is a timestamptz, so it
 * reads back as "2026-12-08T00:00:00+00:00", which a date input rejects (the cell showed blank).
 */
export function dateOnly(v: string | null | undefined): string | null {
  if (!v) return null;
  const m = /^\d{4}-\d{2}-\d{2}/.exec(v);
  return m ? m[0] : null;
}

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

export function mergeRows(
  saved: SavedInput[],
  custom: CustomInput[],
  hoursByOpportunity: Record<string, number> = {},
): TrackerRow[] {
  const out: TrackerRow[] = [];
  for (const s of saved) {
    const opp = one(s.opportunities);
    out.push({
      key: `clinicalhours:${s.id}`,
      id: s.id,
      kind: "clinicalhours",
      opportunityId: s.opportunity_id,
      slug: opp?.slug ?? null,
      name: opp?.name ? displayName(opp.name) : "Unknown site",
      type: opp?.type ?? null,
      location: opp?.location ?? null,
      website: opp?.website ?? null,
      role: s.role_title ?? "",
      status: normalizeStatus(s.status),
      appliedOn: dateOnly(s.applied_on),
      deadline: dateOnly(s.deadline),
      followUp: dateOnly(s.reminder_date),
      contactName: s.contact_name ?? "",
      contactEmail: s.contact_email ?? "",
      hours: hoursByOpportunity[s.opportunity_id] ?? 0,
      loggedHours: hoursByOpportunity[s.opportunity_id] ?? 0,
      notes: s.notes ?? "",
      createdAt: s.created_at,
    });
  }
  for (const c of custom) {
    const logged = hoursByOpportunity[c.id] ?? 0;
    out.push({
      key: `custom:${c.id}`,
      id: c.id,
      kind: "custom",
      opportunityId: null,
      slug: null,
      name: c.organization_name,
      type: null,
      location: c.location,
      website: c.website,
      role: c.role_title ?? "",
      status: normalizeStatus(c.status),
      appliedOn: dateOnly(c.applied_on),
      deadline: dateOnly(c.deadline),
      followUp: dateOnly(c.follow_up_on),
      contactName: c.contact_name ?? "",
      contactEmail: c.contact_email ?? "",
      hours: logged > 0 ? Math.round((logged + (c.hours ?? 0)) * 100) / 100 : c.hours,
      priorHours: c.hours,
      loggedHours: logged,
      notes: c.notes ?? "",
      createdAt: c.created_at,
    });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export type SortColumn =
  | "site"
  | "role"
  | "status"
  | "applied"
  | "deadline"
  | "followUp"
  | "contact"
  | "hours"
  | "notes";
export type SortDir = "asc" | "desc";

function sortValue(r: TrackerRow, col: SortColumn): string | number | null {
  switch (col) {
    case "site":
      return r.name.toLowerCase();
    case "role":
      return r.role.toLowerCase() || null;
    case "status":
      return TRACKER_STATUSES.indexOf(r.status);
    case "applied":
      return r.appliedOn;
    case "deadline":
      return r.deadline;
    case "followUp":
      return r.followUp;
    case "contact":
      return r.contactName.toLowerCase() || null;
    case "hours":
      return r.hours;
    case "notes":
      return r.notes.toLowerCase() || null;
  }
}

/** Stable sort; empty values always sink to the bottom regardless of direction. */
export function sortRows(rows: TrackerRow[], col: SortColumn, dir: SortDir): TrackerRow[] {
  const sign = dir === "asc" ? 1 : -1;
  return rows
    .map((r, i) => ({ r, i, v: sortValue(r, col) }))
    .sort((a, b) => {
      const aEmpty = a.v === null || a.v === "";
      const bEmpty = b.v === null || b.v === "";
      if (aEmpty && bEmpty) return a.i - b.i;
      if (aEmpty) return 1;
      if (bEmpty) return -1;
      const cmp = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : String(a.v).localeCompare(String(b.v));
      return cmp !== 0 ? cmp * sign : a.i - b.i;
    })
    .map((x) => x.r);
}

export function filterRows(rows: TrackerRow[], opts: { status?: TrackerStatus | "all"; query?: string }): TrackerRow[] {
  const status = opts.status ?? "all";
  const q = (opts.query ?? "").trim().toLowerCase();
  return rows.filter((r) => {
    if (status !== "all" && r.status !== status) return false;
    if (!q) return true;
    return [r.name, r.role, r.contactName, r.contactEmail, r.notes, r.location ?? ""].some((f) => f.toLowerCase().includes(q));
  });
}

/** Local-time YYYY-MM-DD for a Date. */
export function toISODate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** YYYY-MM-DD plus `n` days, timezone-safe. */
export function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

const DONE: TrackerStatus[] = ["Accepted", "Rejected", "Archived"];

/** A follow-up date in the past on a row that is still open. `today` is YYYY-MM-DD. */
export function isOverdue(row: Pick<TrackerRow, "followUp" | "status">, today: string = toISODate(new Date())): boolean {
  return !!row.followUp && row.followUp < today && !DONE.includes(row.status);
}

export function countByStatus(rows: Pick<TrackerRow, "status">[]): Record<TrackerStatus, number> {
  const out = Object.fromEntries(TRACKER_STATUSES.map((s) => [s, 0])) as Record<TrackerStatus, number>;
  for (const r of rows) out[r.status] += 1;
  return out;
}

/** Every status with at least one row, in tracker order. Uses the tracker's own words so cards and header agree. */
export function statusBreakdown(rows: Pick<TrackerRow, "status">[]): { status: TrackerStatus; count: number }[] {
  const counts = countByStatus(rows);
  return TRACKER_STATUSES.filter((s) => counts[s] > 0).map((status) => ({ status, count: counts[status] }));
}

/** "2 Saved · 1 Applied · 1 Accepted". Empty string for no rows. */
export function statusBreakdownText(rows: Pick<TrackerRow, "status">[]): string {
  return statusBreakdown(rows)
    .map((x) => `${x.count} ${x.status}`)
    .join(" · ");
}

export interface UpcomingDate {
  row: TrackerRow;
  kind: "deadline" | "follow-up";
  date: string;
}

/** Soonest dated items (deadlines and follow-ups) on open rows, including overdue ones. */
export function upcomingDates(rows: TrackerRow[], limit = 3): UpcomingDate[] {
  const items: UpcomingDate[] = [];
  for (const row of rows) {
    if (DONE.includes(row.status)) continue;
    if (row.deadline) items.push({ row, kind: "deadline", date: row.deadline });
    if (row.followUp) items.push({ row, kind: "follow-up", date: row.followUp });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit);
}

export function nextDeadline(rows: TrackerRow[], today: string = toISODate(new Date())): { row: TrackerRow; date: string } | null {
  let best: { row: TrackerRow; date: string } | null = null;
  for (const row of rows) {
    if (!row.deadline || row.deadline < today || DONE.includes(row.status)) continue;
    if (!best || row.deadline < best.date) best = { row, date: row.deadline };
  }
  return best;
}

/** "Mar 3" for a YYYY-MM-DD string (no timezone shift). */
export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
