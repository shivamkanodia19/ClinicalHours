/**
 * Pure parsing for "Import my hours". Takes whatever a student pastes (cells copied from Google Sheets or Excel,
 * a CSV file, the app's own Hours export, or plain messy lines) and returns rows ready to preview.
 * No React, no network: the dialog adds saved-place matching, duplicate flags and the insert.
 */
import Papa from "papaparse";
import { HOUR_TYPES } from "@/components/dashboard/hourTypes";
import { normalizeOrgName, matchSavedPlace, isGenericPlace, UNSPECIFIED_PLACE } from "@/lib/hoursMatching";
import { MAX_SESSION_HOURS, validateSessionDate } from "@/lib/hourLogValidation";
import { formatDisplayDate, parseDateString, toISODate } from "@/lib/journal/dates";

export const MAX_IMPORT_ROWS = 500;
export const MAX_NOTE_CHARS = 2000;

export type HoursField = "date" | "start" | "end" | "organization" | "hours" | "activity" | "supervisor" | "notes" | "care";

export const FIELD_LABELS: Record<HoursField, string> = {
  date: "Date",
  start: "Start date",
  end: "End date",
  organization: "Place",
  hours: "Hours",
  activity: "Activity or role",
  supervisor: "Supervisor",
  notes: "Notes",
  care: "Care level",
};

/** Header text (lower-case, letters and digits only) that means each field. */
const HEADER_SYNONYMS: Record<HoursField, string[]> = {
  date: ["date", "day", "session date", "shift date", "entry date", "when", "dates"],
  start: ["start", "start date", "from", "begin", "began", "first day", "start of period", "period start"],
  end: ["end", "end date", "to", "through", "until", "last day", "finished", "end of period", "period end"],
  organization: [
    "organization", "organisation", "org", "place", "site", "hospital", "clinic", "location", "facility", "employer", "where",
    "volunteer site", "place name", "organization name", "site name", "hospital clinic", "workplace",
  ],
  hours: ["hours", "hrs", "hour", "total hours", "total", "duration", "hours worked", "num hours", "number of hours", "time", "hours completed"],
  activity: ["activity", "activity type", "type", "role", "position", "title", "job", "job title", "experience type", "role activity", "activity role"],
  supervisor: ["supervisor", "supervisor name", "contact", "mentor", "preceptor", "physician", "doctor", "supervisor contact", "contact name"],
  notes: ["notes", "note", "description", "details", "comments", "comment", "what you did", "moment", "reflection", "duties", "responsibilities"],
  care: ["care level", "care", "pce hce", "pce"],
};

/** Columns the app's own export writes that carry nothing to import. Ignored without a warning. */
const QUIET_HEADERS = new Set(["experience category", "amcas experience type", "amcas category", "category", "amcas type"]);

const HEADER_LOOKUP = new Map<string, HoursField>();
for (const field of Object.keys(HEADER_SYNONYMS) as HoursField[]) {
  for (const s of HEADER_SYNONYMS[field]) if (!HEADER_LOOKUP.has(s)) HEADER_LOOKUP.set(s, field);
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export type HoursProblem = "missing_date" | "invalid_date" | "future_date" | "missing_hours" | "hours_over_24" | "missing_org";

/** Generic wording per problem. `problemMessage` gives the specific reason for a row (which date, which place). */
export const PROBLEM_TEXT: Record<HoursProblem, string> = {
  missing_date: "Needs a date",
  invalid_date: "That date isn't valid",
  future_date: "Date is in the future",
  missing_hours: "Needs hours",
  hours_over_24: "More than 24 hours in one day",
  missing_org: "Needs a place",
};

export interface HoursDraft {
  /** Stable key for React and inline edits. */
  id: number;
  /** YYYY-MM-DD, or "" when missing. */
  date: string;
  organization: string;
  hours: number | null;
  /** One of HOUR_TYPES values. */
  activity_type: string;
  supervisor: string;
  notes: string;
  care_level: "pce" | "hce" | null;
  /** A total for a period (date is the end of the period). Exempt from the 24-hour limit. */
  isTotal: boolean;
  /** The date cell as the student sees and edits it: "3/14/2026", or the text that could not be read as a date. */
  rawDate?: string;
  /** For a total: the period it covers, when known. The entry is dated its last day (or today, if that is still ahead). */
  period?: { start: string; end: string } | null;
  /** The sheet gave no single place ("All places", "Various") or none at all: the student picks or types one. */
  placeGeneric?: boolean;
  /** The line said "Total" but gave no period and no date ("Total 9.5 hrs"): the row explains what is missing. */
  totalNoPeriod?: boolean;
}

export type TableMapping = Partial<Record<HoursField, number>>;

export interface HoursParseResult {
  rows: HoursDraft[];
  /** "table" for cells or CSV, "text" for plain lines. */
  mode: "table" | "text";
  headerDetected: boolean;
  mapping: TableMapping;
  /** Header names that matched nothing and were ignored. */
  ignoredColumns: string[];
  /** All header cells (table with a header) so the dialog can offer a column picker. */
  headers: string[];
  /** False when nothing usable was found: the dialog then offers the AI helper. */
  readable: boolean;
  /** Rows dropped for being blank or not looking like an entry. */
  dropped: number;
  /** Rows past MAX_IMPORT_ROWS. */
  overCap: number;
}

// ---------------------------------------------------------------------------------------------------------------
// Hours

const r2 = (n: number) => Math.round(n * 100) / 100;

/** "3", "3.5", "3h", "3 hrs", "3:30", "1h 30m", "90 min". Null when the whole text is not an amount of time. */
export function parseHours(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  let s = String(raw).trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/\s+/g, " ");
  let m = /^(\d{1,3}):(\d{2})(?::\d{2})?$/.exec(s);
  if (m) return +m[2] < 60 ? r2(+m[1] + +m[2] / 60) : null;
  m = /^(\d+(?:\.\d+)?)\s*h(?:rs?|ours?)?\s*(?:and\s*)?(?:(\d{1,2})\s*m(?:ins?|inutes?)?)?$/.exec(s);
  if (m) return r2(+m[1] + (m[2] ? +m[2] / 60 : 0));
  m = /^(\d+(?:\.\d+)?)\s*m(?:ins?|inutes?)$/.exec(s);
  if (m) return r2(+m[1] / 60);
  m = /^(\d+),(\d{1,2})$/.exec(s); // 3,5 (decimal comma)
  if (m) return r2(+`${m[1]}.${m[2]}`);
  m = /^(\d{1,3}(?:,\d{3})+(?:\.\d+)?)\s*(?:h(?:rs?|ours?)?)?$/.exec(s); // 1,200
  if (m) return r2(+m[1].replace(/,/g, ""));
  m = /^(\d+(?:\.\d+)?|\.\d+)\s*(?:h(?:rs?|ours?)?)?$/.exec(s);
  if (m) return r2(+m[1]);
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Dates

const MONTH_WORDS =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const MONTH_NUM: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate();
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * One date. "edge" decides what a bare month ("Jan 2024", "1/2024") means: its first day (start of a range)
 * or its last (end of a range). "present", "now" and "current" mean today.
 */
export function parseLooseDate(input: string, ref: Date = new Date(), edge: "start" | "end" = "start"): string | null {
  const s = input.trim().replace(/\s+/g, " ").replace(/^'(?=[\d])/, "");
  if (!s) return null;
  if (/^(present|now|current|today|ongoing)$/i.test(s)) return toISODate(ref);
  const direct = parseDateString(s, ref);
  if (direct) return direct;
  let m = new RegExp(`^(${MONTH_WORDS})\\.?,?\\s+'?(\\d{4})$`, "i").exec(s);
  let y: number | null = null;
  let mo: number | null = null;
  if (m) {
    mo = MONTH_NUM[m[1].slice(0, 3).toLowerCase()];
    y = +m[2];
  } else if ((m = /^(\d{1,2})[/.-](\d{4})$/.exec(s))) {
    mo = +m[1];
    y = +m[2];
  } else if ((m = /^(\d{4})[/.-](\d{1,2})$/.exec(s))) {
    mo = +m[2];
    y = +m[1];
  }
  if (y == null || mo == null || mo < 1 || mo > 12 || y < 1990 || y > 2100) return null;
  return `${y}-${pad(mo)}-${pad(edge === "end" ? lastDay(y, mo) : 1)}`;
}

/** "1/2/2024 - 5/30/2024", "Jan 2024 to Present", "2024-01-02 to 2024-05-30". Null when it is not a range. */
export function parseDateRange(input: string, ref: Date = new Date()): { start: string; end: string } | null {
  const s = input.trim().replace(/\s+/g, " ").replace(/^'(?=\d)/, "");
  if (!s || s.length > 80) return null;
  const tokens = [...s.matchAll(new RegExp(DATE_TOKEN.source, "gi"))].map((m) => m[0]);
  if (tokens.length !== 2) return null;
  const leftover = s.replace(new RegExp(DATE_TOKEN.source, "gi"), "");
  if (!/^[\s\-\u2013\u2014/,]*(?:to|through|thru|until|and)?[\s\-\u2013\u2014/,]*$/i.test(leftover)) return null;
  const a = parseLooseDate(tokens[0], ref, "start");
  const b = parseLooseDate(tokens[1], ref, "end");
  if (!a || !b) return null;
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}

function rangeLabel(r: { start: string; end: string }): string {
  return `${formatDisplayDate(r.start)} to ${formatDisplayDate(r.end)}`;
}

/** A leading "Total" or "Totals" label on a period ("Total 1/1/2026 to 2/28/2026"). */
const TOTAL_LABEL = /^\s*(?:grand\s+)?totals?\b\s*[:\-\u2013\u2014]?\s*/i;
/** A month and year with no day: "Oct 2026", "10/2026", "2026-10". */
const MONTH_ONLY = new RegExp(`^(?:(?:${MONTH_WORDS})\\.?,?\\s+'?\\d{4}|\\d{1,2}[/.]\\d{4}|\\d{4}[/.-]\\d{1,2})$`, "i");

/** True when the text is only a month and year ("Oct 2026"): a whole month, never a single day. */
export function isMonthOnly(text: string): boolean {
  return MONTH_ONLY.test(text.trim().replace(/\s+/g, " "));
}

/**
 * A period in a date cell: "1/1/2026 to 2/28/2026", "Jan 2026 through Feb 2026", "1/1/2026 - 2/28/2026" or one
 * month ("Oct 2026" = Oct 1 to Oct 31), with an optional leading "Total"/"Totals". `labelled` is true when the
 * text said "Total". Null when the text is not a period.
 */
export function parsePeriod(input: string, ref: Date = new Date()): { range: { start: string; end: string }; labelled: boolean } | null {
  const raw = input.trim().replace(/\s+/g, " ").replace(/^'(?=[\d])/, "");
  const labelled = TOTAL_LABEL.test(raw);
  const text = raw.replace(TOTAL_LABEL, "").trim();
  if (!text) return null;
  const range = parseDateRange(text, ref);
  if (range) return { range, labelled };
  if (isMonthOnly(text)) {
    const start = parseLooseDate(text, ref, "start");
    const end = parseLooseDate(text, ref, "end");
    if (start && end) return { range: { start, end }, labelled };
  }
  return null;
}

/**
 * The marker import writes into a total's note, with the ". " that joins it to the rest. Normally first; a total with no
 * single place has "Place in your sheet: ..." in front of it, so it is found at the start of any sentence.
 */
const IMPORTED_TOTAL_TAG = /(?:^|(?<=\.\s))Imported total for ([A-Za-z]{3,9}\.? \d{1,2}, \d{4})(?: to ([A-Za-z]{3,9}\.? \d{1,2}, \d{4}))?(?:\.\s*|$)/;

/**
 * Reads back the marker import writes into a total's note: "Imported total for Jan 1, 2026 to Feb 28, 2026".
 * Null when the note is not an imported total. `start` is null when the total named one date only.
 */
export function parseImportedTotal(notes: string | null | undefined): { start: string | null; end: string } | null {
  const m = IMPORTED_TOTAL_TAG.exec((notes ?? "").trim());
  if (!m) return null;
  const a = parseDateString(m[1]);
  const b = m[2] ? parseDateString(m[2]) : a;
  if (!a || !b) return null;
  return m[2] ? { start: a, end: b } : { start: null, end: a };
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "3/14/2026" for an ISO date: the order students type. */
export function usDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${+m[2]}/${+m[3]}/${m[1]}` : iso;
}

/** Why a date cell could not be read, in words a student can act on ("Feb 30 isn't a real date"). */
export function describeBadDate(raw: string): string {
  const s = raw.trim().replace(/\s+/g, " ");
  if (!s) return "Add a date";
  const dim = (y: number, mo: number) => new Date(y, mo, 0).getDate();
  const yearNote = (y: number) => (y < 1990 || y > 2100 ? `Year ${y} looks wrong. Use a year from 1990 on.` : null);
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  let y: number | null = null;
  let mo: number | null = null;
  let d: number | null = null;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s))) {
    [mo, d] = [+m[1], +m[2]];
    y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    if (mo > 12 && d <= 12) [mo, d] = [d, mo];
  } else if ((m = new RegExp(`^(${MONTH_WORDS})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})$`, "i").exec(s))) {
    mo = MONTH_NUM[m[1].slice(0, 3).toLowerCase()];
    [d, y] = [+m[2], +m[3]];
  }
  if (y != null && mo != null && d != null) {
    if (mo < 1 || mo > 12) return `${mo} isn't a month. Months run 1 to 12.`;
    if (d < 1 || d > dim(y, mo)) return `${MONTH_NAMES[mo - 1].slice(0, 3)} ${d} isn't a real date${d > dim(y, mo) && d <= 31 ? ` (${MONTH_NAMES[mo - 1]} ${y} has ${dim(y, mo)} days)` : ""}.`;
    const yn = yearNote(y);
    if (yn) return yn;
  }
  return `We couldn't read "${s.slice(0, 30)}" as a date. Try a date like 3/14/2026.`;
}

// ---------------------------------------------------------------------------------------------------------------
// Activity and care level

const ACTIVITY_KEYWORDS: Array<[RegExp, string]> = [
  [/shadow|observ/, "shadowing"],
  [/research|\blab\b|laboratory/, "research"],
  [/tutor|teach|\bta\b|instructor/, "teaching_tutoring"],
  [/paid|employ|\bjob\b|scribe|\bemt\b|\bcna\b|phlebotom|medical assistant|tech(?:nician)?\b|\bmedic\b/, "clinical_employment"],
  [/leader|president|officer|chair/, "leadership"],
  [/non.?clinical|food bank|shelter|community|church|nonprofit/, "community_service"],
  [/clinical|hospital|patient|volunteer|hospice|clinic/, "clinical_volunteering"],
  [/extracurricular|club|hobby|sport/, "other"],
];

/** The HOUR_TYPES value a label like "Clinical volunteering" or a role like "ER volunteer" stands for. Null = unknown. */
export function matchActivity(text: string | null | undefined): string | null {
  const t = (text ?? "").trim();
  if (!t) return null;
  const n = t.toLowerCase();
  for (const h of HOUR_TYPES) if (n === h.value || n === h.label.toLowerCase() || n === h.value.replace(/_/g, " ")) return h.value;
  // The names the Hours page and the application summary show (AMCAS categories).
  for (const h of HOUR_TYPES) if (n === h.amcas.toLowerCase()) return h.value;
  for (const [re, v] of ACTIVITY_KEYWORDS) if (re.test(n)) return v;
  return null;
}

export function matchCare(text: string | null | undefined): "pce" | "hce" | null {
  const n = (text ?? "").toLowerCase();
  if (/\bpce\b|patient care/.test(n)) return "pce";
  if (/\bhce\b|healthcare|health care/.test(n)) return "hce";
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Rows

let nextId = 1;

function blankDraft(): HoursDraft {
  return {
    id: nextId++,
    date: "",
    organization: "",
    hours: null,
    activity_type: "clinical_volunteering",
    supervisor: "",
    notes: "",
    care_level: null,
    isTotal: false,
    rawDate: "",
    period: null,
    placeGeneric: false,
  };
}

/** Undo the leading apostrophe the app's CSV export adds to cells that start with = + - @ (formula safety). */
const unsafeCell = (v: string) => v.replace(/^'(?=[=+\-@\t\r])/, "").trim();

const clip = (s: string) => s.slice(0, MAX_NOTE_CHARS);

/** Everything wrong with a row, in the order the student should fix it. */
export function validateHoursRow(r: HoursDraft, today: string = toISODate(new Date())): HoursProblem[] {
  const out: HoursProblem[] = [];
  if (!r.date) out.push(r.rawDate?.trim() ? "invalid_date" : "missing_date");
  else if (validateSessionDate(r.date, today)) out.push(r.date > today ? "future_date" : "invalid_date");
  if (r.hours == null || !(r.hours > 0)) out.push("missing_hours");
  else if (!r.isTotal && r.hours > MAX_SESSION_HOURS) out.push("hours_over_24");
  if (!r.organization.trim()) out.push("missing_org");
  return out;
}

/** The specific reason a row is flagged: which date, which place. Falls back to the generic wording. */
export function problemMessage(code: HoursProblem, r: HoursDraft, today: string = toISODate(new Date())): string {
  switch (code) {
    case "invalid_date":
      return r.date && !r.rawDate ? PROBLEM_TEXT.invalid_date : describeBadDate(r.rawDate || r.date);
    case "missing_date":
      return r.totalNoPeriod
        ? "This looks like a total, but it has no period or date. Type the date it ends (it is saved as one entry on that day), or go Back and write the period, like 1/1/2026 to 2/28/2026. Or remove the row."
        : "Add the date of this session (or the last day, for a total).";
    case "future_date":
      return `${formatDisplayDate(r.date)} is after today (${formatDisplayDate(today)}).`;
    case "missing_hours":
      return "Add the hours (a number above 0).";
    case "hours_over_24":
      return `${r.hours} hours is more than 24 in one day. If it covers several days, give a period like 1/1/2026 to 2/28/2026.`;
    case "missing_org":
      return r.placeGeneric ? "No single place was given. Type the place, or:" : "Add the place.";
  }
}

function applyActivity(r: HoursDraft, raw: string) {
  const t = raw.trim();
  if (!t) return;
  const v = matchActivity(t);
  if (v) r.activity_type = v;
  // "Patient Care Experience" names the PCE tag too; an explicit Care level column still wins.
  if (!r.care_level) r.care_level = matchCare(t);
  // A role that is not an activity type ("ER volunteer, triage") is kept as part of the notes, never dropped.
  const exact = HOUR_TYPES.some((h) => t.toLowerCase() === h.label.toLowerCase() || t.toLowerCase() === h.amcas.toLowerCase() || t.toLowerCase() === h.value);
  if (!exact && t.toLowerCase() !== "volunteer") r.notes = r.notes ? `Role: ${t}. ${r.notes}` : `Role: ${t}`;
}

/**
 * Puts the total marker into the note. The app's own export already carries it (and it must not be doubled): a note that has
 * this exact marker is left exactly as it was, so an export re-imports unchanged; any other marker is replaced.
 */
function setTotalNote(r: HoursDraft, tag: string) {
  const have = IMPORTED_TOTAL_TAG.exec(r.notes);
  if (have && have[0].replace(/\.\s*$/, "") === tag) return;
  const rest = r.notes.replace(IMPORTED_TOTAL_TAG, "").trim();
  r.notes = clip(rest ? `${tag}. ${rest}` : tag);
}

function finishTotalNote(r: HoursDraft, range: { start: string; end: string }) {
  setTotalNote(r, `Imported total for ${rangeLabel(range)}`);
}

/**
 * Makes a row the total for a period. It becomes one entry dated the period's last day, or today when the period is
 * still running. The note carries the whole period, which is how the summary later knows it is a total.
 */
function applyTotal(r: HoursDraft, range: { start: string; end: string }, ref: Date) {
  const today = toISODate(ref);
  r.isTotal = true;
  r.period = range;
  r.date = range.start <= today && range.end > today ? today : range.end;
  r.rawDate = usDate(r.date);
  finishTotalNote(r, range);
}

/** A total that names one date only ("Total 2/28/2026"): one entry on that day, marked as a total, no period known. */
function applyDatedTotal(r: HoursDraft, date: string) {
  r.isTotal = true;
  r.date = date;
  r.rawDate = usDate(date);
  setTotalNote(r, `Imported total for ${formatDisplayDate(date)}`);
}

/** Rows that sum the sheet ("Total", "Grand total" with no date) are dropped: importing them would count hours twice. */
const SUM_ROW = /^(?:grand\s+)?totals?:?$/i;

/** No single place: blank, or "All places", "Various". The student must type or pick one before the row imports. */
function applyPlace(r: HoursDraft, raw: string) {
  const t = raw.trim();
  // "Unspecified place" is what an earlier import (or this app's export) stored for a total with no place: a value, not a gap.
  if (normalizeOrgName(t) === normalizeOrgName(UNSPECIFIED_PLACE)) {
    r.organization = UNSPECIFIED_PLACE;
    r.placeGeneric = false;
    return;
  }
  if (!t || isGenericPlace(t)) {
    r.organization = "";
    r.placeGeneric = true;
    if (t) r.notes = r.notes ? `Place in your sheet: ${t}. ${r.notes}` : `Place in your sheet: ${t}`;
  } else r.organization = t;
}

// ---------------------------------------------------------------------------------------------------------------
// Table mode

function splitCells(text: string): { cells: string[][]; delimiter: string } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const tabLines = lines.filter((l) => l.includes("\t")).length;
  const delimiter = tabLines > 0 && tabLines >= lines.length / 2 ? "\t" : ",";
  const parsed = Papa.parse<string[]>(text, { delimiter, skipEmptyLines: "greedy", quoteChar: '"' });
  const cells = (parsed.data as string[][]).map((r) => r.map((c) => (c ?? "").replace(/\s+$/, "").replace(/^\s+/, "")));
  return { cells, delimiter };
}

function detectHeader(row: string[]): { mapping: TableMapping; matched: number; ignored: string[] } {
  const mapping: TableMapping = {};
  const ignored: string[] = [];
  let matched = 0;
  row.forEach((cell, i) => {
    const key = norm(cell);
    if (!key) return;
    const f = HEADER_LOOKUP.get(key);
    if (f && mapping[f] === undefined) {
      mapping[f] = i;
      matched++;
    } else if (!QUIET_HEADERS.has(key)) ignored.push(cell.trim());
  });
  return { mapping, matched, ignored };
}

const looksLikeData = (cell: string) => parseHours(cell) != null || parseLooseDate(cell) != null;

/** Without a header, work out which column is the date, the hours and the place from what the cells look like. */
function inferMapping(rows: string[][]): TableMapping | null {
  const width = Math.max(...rows.map((r) => r.length));
  if (width < 2) return null;
  const score = (col: number, test: (c: string) => boolean) => {
    const cells = rows.map((r) => (r[col] ?? "").trim()).filter(Boolean);
    return cells.length ? cells.filter(test).length / cells.length : 0;
  };
  const dateScore = (c: string) => parseLooseDate(c) != null || parseDateRange(c) != null;
  const hourScore = (c: string) => parseHours(c) != null && !dateScore(c);
  const cols = Array.from({ length: width }, (_, i) => i);
  const dateCol = cols.map((c) => [c, score(c, dateScore)] as const).filter(([, s]) => s >= 0.6).sort((a, b) => b[1] - a[1])[0]?.[0];
  const hoursCol = cols
    .filter((c) => c !== dateCol)
    .map((c) => [c, score(c, hourScore)] as const)
    .filter(([, s]) => s >= 0.6)
    .sort((a, b) => b[1] - a[1])[0]?.[0];
  if (hoursCol === undefined) return null;
  const text = cols.filter((c) => c !== dateCol && c !== hoursCol && score(c, (v) => !looksLikeData(v)) >= 0.5);
  if (!text.length) return null;
  const mapping: TableMapping = { hours: hoursCol, organization: text[0] };
  if (dateCol !== undefined) mapping.date = dateCol;
  if (text[1] !== undefined) mapping.notes = text[text.length - 1];
  return mapping;
}

function rowFromCells(cells: string[], mapping: TableMapping, ref: Date): HoursDraft | null {
  const get = (f: HoursField) => (mapping[f] === undefined ? "" : unsafeCell(cells[mapping[f]!] ?? ""));
  const r = blankDraft();
  const orgText = get("organization");
  r.supervisor = get("supervisor");
  r.notes = clip(get("notes"));
  r.care_level = matchCare(get("care"));
  const hoursText = get("hours");
  r.hours = parseHours(hoursText);

  // Before the total marker is written, so a "Role: ..." note never ends up in front of "Imported total for ...".
  applyActivity(r, get("activity"));

  let range: { start: string; end: string } | null = null;
  const dateText = get("date");
  const start = get("start");
  const end = get("end");
  if (start && end) {
    const a = parseLooseDate(start, ref, "start");
    const b = parseLooseDate(end, ref, "end");
    if (a && b) range = a <= b ? { start: a, end: b } : { start: b, end: a };
  }
  if (!range && dateText) range = parsePeriod(dateText, ref)?.range ?? null;
  if (range) applyTotal(r, range, ref);
  else {
    const single = dateText || start || end;
    const bare = single.replace(TOTAL_LABEL, "").trim();
    const parsed = bare ? parseLooseDate(bare, ref, "start") : null;
    r.date = parsed ?? "";
    r.rawDate = parsed ? usDate(parsed) : bare;
    // "Total 2/28/2026": a total even though it names one day.
    if (parsed && TOTAL_LABEL.test(single)) applyDatedTotal(r, parsed);
  }
  // The app's own export: a total's note names its period, so a CSV without period columns still reads back as a total.
  if (!r.isTotal) {
    const t = parseImportedTotal(r.notes);
    if (t?.start) applyTotal(r, { start: t.start, end: t.end }, ref);
    else if (t) applyDatedTotal(r, r.date || t.end);
  }
  applyPlace(r, orgText);

  // The sheet's own grand-total line is not an entry: importing it would count every hour twice.
  const labelOnly = TOTAL_LABEL.test(dateText) && !dateText.replace(TOTAL_LABEL, "").trim();
  if (!r.date && (labelOnly || (!dateText && !start && !end && SUM_ROW.test(orgText.trim())))) return null;
  // A row with nothing in it (or only a stray cell) is not an entry.
  const meaningful = [orgText, hoursText, dateText, start, end].filter((v) => v.trim()).length;
  return meaningful === 0 ? null : r;
}

// ---------------------------------------------------------------------------------------------------------------
// Text mode (one entry per line)

const DATE_TOKEN = new RegExp(
  "(?<![\\w])(?:" +
    [
    "\\d{4}-\\d{1,2}-\\d{1,2}",
    "\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4}",
    `(?:${MONTH_WORDS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}`,
    `\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTH_WORDS})\\.?,?\\s+\\d{4}`,
    `(?:${MONTH_WORDS})\\.?,?\\s+'?\\d{4}`,
    `(?:${MONTH_WORDS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`,
    "\\d{1,2}[/.]\\d{4}",
    "\\d{1,2}/\\d{1,2}",
    "present|current|now",
  ].join("|") +
    ")(?![\\w])",
  "gi",
);
const HOURS_TOKEN = /(\d+(?:\.\d+)?|\d{1,3}:\d{2})\s*(?:h\b|hrs?\b|hours?\b)(?:\s*(\d{1,2})\s*m(?:ins?)?\b)?|(\d+)\s*(?:mins?|minutes)\b/i;
const FILLER = /\b(?:at|for|from|to|through|until|total|totaling|of|volunteered|volunteering|worked|about|approx(?:imately)?|spent|did|logged)\b/gi;

function rowFromLine(raw: string, ref: Date): HoursDraft | null {
  let line = raw.replace(/^\s*(?:[-*\u2022]|\d+[.)])\s+/, "").trim();
  if (!line) return null;
  const r = blankDraft();

  const hm = HOURS_TOKEN.exec(line);
  if (hm) {
    r.hours = hm[3] ? r2(+hm[3] / 60) : parseHours(hm[2] ? `${hm[1]}h ${hm[2]}m` : /:/.test(hm[1]) ? hm[1] : `${hm[1]}h`);
    line = line.replace(HOURS_TOKEN, " ");
  }

  const found: Array<{ text: string; index: number }> = [];
  line = line.replace(DATE_TOKEN, (t, offset: number) => {
    found.push({ text: t, index: offset });
    return " \uE000 ";
  });
  const dates = found.map((f) => f.text);
  const hadTotalWord = /\btotals?\b/i.test(raw);
  // "Total 9.5 hrs": a total that names no period and no day. Kept as a row the student can fix or remove.
  if (hadTotalWord && dates.length === 0) r.totalNoPeriod = true;
  if (dates.length >= 2) {
    const a = parseLooseDate(dates[0], ref, "start");
    const b = parseLooseDate(dates[1], ref, "end");
    if (a && b) applyTotal(r, a <= b ? { start: a, end: b } : { start: b, end: a }, ref);
    else r.rawDate = dates.slice(0, 2).join(" to ");
  } else if (dates.length === 1) {
    if (isMonthOnly(dates[0])) {
      // "Oct 2026 40 hours": a month and a number of hours is that whole month, not one day.
      const a = parseLooseDate(dates[0], ref, "start");
      const b = parseLooseDate(dates[0], ref, "end");
      if (a && b) applyTotal(r, { start: a, end: b }, ref);
    } else {
      const d = parseLooseDate(dates[0], ref, "start");
      r.date = d ?? "";
      r.rawDate = d ? usDate(d) : dates[0];
      if (d && hadTotalWord) applyDatedTotal(r, d);
    }
  }

  line = line.replace(/\uE000/g, " ");
  if (r.hours == null) {
    // "Mercy Hospital 4": a lone number left over is the hours.
    const lone = /(?:^|\s)(\d+(?:\.\d+)?)(?=\s|$|[,;])/.exec(line);
    if (lone && +lone[1] <= 1000) {
      r.hours = parseHours(lone[1]);
      line = line.replace(lone[0], " ");
    }
  }
  const org = line
    .replace(FILLER, " ")
    .replace(/[|;:()[\]]|\s[-\u2013\u2014]\s|,\s*,/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.\-\u2013\u2014]+|[\s,.\-\u2013\u2014]+$/g, "");
  applyPlace(r, org.slice(0, 150));
  r.activity_type = matchActivity(org) === "shadowing" ? "shadowing" : r.activity_type;
  // Nothing numeric and no date: a heading or stray sentence, not an entry.
  return r.hours == null && !r.date ? null : r;
}

// ---------------------------------------------------------------------------------------------------------------
// Entry point

const EMPTY: HoursParseResult = {
  rows: [], mode: "text", headerDetected: false, mapping: {}, ignoredColumns: [], headers: [], readable: false, dropped: 0, overCap: 0,
};

/** Removes a code fence an AI helper may have wrapped its answer in. */
export function stripFence(text: string): string {
  return text.trim().replace(/^```[a-z]*\s*\n?|\n?```\s*$/gi, "").trim();
}

export function parseHoursInput(input: string, opts: { ref?: Date; mapping?: TableMapping } = {}): HoursParseResult {
  const ref = opts.ref ?? new Date();
  const text = stripFence(input.replace(/^\uFEFF/, ""));
  if (!text) return { ...EMPTY };
  const finish = (res: Omit<HoursParseResult, "overCap" | "readable"> & { readable?: boolean }): HoursParseResult => {
    const overCap = Math.max(0, res.rows.length - MAX_IMPORT_ROWS);
    return { ...res, rows: res.rows.slice(0, MAX_IMPORT_ROWS), overCap, readable: res.readable ?? res.rows.length > 0 };
  };

  const { cells } = splitCells(text);
  const multiColumn = cells.filter((r) => r.length >= 2).length >= Math.max(1, cells.length / 2);

  if (multiColumn) {
    const header = detectHeader(cells[0]);
    const hasHeader = header.matched >= 2 || (header.matched >= 1 && !cells[0].some(looksLikeData) && "hours" in header.mapping);
    let mapping: TableMapping | null = null;
    let body = cells;
    let ignored: string[] = [];
    let headers: string[] = [];
    if (hasHeader) {
      mapping = opts.mapping ?? header.mapping;
      body = cells.slice(1);
      ignored = header.ignored;
      headers = cells[0].map((c) => c.trim());
    } else {
      mapping = opts.mapping ?? inferMapping(cells);
    }
    if (mapping && mapping.hours !== undefined) {
      const rows: HoursDraft[] = [];
      let dropped = 0;
      for (const c of body) {
        const row = rowFromCells(c, mapping, ref);
        if (row) rows.push(row);
        else dropped++;
      }
      return finish({ rows, mode: "table", headerDetected: hasHeader, mapping, ignoredColumns: ignored, headers, dropped });
    }
    if (hasHeader) {
      // A header we recognise but with no hours column: let the student point at one, or fall back to the AI helper.
      return { ...EMPTY, mode: "table", headerDetected: true, mapping: mapping ?? {}, ignoredColumns: ignored, headers };
    }
  }

  const rows: HoursDraft[] = [];
  let dropped = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const row = rowFromLine(line, ref);
    if (row) rows.push(row);
    else dropped++;
  }
  // Text mode must find hours somewhere, or it is only reading prose.
  const readable = rows.some((r) => r.hours != null);
  return finish({ rows: readable ? rows : [], mode: "text", headerDetected: false, mapping: {}, ignoredColumns: [], headers: [], dropped, readable });
}

// ---------------------------------------------------------------------------------------------------------------
// Matching, duplicates, summary

export interface PlaceLike {
  id: string;
  name: string;
}

/** The saved place each row refers to (by the same name matcher the Hours page uses), or null. */
export function matchRowsToPlaces<T extends PlaceLike>(rows: HoursDraft[], places: T[]): Array<T | null> {
  return rows.map((r) => matchSavedPlace(r.organization, places));
}

export interface ExistingEntry {
  date: string;
  organization: string;
  hours: number;
}

const dupKey = (date: string, org: string, hours: number) => `${date}|${normalizeOrgName(org)}|${r2(hours)}`;

/** True per row when an entry with the same date, place and hours already exists. */
export function flagDuplicates(rows: HoursDraft[], existing: ExistingEntry[]): boolean[] {
  const have = new Set(existing.map((e) => dupKey(e.date, e.organization, e.hours)));
  return rows.map((r) => r.hours != null && !!r.date && !!r.organization.trim() && have.has(dupKey(r.date, r.organization, r.hours)));
}

export interface ImportSummary {
  sessions: number;
  hours: number;
  places: number;
}

export function summarizeRows(rows: Array<Pick<HoursDraft, "organization" | "hours">>): ImportSummary {
  // "Unspecified place" holds hours but is not a place: the same rule the Summary and Hours by place use.
  const places = new Set(rows.filter((r) => !isGenericPlace(r.organization)).map((r) => normalizeOrgName(r.organization)));
  return { sessions: rows.length, hours: r2(rows.reduce((s, r) => s + (r.hours ?? 0), 0)), places: places.size };
}

/** "Added 42 sessions, 186 hours across 5 places" */
export function summaryText(s: ImportSummary): string {
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  return `Added ${plural(s.sessions, "session")}, ${plural(s.hours, "hour")} across ${plural(s.places, "place")}`;
}
