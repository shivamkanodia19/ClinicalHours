// GENERATED COPY of crawler/src/classify/dates.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
// Date parsing relative to the FETCH date (never the wall clock), so classification is deterministic.
import * as chrono from "chrono-node";

export const MAX_DAYS_OUT = 400;

export interface ParsedDate {
  iso: string;        // YYYY-MM-DD
  index: number;      // offset in the parsed string
  text: string;
  end?: string;       // ISO of range end when the text was a range ("June 1 - August 15")
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

export function epochDay(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** chrono strict mode, forwardDate (a month/day with no year resolves to its NEXT occurrence). Only dates with
 *  a certain day are returned: "January 2027" is month-only and rejected rather than guessed. */
export function parseDates(rawText: string, fetchedOn: string): ParsedDate[] {
  // "Jan. 4" -> "Jan  4": chrono drops dotted month abbreviations. Same length, so indices stay valid.
  let text = rawText.replace(/\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.(?=\s*\d)/gi, "$1 ");
  // "Jan 4-Jan 17, 2027": chrono only reads a repeated-month range when the hyphen has spaces. Insert them and
  // remember where, so reported offsets and texts map back onto the caller's string.
  const shifts: { at: number; delta: number }[] = [];   // `at` is a position in the rewritten text
  let running = 0;
  text = text.replace(/([A-Za-z]{3,9}\s+\d{1,2})\s*[-\u2013\u2014]\s*(?=[A-Za-z]{3,9}\s+\d)/g, (m, a: string, off: number) => {
    const delta = 3 - (m.length - a.length);
    shifts.push({ at: off + a.length + running, delta });
    running += delta;
    return `${a} - `;
  });
  const back = (p: number): number => p - shifts.filter((x) => x.at < p).reduce((n, x) => n + x.delta, 0);
  const ref = new Date(`${fetchedOn}T12:00:00Z`);
  const out: ParsedDate[] = [];
  for (const r of chrono.strict.parse(text, { instant: ref, timezone: "UTC" }, { forwardDate: true })) {
    if (!r.start.isCertain("day") || !r.start.isCertain("month")) continue;
    const start = iso(r.start.get("year")!, r.start.get("month")!, r.start.get("day")!);
    const end = r.end && r.end.isCertain("day")
      ? iso(r.end.get("year") ?? r.start.get("year")!, r.end.get("month")!, r.end.get("day")!)
      : undefined;
    // "Monday, March 2nd" with no year: if the resolved date is not that weekday, the text is a stale past-year page.
    const wd = r.text.match(/\b(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?\b/i);
    if (wd && !/\b(?:19|20)\d{2}\b/.test(r.text)) {
      const want = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(wd[1].slice(0, 3).toLowerCase());
      if (new Date(`${start}T12:00:00Z`).getUTCDay() !== want) continue;
    }
    const from = back(r.index), to = back(r.index + r.text.length);
    out.push({ iso: start, index: from, text: rawText.slice(from, to), end });
  }
  return out;
}

/** The first date that starts within `maxGap` characters of the start of `tail` (the text right after a lead-in). */
export function dateAtStart(tail: string, fetchedOn: string, maxGap = 3): ParsedDate | null {
  const d = parseDates(tail.slice(0, 60), fetchedOn)[0];
  return d && d.index <= maxGap ? d : null;
}

/** On or after the fetch date and no more than MAX_DAYS_OUT days ahead. */
export function isFutureWindow(isoDate: string, fetchedOn: string): boolean {
  const diff = epochDay(isoDate) - epochDay(fetchedOn);
  return diff >= 0 && diff <= MAX_DAYS_OUT;
}

export function isPast(isoDate: string, fetchedOn: string): boolean {
  return epochDay(isoDate) < epochDay(fetchedOn);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return epochDay(toIso) - epochDay(fromIso);
}
