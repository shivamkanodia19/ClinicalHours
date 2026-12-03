/**
 * Recurring shifts, pure part: which shifts are waiting for the student to confirm. No React, no network.
 *
 * Every date here is a local calendar date string, "YYYY-MM-DD". Dates are never turned into UTC instants: day
 * arithmetic runs on the calendar (addDaysISO), so a DST change or a clock past midnight cannot move a shift.
 * The caller passes `today` as the student's local date (toISODate(new Date())).
 */

import { addDaysISO, toISODate } from "@/lib/tracker/rows";
import { normalizeOrgName } from "@/lib/hoursMatching";
import type { CareLevel } from "@/lib/path";

export interface ShiftScheduleLike {
  id: string;
  opportunity_id: string | null;
  organization_name: string;
  activity_type: string;
  care_level: CareLevel | null;
  /** 0 = Sunday ... 6 = Saturday (same as Date.getDay()). */
  weekday: number;
  /** "HH:MM" or "HH:MM:SS" (a Postgres time), or null. */
  start_time: string | null;
  hours: number;
  starts_on: string;
  ends_on: string | null;
  paused: boolean;
}

export interface ShiftEntryLike {
  opportunity_id: string | null;
  /** Free-text place, or the saved place's name for an entry linked to an opportunity. */
  organization: string | null;
  entry_date: string;
  /** The schedule this entry was confirmed from. Null/absent for manual entries and rows from before the column existed. */
  source_schedule_id?: string | null;
  /** The shift date it was confirmed for (normally equals entry_date, but the student may edit entry_date later). */
  source_shift_date?: string | null;
}

export interface PendingShift {
  /** `${scheduleId}|${date}`: stable React key and skip key. */
  key: string;
  scheduleId: string;
  /** Local calendar date of the shift. */
  date: string;
  organization_name: string;
  opportunity_id: string | null;
  activity_type: string;
  care_level: CareLevel | null;
  hours: number;
  /** True when the schedule is paused: an earlier shift that is still waiting. */
  paused?: boolean;
  /** True when the schedule has been ended: this is an earlier shift (on or before its end date) that was never confirmed. */
  ended?: boolean;
}

/** Only the last 8 weeks are ever offered; older missed shifts are left alone. */
export const PENDING_WINDOW_DAYS = 56;

/** A paused schedule still offers shifts from the last two weeks, so pausing never hides a shift that already happened. */
export const PAUSED_WINDOW_DAYS = 14;

export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** The student's local calendar date for an instant. */
export function localDate(now: Date = new Date()): string {
  return toISODate(now);
}

/** Minutes since local midnight for an instant. */
export function localMinutes(now: Date = new Date()): number {
  return now.getHours() * 60 + now.getMinutes();
}

/** Day of week (0 = Sunday) of a calendar date, independent of the machine's time zone. */
export function weekdayOf(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The first date on or after `from` that falls on `weekday`. */
export function firstOnOrAfter(from: string, weekday: number): string {
  const delta = (weekday - weekdayOf(from) + 7) % 7;
  return addDaysISO(from, delta);
}

/** "HH:MM" or "HH:MM:SS" to minutes since midnight, or null when empty or malformed. */
export function timeToMinutes(t: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec((t ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h <= 23 && min <= 59 ? h * 60 + min : null;
}

function sameDayPlace(s: Pick<ShiftScheduleLike, "opportunity_id" | "organization_name">, e: ShiftEntryLike): boolean {
  // Two different saved places never match by name, as everywhere else hours are tied to places.
  if (s.opportunity_id && e.opportunity_id) return s.opportunity_id === e.opportunity_id;
  const a = normalizeOrgName(s.organization_name);
  return !!a && a === normalizeOrgName(e.organization);
}

/** True when an entry already exists for this shift's place on its date (so confirming it again would duplicate it). */
export function isShiftLogged(shift: Pick<PendingShift, "opportunity_id" | "organization_name" | "date"> & { scheduleId?: string }, entries: ShiftEntryLike[]): boolean {
  return entries.some((e) => {
    // An entry confirmed from a schedule only counts for that schedule; older rows fall back to (place, date).
    if (e.source_schedule_id) return e.source_schedule_id === shift.scheduleId && (e.source_shift_date ?? e.entry_date).slice(0, 10) === shift.date;
    return e.entry_date.slice(0, 10) === shift.date && sameDayPlace(shift, e);
  });
}

/**
 * True when a schedule has no shift left to come: its end date is today or earlier, or falls before the next
 * occurrence of its weekday. (Today's own shift can still be confirmed from "Shifts to confirm" afterwards.)
 */
export function isScheduleEnded(s: Pick<ShiftScheduleLike, "weekday" | "starts_on" | "ends_on">, today: string): boolean {
  if (!s.ends_on) return false;
  const ends = s.ends_on.slice(0, 10);
  if (ends <= today) return true;
  const startsOn = s.starts_on.slice(0, 10);
  return firstOnOrAfter(startsOn > today ? startsOn : today, s.weekday) > ends;
}

/**
 * The start date to save when a schedule is edited. Moving the day or changing the place would otherwise offer the
 * new day or place for past weeks that were never worked there, so the start moves up to today. Hours-only edits,
 * and edits where the student changed the Starts date themselves, keep the date they chose.
 */
export function startsOnAfterEdit(
  old: Pick<ShiftScheduleLike, "weekday" | "opportunity_id" | "organization_name" | "starts_on">,
  next: Pick<ShiftScheduleLike, "weekday" | "opportunity_id" | "organization_name" | "starts_on">,
  today: string,
): string {
  const oldStart = old.starts_on.slice(0, 10);
  if (next.starts_on.slice(0, 10) !== oldStart) return next.starts_on;
  const movedPlace = next.opportunity_id !== old.opportunity_id || normalizeOrgName(next.organization_name) !== normalizeOrgName(old.organization_name);
  if (next.weekday === old.weekday && !movedPlace) return next.starts_on;
  return oldStart > today ? oldStart : today;
}

/**
 * Shifts waiting for confirmation, oldest first.
 *
 * For each active schedule: every date that falls on its weekday, from the later of the schedule's start and the
 * 8-week window up to today (and up to its end date), minus dates that already have an entry for the same place and
 * dates the student skipped.
 *
 * `nowMinutes` (optional, minutes since local midnight): when given, today's shift is held back until it has
 * probably finished (start time plus hours). Without a start time, today's shift shows once it is today.
 */
export function pendingShifts(
  schedules: ShiftScheduleLike[],
  entries: ShiftEntryLike[],
  today: string,
  skips: Array<{ schedule_id: string; shift_date: string }> = [],
  nowMinutes?: number,
): PendingShift[] {
  const skipped = new Set(skips.map((s) => `${s.schedule_id}|${s.shift_date.slice(0, 10)}`));
  const windowStart = addDaysISO(today, -(PENDING_WINDOW_DAYS - 1));
  const out: PendingShift[] = [];

  for (const s of schedules) {
    if (!(s.weekday >= 0 && s.weekday <= 6) || !(s.hours > 0)) continue;
    const startsOn = s.starts_on.slice(0, 10);
    const floor = s.paused ? addDaysISO(today, -(PAUSED_WINDOW_DAYS - 1)) : windowStart;
    const from = firstOnOrAfter(startsOn > floor ? startsOn : floor, s.weekday);
    const last = s.ends_on && s.ends_on.slice(0, 10) < today ? s.ends_on.slice(0, 10) : today;
    const ended = isScheduleEnded(s, today);
    // Entries tied to a schedule hide only that schedule's shift (so two schedules at one place on one weekday stay
    // separate); entries without a source (manual, or from before source_schedule_id) match by place and date.
    const done = new Set<string>();
    for (const e of entries) {
      if (e.source_schedule_id) {
        if (e.source_schedule_id === s.id) done.add((e.source_shift_date ?? e.entry_date).slice(0, 10));
      } else if (sameDayPlace(s, e)) {
        done.add(e.entry_date.slice(0, 10));
      }
    }

    for (let d = from; d <= last; d = addDaysISO(d, 7)) {
      if (done.has(d) || skipped.has(`${s.id}|${d}`)) continue;
      if (d === today && nowMinutes != null) {
        const start = timeToMinutes(s.start_time);
        // A shift that crosses midnight ends tomorrow: it is only offered from tomorrow on.
        if (start != null && nowMinutes < start + Math.round(s.hours * 60)) continue;
      }
      out.push({
        key: `${s.id}|${d}`,
        scheduleId: s.id,
        date: d,
        organization_name: s.organization_name,
        opportunity_id: s.opportunity_id,
        activity_type: s.activity_type,
        care_level: s.care_level,
        hours: s.hours,
        ...(s.paused ? { paused: true } : {}),
        ...(ended ? { ended: true } : {}),
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.organization_name.localeCompare(b.organization_name));
}

/** "Tuesdays", "Fridays". */
export function weekdayPlural(weekday: number): string {
  return `${WEEKDAY_NAMES[weekday] ?? ""}s`;
}

/** "Tue Dec 1": the row label for a pending shift. */
export function shiftDateLabel(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${WEEKDAY_SHORT[weekdayOf(iso)]} ${MONTHS[m - 1]} ${d}`;
}

/** "4:00 PM" from "16:00" or "16:00:00". Empty when there is no start time. */
export function timeLabel(t: string | null | undefined): string {
  const mins = timeToMinutes(t);
  if (mins == null) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
