/** Validation for the Log hours / Edit session form. Dates are "YYYY-MM-DD" strings, never Date objects, so no timezone shift. */

export const MAX_SESSION_HOURS = 24;
/** Browsers emit intermediate values like "0002-03-01" while a year is being typed. */
const MIN_YEAR = 1990;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isRealIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(0);
  dt.setUTCFullYear(y, mo - 1, d); // Date.UTC would map years 0-99 to 1900-1999
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Returns an error message, or "" when the date is acceptable. `today` is a local "YYYY-MM-DD". */
export function validateSessionDate(value: string, today: string): string {
  if (!value || !isRealIsoDate(value)) return "Enter a complete date (month, day and year).";
  if (Number(value.slice(0, 4)) < MIN_YEAR) return `Enter a year ${MIN_YEAR} or later.`;
  if (value > today) return "Sessions can't be in the future. Pick today or an earlier date.";
  return "";
}

/**
 * Returns an error message, or "" when the hours are acceptable. An imported total (hours for a whole period) is
 * exempt from the one-session cap, the same rule import applies.
 */
export function validateSessionHours(raw: string, opts: { isTotal?: boolean } = {}): string {
  const n = parseFloat(raw);
  if (!Number.isFinite(n) || n <= 0) return "Enter hours greater than 0.";
  if (!opts.isTotal && n > MAX_SESSION_HOURS) return `A single session can't be more than ${MAX_SESSION_HOURS} hours.`;
  return "";
}
