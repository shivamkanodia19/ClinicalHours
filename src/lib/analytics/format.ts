import { DATETIME_OPTS, DATE_OPTS, fmtCalendarDay, fmtCentral } from "./centralTime";

const intFmt = new Intl.NumberFormat("en-US");
const compactFmt = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const decFmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

export function fmtInt(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return intFmt.format(Math.round(n));
}

export function fmtNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Number.isInteger(n) ? intFmt.format(n) : decFmt.format(n);
}

export function fmtCompact(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Math.abs(n) < 10_000 ? intFmt.format(Math.round(n)) : compactFmt.format(n);
}

/** ratio 0..1 -> "12.3%" */
export function fmtPct(ratio: number | null | undefined, digits = 1): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  return `${(ratio * 100).toFixed(digits)}%`;
}

/** Percentage change current vs previous. null when previous is 0/absent. */
export function pctChange(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || !Number.isFinite(current) || !Number.isFinite(previous)) return null;
  if (previous === 0) return null;
  return (current - previous) / Math.abs(previous);
}

export function safeRatio(a: number, b: number): number | null {
  return b > 0 ? a / b : null;
}

/** Date and time in Central time, whatever the browser's zone. */
export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return fmtCentral(d, DATETIME_OPTS);
}

/** Time of day in Central time. */
export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return fmtCentral(d, { hour: "numeric", minute: "2-digit" });
}

/**
 * A date. A bare yyyy-MM-dd is a calendar day and is shown as that day; a full
 * timestamp is shown as its Central calendar day.
 */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  if (iso.length === 10) {
    return Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) ? "—" : fmtCalendarDay(iso, DATE_OPTS);
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return fmtCentral(d, DATE_OPTS);
}

export function fmtRelative(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "never";
  const d = new Date(iso);
  const diff = now.getTime() - d.getTime();
  if (Number.isNaN(diff)) return "—";
  const min = Math.round(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.round(months / 12)}y ago`;
}

export function humanize(key: string): string {
  return key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}
