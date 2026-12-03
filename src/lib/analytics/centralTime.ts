/**
 * Single source of truth for the admin analytics time zone.
 *
 * Every admin/analytics number, bucket, range boundary and label uses US
 * Central time (IANA America/Chicago, DST-aware), regardless of the viewer's
 * browser zone. The SQL side mirrors this with public.analytics_tz() and
 * public.analytics_day(timestamptz).
 *
 * Days are passed around as "yyyy-MM-dd" strings (Central calendar days).
 * Instants are real Dates. Ranges are half-open [start, end).
 */

export const ANALYTICS_TZ = "America/Chicago";
/** Short label for UI copy. */
export const ANALYTICS_TZ_SHORT = "CT";
export const ANALYTICS_TZ_LABEL = "Central time";

const LOCALE = "en-US";
const DAY_MS = 86_400_000;

const partsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: ANALYTICS_TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

interface Wall {
  y: number;
  m: number;
  d: number;
  h: number;
  mi: number;
  s: number;
}

function wallParts(t: number): Wall {
  const out: Record<string, number> = {};
  for (const p of partsFmt.formatToParts(new Date(t))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return { y: out.year, m: out.month, d: out.day, h: out.hour % 24, mi: out.minute, s: out.second };
}

/** Offset of Central time from UTC at instant `t`, in ms (negative; -6h CST, -5h CDT). */
function offsetAt(t: number): number {
  const w = wallParts(t);
  const wallAsUtc = Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s);
  return wallAsUtc - Math.floor(t / 1000) * 1000;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export const isDayString = (s: string | null | undefined): s is string =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** The Central calendar day (yyyy-MM-dd) containing this instant. */
export function centralDayOf(d: Date | number | string): string {
  const t = d instanceof Date ? d.getTime() : typeof d === "number" ? d : new Date(d).getTime();
  const w = wallParts(t);
  return `${pad(w.y, 4)}-${pad(w.m)}-${pad(w.d)}`;
}

/** Add whole calendar days to a yyyy-MM-dd string (pure calendar arithmetic, no zone involved). */
export function addDays(day: string, n: number): string {
  const t = Date.parse(`${day}T00:00:00Z`) + n * DAY_MS;
  return new Date(t).toISOString().slice(0, 10);
}

/** Whole calendar days from `a` to `b` (b - a). */
export function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

/**
 * The exact UTC instant of Central midnight at the start of `day`. Correct on
 * the 23h (March) and 25h (November) days because the offset is resolved at
 * the instant itself, not assumed.
 */
export function startOfCentralDay(day: string): Date {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  const wallAsUtc = Date.UTC(y, m - 1, d);
  // Two passes converge across the DST switch (transitions are at 02:00 local, never at midnight).
  let t = wallAsUtc - offsetAt(wallAsUtc);
  t = wallAsUtc - offsetAt(t);
  return new Date(t);
}

/** Exclusive end of a Central day (start of the next Central day). */
export function endOfCentralDay(day: string): Date {
  return startOfCentralDay(addDays(day, 1));
}

/** Monday (yyyy-MM-dd) of the Monday-start week containing the calendar day. */
export function centralWeekStart(day: string): string {
  const dow = (new Date(`${day.slice(0, 10)}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  return addDays(day.slice(0, 10), -dow);
}

/** Midnight (Central) of a calendar day as an ISO instant string. */
export const centralMidnightIso = (day: string): string => startOfCentralDay(day).toISOString();

// ---------------------------------------------------------------------------
// Formatting: always Central, never the browser zone.
// ---------------------------------------------------------------------------

const toDate = (v: Date | number | string): Date => (v instanceof Date ? v : new Date(v));

/** Format an instant in Central time. */
export function fmtCentral(v: Date | number | string, opts: Intl.DateTimeFormatOptions): string {
  return toDate(v).toLocaleString(LOCALE, { ...opts, timeZone: ANALYTICS_TZ });
}

/**
 * Format a calendar day (yyyy-MM-dd, a date with no time) without any zone
 * shift: the day is rendered as that calendar date.
 */
export function fmtCalendarDay(day: string, opts: Intl.DateTimeFormatOptions): string {
  return new Date(`${day.slice(0, 10)}T00:00:00Z`).toLocaleDateString(LOCALE, { ...opts, timeZone: "UTC" });
}

/**
 * Machine-readable Central timestamp for CSV exports: "yyyy-MM-dd HH:mm" (24h).
 * Date-only or unreadable input is returned unchanged.
 */
export function centralStamp(iso: string | null | undefined): string {
  if (!iso) return "";
  if (iso.length === 10) return iso;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  const w = wallParts(t);
  return `${pad(w.y, 4)}-${pad(w.m)}-${pad(w.d)} ${pad(w.h)}:${pad(w.mi)}`;
}

export const DATE_OPTS: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" };
export const DATETIME_OPTS: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
};
