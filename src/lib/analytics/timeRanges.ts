import type { Granularity } from "./api";

/**
 * Date ranges for the analytics hub. All RPC buckets are UTC, so ranges are
 * built on UTC day boundaries: "Last 30 days" = the 30 UTC calendar days
 * ending today (today is partial), and the previous period is the same length
 * immediately before it.
 */

export type RangePreset = "7d" | "30d" | "90d" | "custom";

export interface RangeState {
  preset: RangePreset;
  /** yyyy-MM-dd (UTC), inclusive. Only for custom. */
  from?: string;
  /** yyyy-MM-dd (UTC), inclusive. Only for custom. */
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

const DAY = 86_400_000;

export function utcMidnight(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function toIsoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function parseIsoDay(s: string | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function granularityFor(days: number): Granularity {
  if (days <= 120) return "day";
  if (days <= 540) return "week";
  return "month";
}

const fmtDay = (d: Date) =>
  d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function resolveRange(state: RangeState, now: Date = new Date()): ResolvedRange {
  if (state.preset === "custom") {
    const from = parseIsoDay(state.from);
    const to = parseIsoDay(state.to);
    if (from && to && to >= from) {
      const since = from;
      const until = new Date(Math.min(to.getTime() + DAY, now.getTime()));
      const days = Math.max(1, Math.round((to.getTime() + DAY - from.getTime()) / DAY));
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
  const since = new Date(utcMidnight(now).getTime() - (preset.days - 1) * DAY);
  return {
    since,
    until: now,
    days: preset.days,
    granularity: granularityFor(preset.days),
    label: `Last ${preset.days} days`,
  };
}

/** The documented outage: no rows in any table between these UTC days. */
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
    const s = parseIsoDay(r.start);
    const e = parseIsoDay(r.end);
    if (!s || !e) return false;
    return s.getTime() < until.getTime() && e.getTime() + DAY > since.getTime();
  });
}
