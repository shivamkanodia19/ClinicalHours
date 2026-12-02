/** Pure helpers for the "something back" dashboard cards and the Hours page (no React, no network). */

import { addDaysISO, type TrackerRow } from "@/lib/tracker/rows";
import { normalizeOrgName } from "@/lib/hoursMatching";

// ── Near you ────────────────────────────────────────────────────────────────

export interface NearbyRowLike {
  slug: string;
  application?: { status?: string | null } | null;
}

const OPEN_STATUSES = ["accepting", "opening_soon", "rolling"];

/**
 * Up to `max` places that are accepting, rolling or opening soon. The directory's own ranking
 * (distance bands) is kept; duplicates are dropped.
 */
export function pickNearby<T extends NearbyRowLike>(rows: T[], max = 3): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const r of rows) {
    if (!OPEN_STATUSES.includes(r.application?.status ?? "")) continue;
    if (!r.slug || seen.has(r.slug)) continue;
    seen.add(r.slug);
    out.push(r);
    if (out.length >= max) break;
  }
  return out;
}

const DAY_MS = 86_400_000;

/** Whole days between two YYYY-MM-DD dates (b - a), timezone-safe. */
export function dayDiff(a: string, b: string): number {
  const [ya, ma, da] = a.slice(0, 10).split("-").map(Number);
  const [yb, mb, db] = b.slice(0, 10).split("-").map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / DAY_MS);
}

/** "Checked today", "Checked 3 days ago", "Checked 2 weeks ago". Null when the date is unknown. */
export function lastCheckedLabel(checkedOn: string | null | undefined, today: string, stale = false): string | null {
  if (!checkedOn || !/^\d{4}-\d{2}-\d{2}/.test(checkedOn)) return null;
  const d = Math.max(0, dayDiff(checkedOn, today));
  let when: string;
  if (d === 0) when = "today";
  else if (d === 1) when = "yesterday";
  else if (d < 14) when = `${d} days ago`;
  else if (d < 60) when = `${Math.round(d / 7)} weeks ago`;
  else when = `${Math.round(d / 30)} months ago`;
  return `Checked ${when}${stale ? ", may be out of date" : ""}`;
}

/** "Dallas, Texas" (CityAutocomplete output) -> city and state. State is whatever follows the last comma. */
export function splitCityState(value: string): { city: string; state: string } | null {
  const i = value.lastIndexOf(",");
  if (i < 1) return null;
  const city = value.slice(0, i).trim();
  const state = value.slice(i + 1).trim();
  return city && state ? { city, state } : null;
}

// ── Saved places ────────────────────────────────────────────────────────────

const INACTIVE = new Set(["Rejected", "Archived"]);

/** Up to `max` saved ClinicalHours places worth logging hours at: not closed out, accepted ones first. */
export function pickSavedPlaces(rows: TrackerRow[], max = 3): TrackerRow[] {
  const live = rows.filter((r) => r.kind === "clinicalhours" && !!r.opportunityId && !INACTIVE.has(r.status));
  const rank = (r: TrackerRow) => (r.status === "Accepted" ? 0 : 1);
  return live
    .map((r, i) => ({ r, i }))
    .sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i)
    .slice(0, max)
    .map((x) => x.r);
}

// ── Coming up ───────────────────────────────────────────────────────────────

export interface ComingUpItem {
  id: string;
  /** TrackerRow.key / id / kind, so a row can be opened or edited from the card. */
  rowKey: string;
  rowId: string;
  rowKind: TrackerRow["kind"];
  name: string;
  kind: "deadline" | "follow-up";
  /** YYYY-MM-DD */
  date: string;
  /** Negative when overdue. */
  days: number;
  overdue: boolean;
  /** Plain words: "Follow up tomorrow", "Due in 5 days", "Overdue by 2 days". */
  label: string;
  /** Own clinic (tracker_items) vs a saved ClinicalHours site. */
  own: boolean;
}

const DONE = new Set(["Accepted", "Rejected", "Archived"]);

function whenWords(days: number): string {
  return days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
}

/** "Overdue by 1 day" / "Overdue by 2 days". */
export function overdueLabel(daysLate: number): string {
  return `Overdue by ${daysLate} ${daysLate === 1 ? "day" : "days"}`;
}

/** The date a "+1 week" nudge sets: a week after whichever is later, the date or today. */
export function snoozeOneWeek(date: string, today: string): string {
  return addDaysISO(date < today ? today : date, 7);
}

/**
 * Overdue deadlines and follow-ups first (most overdue first), then deadlines (next 21 days) and follow-ups
 * (next 14 days), soonest first. Covers saved sites and the student's own clinics. Rows already
 * accepted/rejected/archived are skipped.
 */
export function mergeComingUp(rows: TrackerRow[], today: string, max = 4): ComingUpItem[] {
  const items: ComingUpItem[] = [];
  for (const r of rows) {
    if (DONE.has(r.status)) continue;
    const own = r.kind === "custom";
    const base = { rowKey: r.key, rowId: r.id, rowKind: r.kind, name: r.name, own };
    if (r.deadline) {
      const days = dayDiff(today, r.deadline);
      if (days < 0)
        items.push({ ...base, id: `${r.key}:d`, kind: "deadline", date: r.deadline, days, overdue: true, label: overdueLabel(-days) });
      else if (days <= 21)
        items.push({ ...base, id: `${r.key}:d`, kind: "deadline", date: r.deadline, days, overdue: false, label: `Due ${whenWords(days)}` });
    }
    if (r.followUp) {
      const days = dayDiff(today, r.followUp);
      if (days < 0)
        items.push({ ...base, id: `${r.key}:f`, kind: "follow-up", date: r.followUp, days, overdue: true, label: overdueLabel(-days) });
      else if (days <= 14)
        items.push({ ...base, id: `${r.key}:f`, kind: "follow-up", date: r.followUp, days, overdue: false, label: `Follow up ${whenWords(days)}` });
    }
  }
  // Negative days (overdue) sort first, most overdue first; then soonest.
  return items.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name)).slice(0, max);
}

// ── Hours page ──────────────────────────────────────────────────────────────

export interface HourLogLike {
  organization_id: string | null;
  organization: string;
  activity_type: string;
  session_date: string;
  hours: number;
}

export interface PlaceTotal {
  key: string;
  name: string;
  hours: number;
  sessions: number;
  firstDate: string;
  lastDate: string;
}

const roundH = (n: number) => Math.round(n * 100) / 100;

function placeKeyMap(logs: HourLogLike[]): Map<string, string> {
  const idKeyByName = new Map<string, string>();
  for (const l of logs) if (l.organization_id) idKeyByName.set(normalizeOrgName(l.organization), `id:${l.organization_id}`);
  return idKeyByName;
}

function placeKeyOf(l: HourLogLike, idKeyByName: Map<string, string>): string {
  const norm = normalizeOrgName(l.organization);
  return l.organization_id ? `id:${l.organization_id}` : idKeyByName.get(norm) ?? `name:${norm || l.organization.trim().toLowerCase()}`;
}

/**
 * Per-place totals, biggest first. Places are keyed by saved-site id, else by normalized name. A free-text entry whose
 * name matches a saved site that also has id-linked entries joins that site's line.
 */
export function groupHoursByPlace(logs: HourLogLike[]): PlaceTotal[] {
  const map = new Map<string, PlaceTotal>();
  const idKeyByName = placeKeyMap(logs);
  for (const l of logs) {
    const key = placeKeyOf(l, idKeyByName);
    const cur = map.get(key);
    if (!cur) {
      map.set(key, { key, name: l.organization, hours: l.hours, sessions: 1, firstDate: l.session_date, lastDate: l.session_date });
      continue;
    }
    cur.hours += l.hours;
    cur.sessions += 1;
    if (l.session_date < cur.firstDate) cur.firstDate = l.session_date;
    if (l.session_date > cur.lastDate) cur.lastDate = l.session_date;
  }
  return [...map.values()]
    .map((p) => ({ ...p, hours: roundH(p.hours) }))
    .sort((a, b) => b.hours - a.hours || b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name));
}

export interface PlaceMergePlan {
  /** Entries to rewrite (every entry of the source place). */
  ids: string[];
  /** Name the entries will carry afterwards. */
  name: string;
  /** Saved-place link the entries will carry, or null for a free-text place. */
  opportunityId: string | null;
}

/** Which entries move, and what they become, when place `sourceKey` is merged into place `targetKey`. */
export function planPlaceMerge<T extends HourLogLike & { id: string }>(logs: T[], sourceKey: string, targetKey: string): PlaceMergePlan | null {
  if (sourceKey === targetKey) return null;
  const idKeyByName = placeKeyMap(logs);
  const ids: string[] = [];
  let target: T | null = null;
  for (const l of logs) {
    const k = placeKeyOf(l, idKeyByName);
    if (k === sourceKey) ids.push(l.id);
    // Prefer an id-linked entry as the name/link donor so the merge keeps the tracker link.
    if (k === targetKey && (!target || (!target.organization_id && l.organization_id))) target = l;
  }
  if (!ids.length || !target) return null;
  return { ids, name: target.organization, opportunityId: target.organization_id ?? null };
}

/** The most recent session by date (ties keep the earlier list position, i.e. newest-first input). */
export function lastShift<T extends HourLogLike>(logs: T[]): T | null {
  let best: T | null = null;
  for (const l of logs) if (!best || l.session_date > best.session_date) best = l;
  return best;
}

// ── Greeting ────────────────────────────────────────────────────────────────

/** First word of the profile name when set, else of the sign-in metadata name (Google), else undefined. */
export function pickFirstName(profileName: string | null | undefined, meta?: Record<string, unknown> | null): string | undefined {
  const candidates = [profileName, meta?.full_name, meta?.name];
  for (const c of candidates) {
    if (typeof c !== "string") continue;
    const first = c.trim().split(/\s+/)[0];
    if (first) return first;
  }
  return undefined;
}
