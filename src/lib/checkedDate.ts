/**
 * The one place a "checked on" date is worked out.
 * The directory gives `checked_on` as a UTC calendar date. A check finished at 6:47 PM in Chicago is already "tomorrow" in UTC, so the
 * page said "Checked Dec 3" next to a Dec 2 evening clock. The RPCs now also give `checked_at` (the instant); the date shown is that
 * instant's calendar day in the viewer's own time zone. Older responses without `checked_at` fall back to the UTC date.
 */

/** YYYY-MM-DD of an instant in the viewer's local time zone. */
export function localDayIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The day to show for a check, as YYYY-MM-DD in the viewer's time zone; null when neither value is usable. */
export function checkedDay(checkedAt: unknown, checkedOn: unknown): string | null {
  if (typeof checkedAt === "string" && checkedAt) {
    const d = new Date(checkedAt);
    if (!Number.isNaN(d.getTime())) return localDayIso(d);
  }
  return typeof checkedOn === "string" && /^\d{4}-\d{2}-\d{2}/.test(checkedOn) ? checkedOn.slice(0, 10) : null;
}
