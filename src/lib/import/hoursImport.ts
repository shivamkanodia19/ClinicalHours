/**
 * Pure parsing for "Import my hours". Takes whatever a student pastes (cells copied from Google Sheets or Excel,
 * a CSV file, the app's own Hours export, or plain messy lines) and returns rows ready to preview.
 * No React, no network: the dialog adds saved-place matching, duplicate flags and the insert.
 */
import Papa from "papaparse";
import { HOUR_TYPES } from "@/components/dashboard/hourTypes";
import { normalizeOrgName, matchSavedPlace } from "@/lib/hoursMatching";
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
  start: ["start", "start date", "from", "begin", "began", "first day", "start of period"],
  end: ["end", "end date", "to", "through", "until", "last day", "finished", "end of period"],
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

export type HoursProblem = "missing_date" | "future_date" | "missing_hours" | "hours_over_24" | "missing_org";

export const PROBLEM_TEXT: Record<HoursProblem, string> = {
  missing_date: "Needs a date",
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
];

/** The HOUR_TYPES value a label like "Clinical volunteering" or a role like "ER volunteer" stands for. Null = unknown. */
export function matchActivity(text: string | null | undefined): string | null {
  const t = (text ?? "").trim();
  if (!t) return null;
  const n = t.toLowerCase();
  for (const h of HOUR_TYPES) if (n === h.value || n === h.label.toLowerCase() || n === h.value.replace(/_/g, " ")) return h.value;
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
  };
}

/** Undo the leading apostrophe the app's CSV export adds to cells that start with = + - @ (formula safety). */
const unsafeCell = (v: string) => v.replace(/^'(?=[=+\-@])/, "").trim();

const clip = (s: string) => s.slice(0, MAX_NOTE_CHARS);

/** Everything wrong with a row, in the order the student should fix it. */
export function validateHoursRow(r: HoursDraft, today: string = toISODate(new Date())): HoursProblem[] {
  const out: HoursProblem[] = [];
  if (!r.date) out.push("missing_date");
  else if (validateSessionDate(r.date, today)) out.push(r.date > today ? "future_date" : "missing_date");
  if (r.hours == null || !(r.hours > 0)) out.push("missing_hours");
  else if (!r.isTotal && r.hours > MAX_SESSION_HOURS) out.push("hours_over_24");
  if (!r.organization.trim()) out.push("missing_org");
  return out;
}

function applyActivity(r: HoursDraft, raw: string) {
  const t = raw.trim();
  if (!t) return;
  const v = matchActivity(t);
  if (v) r.activity_type = v;
  // A role that is not an activity type ("ER volunteer, triage") is kept as part of the notes, never dropped.
  const exact = HOUR_TYPES.some((h) => t.toLowerCase() === h.label.toLowerCase() || t.toLowerCase() === h.value);
  if (!exact && t.toLowerCase() !== "volunteer") r.notes = r.notes ? `Role: ${t}. ${r.notes}` : `Role: ${t}`;
}

function finishTotalNote(r: HoursDraft, range: { start: string; end: string }) {
  const tag = `Imported total for ${rangeLabel(range)}`;
  r.notes = clip(r.notes ? `${tag}. ${r.notes}` : tag);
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
  r.organization = get("organization");
  r.supervisor = get("supervisor");
  r.notes = clip(get("notes"));
  r.care_level = matchCare(get("care"));
  const hoursText = get("hours");
  r.hours = parseHours(hoursText);

  let range: { start: string; end: string } | null = null;
  const dateText = get("date");
  const start = get("start");
  const end = get("end");
  if (start && end) {
    const a = parseLooseDate(start, ref, "start");
    const b = parseLooseDate(end, ref, "end");
    if (a && b) range = a <= b ? { start: a, end: b } : { start: b, end: a };
  }
  if (!range && dateText) range = parseDateRange(dateText, ref);
  if (range) {
    r.date = range.end;
    r.isTotal = true;
    finishTotalNote(r, range);
  } else {
    const single = dateText || start || end;
    r.date = single ? parseLooseDate(single, ref, "start") ?? "" : "";
  }
  applyActivity(r, get("activity"));

  // A row with nothing in it (or only a stray cell) is not an entry.
  const meaningful = [r.organization, hoursText, dateText, start, end].filter((v) => v.trim()).length;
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
  if (dates.length >= 2) {
    const a = parseLooseDate(dates[0], ref, "start");
    const b = parseLooseDate(dates[1], ref, "end");
    if (a && b) {
      const range = a <= b ? { start: a, end: b } : { start: b, end: a };
      r.date = range.end;
      r.isTotal = true;
      finishTotalNote(r, range);
    }
  } else if (dates.length === 1) {
    r.date = parseLooseDate(dates[0], ref, "start") ?? "";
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
  r.organization = org.slice(0, 150);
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
  const places = new Set(rows.map((r) => normalizeOrgName(r.organization)).filter(Boolean));
  return { sessions: rows.length, hours: r2(rows.reduce((s, r) => s + (r.hours ?? 0), 0)), places: places.size };
}

/** "Added 42 sessions, 186 hours across 5 places" */
export function summaryText(s: ImportSummary): string {
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  return `Added ${plural(s.sessions, "session")}, ${plural(s.hours, "hour")} across ${plural(s.places, "place")}`;
}
