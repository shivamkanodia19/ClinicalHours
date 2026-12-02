import type { Granularity } from "./api";
import {
  addDays,
  centralDayOf,
  diffDays,
  endOfCentralDay,
  fmtCalendarDay,
  isDayString,
  startOfCentralDay,
} from "./centralTime";

/**
 * Date ranges for the analytics hub. All RPC buckets are US Central (see
 * centralTime.ts), so ranges are built on Central day boundaries: "Last 30
 * days" = the 30 Central calendar days ending today (today is partial), and
 * the previous period is the same length immediately before it. Every range is
 * a half-open instant interval [since, until).
 */

export type RangePreset = "7d" | "30d" | "90d" | "custom";

export interface RangeState {
  preset: RangePreset;
  /** yyyy-MM-dd (Central day), inclusive. Only for custom. */
  from?: string;
  /** yyyy-MM-dd (Central day), inclusive. Only for custom. */
  to?: string;
}

export interface ResolvedRange {
  since: Date;
  until: Date;
  label: string;
  granularity: Granularity;
  days: number;
}

export const RANGE_PRESETS: { value: Exclude<RangePreset, "custom">; label: string; days: number }[] = [
  { value: "7d", label: "7D", days: 7 },
  { value: "30d", label: "30D", days: 30 },
  { value: "90d", label: "90D", days: 90 },
];

export const DEFAULT_RANGE: RangeState = { preset: "30d" };

/** The Central calendar day (yyyy-MM-dd) containing this instant. */
export function toIsoDay(d: Date): string {
  return centralDayOf(d);
}

/** A valid yyyy-MM-dd string, or null. Calendar-only (UTC midnight), good for ordering comparisons, not as an instant. */
export function parseIsoDay(s: string | undefined): Date | null {
  return isDayString(s) ? new Date(`${s}T00:00:00Z`) : null;
}

function granularityFor(days: number): Granularity {
  if (days <= 120) return "day";
  if (days <= 540) return "week";
  return "month";
}

const fmtDay = (day: string) => fmtCalendarDay(day, { month: "short", day: "numeric", year: "numeric" });

export function resolveRange(state: RangeState, now: Date = new Date()): ResolvedRange {
  if (state.preset === "custom") {
    const from = isDayString(state.from) ? state.from : null;
    const to = isDayString(state.to) ? state.to : null;
    if (from && to && to >= from) {
      const since = startOfCentralDay(from);
      const until = new Date(Math.min(endOfCentralDay(to).getTime(), now.getTime()));
      const days = diffDays(from, to) + 1;
      if (until > since) {
        return {
          since,
          until,
          days,
          granularity: granularityFor(days),
          label: `${fmtDay(from)} – ${fmtDay(to)}`,
        };
      }
    }
    // Invalid custom range: fall back to 30 days.
    return resolveRange(DEFAULT_RANGE, now);
  }

  const preset = RANGE_PRESETS.find((p) => p.value === state.preset) ?? RANGE_PRESETS[1];
  const since = startOfCentralDay(addDays(centralDayOf(now), -(preset.days - 1)));
  return {
    since,
    until: now,
    days: preset.days,
    granularity: granularityFor(preset.days),
    label: `Last ${preset.days} days`,
  };
}

/** The documented outage: no rows in any table between these Central days (inclusive). */
export const KNOWN_DATA_GAPS: { start: string; end: string; note: string }[] = [
  {
    start: "2026-10-30",
    end: "2026-11-23",
    note: "No rows in any table (outage or restore gap). Metrics covering this window are under-counted.",
  },
];

/** True when [since, until) overlaps any of the given inclusive day ranges. */
export function overlapsRanges(
  since: Date,
  until: Date,
  ranges: { start: string; end: string }[],
): { start: string; end: string }[] {
  return ranges.filter((r) => {
    if (!isDayString(r.start) || !isDayString(r.end)) return false;
    return startOfCentralDay(r.start).getTime() < until.getTime() && endOfCentralDay(r.end).getTime() > since.getTime();
  });
}
