/** Date helpers (local time, never UTC) for the journal. */

const MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WEEKDAY_PREFIX = /^(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\.?,?\s+/i;

const pad = (n: number) => String(n).padStart(2, "0");

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO(now: Date = new Date()): string {
  return toISODate(now);
}

function validISO(y: number, m: number, d: number): string | null {
  if (y < 1990 || y > 2100) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

function expandYear(y: number): number {
  if (y >= 100) return y;
  return y >= 70 ? 1900 + y : 2000 + y;
}

/**
 * When the year is missing, assume the reference year, unless that lands more than
 * 31 days in the future (then it was probably last year).
 */
function inferYear(m: number, d: number, ref: Date): number {
  const y = ref.getFullYear();
  const candidate = new Date(y, m - 1, d);
  const limit = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + 31);
  return candidate.getTime() > limit.getTime() ? y - 1 : y;
}

/**
 * Parse a whole string as a date. Accepts 2025-03-14, 3/14/2025, 3/14/25, 3/14, March 14, 2025,
 * Mar 14, 14 March 2025, with an optional weekday prefix. Returns YYYY-MM-DD or null.
 */
export function parseDateString(input: string, ref: Date = new Date()): string | null {
  let s = input.trim().replace(/\s+/g, " ");
  if (!s || s.length > 40) return null;
  s = s.replace(WEEKDAY_PREFIX, "");
  // Drop a trailing time ("10:30 AM", "T10:00:00Z").
  s = s.replace(/[T\s]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\s*(?:am|pm)?\s*z?$/i, "").trim();

  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (m) return validISO(+m[1], +m[2], +m[3]);

  m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/.exec(s);
  if (m) {
    let a = +m[1];
    let b = +m[2];
    // US order (month first); if the first number cannot be a month, treat as day/month.
    if (a > 12 && b <= 12) [a, b] = [b, a];
    const year = m[3] ? expandYear(+m[3]) : inferYear(a, b, ref);
    return validISO(year, a, b);
  }

  m = new RegExp(`^${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?$`, "i").exec(s);
  if (m) {
    const mo = MONTHS[m[1].toLowerCase()];
    const day = +m[2];
    const year = m[3] ? +m[3] : inferYear(mo, day, ref);
    return validISO(year, mo, day);
  }

  m = new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_RE}\\.?(?:,?\\s+(\\d{4}))?$`, "i").exec(s);
  if (m) {
    const mo = MONTHS[m[2].toLowerCase()];
    const day = +m[1];
    const year = m[3] ? +m[3] : inferYear(mo, day, ref);
    return validISO(year, mo, day);
  }

  return null;
}

/** "2025-03-14" -> "Mar 14, 2025" (no timezone shift). */
export function formatDisplayDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
