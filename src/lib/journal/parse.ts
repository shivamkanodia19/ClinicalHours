/**
 * Pure parsing for journal import: split free text by date header lines, split markdown by
 * headings, and map CSV rows to drafts. No network, no DOM.
 */
import Papa from "papaparse";
import { parseDateString, todayISO } from "./dates";
import { MAX_BODY, MAX_LABEL, MAX_TITLE, type JournalDraft } from "./types";

export interface SplitOptions {
  /** Reference "now" (tests). Used for missing years and the default date. */
  ref?: Date;
  /** Date for entries without one. Defaults to today. */
  defaultDate?: string;
}

const SEPARATORS = [" - ", " – ", " — ", " | ", ": ", " :: "];

/** Strip markdown/list decoration from a would-be header line. */
function cleanHeaderLine(raw: string): { text: string; heading: boolean } {
  let s = raw.trim();
  const heading = /^#{1,6}\s+/.test(s);
  s = s.replace(/^#{1,6}\s+/, "");
  s = s.replace(/^[-*+>]\s+/, "");
  s = s.replace(/^(\*\*|__)(.*?)\1/, "$2");
  s = s.replace(/^(\*\*|__)|(\*\*|__)$/g, "");
  s = s.replace(/^date\s*[:-]\s*/i, "");
  return { text: s.trim().replace(/[:\s]+$/, ""), heading };
}

/**
 * If the line is a date header ("3/14/2025", "March 14, 2025 - Shadowing ER"), return the date
 * and any title after the separator. Otherwise null.
 */
export function parseHeaderLine(line: string, ref: Date): { date: string; title: string } | null {
  if (!line.trim() || line.length > 140) return null;
  const { text } = cleanHeaderLine(line);
  if (!text) return null;
  const whole = parseDateString(text, ref);
  if (whole) return { date: whole, title: "" };
  for (const sep of SEPARATORS) {
    const i = text.indexOf(sep);
    if (i <= 0) continue;
    const date = parseDateString(text.slice(0, i), ref);
    if (date) return { date, title: text.slice(i + sep.length).trim() };
  }
  return null;
}

function finish(draft: Partial<JournalDraft> & { entry_date: string }): JournalDraft {
  return normalizeDraft({
    entry_date: draft.entry_date,
    title: draft.title ?? "",
    body: draft.body ?? "",
    experience_label: draft.experience_label ?? null,
    hours: draft.hours ?? null,
    tags: draft.tags ?? [],
    is_most_meaningful: draft.is_most_meaningful,
  });
}

/** Clamp a draft to the database limits and trim it. */
export function normalizeDraft(d: JournalDraft): JournalDraft {
  const hours = d.hours != null && Number.isFinite(d.hours) && d.hours >= 0 && d.hours <= 24 ? Math.round(d.hours * 100) / 100 : null;
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const t of d.tags) {
    const tag = t.trim().slice(0, 40);
    if (tag && !seen.has(tag.toLowerCase())) {
      seen.add(tag.toLowerCase());
      tags.push(tag);
    }
  }
  const label = d.experience_label?.trim().slice(0, MAX_LABEL) || null;
  return {
    entry_date: d.entry_date,
    title: d.title.trim().slice(0, MAX_TITLE),
    body: d.body.trim().slice(0, MAX_BODY),
    experience_label: label,
    hours,
    tags,
    ...(d.is_most_meaningful ? { is_most_meaningful: true } : {}),
  };
}

/**
 * Like finish(), but a body longer than the database limit becomes continuation entries (same date,
 * title + " (cont.)") instead of being cut off, so imported text is never silently dropped.
 */
function finishAll(draft: Partial<JournalDraft> & { entry_date: string }): JournalDraft[] {
  const body = (draft.body ?? "").trim();
  if (body.length <= MAX_BODY) return [finish(draft)];
  const out: JournalDraft[] = [];
  let rest = body;
  let part = 0;
  const baseTitle = (draft.title ?? "").trim();
  while (rest.length > 0) {
    let cut = Math.min(rest.length, MAX_BODY);
    if (cut < rest.length) {
      // Prefer breaking at a paragraph, then line, then space in the last fifth of the window.
      const floor = Math.floor(cut * 0.8);
      const window = rest.slice(0, cut);
      const at = Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf("\n"), window.lastIndexOf(" "));
      if (at >= floor) cut = at;
    }
    const chunk = rest.slice(0, cut).trim();
    rest = rest.slice(cut).trim();
    if (!chunk) continue;
    const title = part === 0 ? baseTitle : `${baseTitle || "Entry"} (cont.)`.slice(0, MAX_TITLE);
    out.push(finish({ ...draft, title, body: chunk, is_most_meaningful: part === 0 ? draft.is_most_meaningful : false }));
    part++;
  }
  return out;
}

interface Section {
  date: string | null;
  title: string;
  lines: string[];
}

type SectionMeta = Partial<Pick<JournalDraft, "experience_label" | "hours" | "tags" | "is_most_meaningful">>;

/**
 * Our Markdown export writes `*Site: X | Hours: 2 | Tags: a, b | Most Meaningful*` under each heading.
 * Read it back only when every part is one we write, so a student's own italic line stays in the body.
 */
function takeMetaLine(lines: string[]): SectionMeta {
  const i = lines.findIndex((l) => l.trim() !== "");
  const m = i >= 0 ? /^\*([^*].*[^*]|[^*])\*$/.exec(lines[i].trim()) : null;
  if (!m) return {};
  const meta: SectionMeta = {};
  for (const part of m[1].split(" | ")) {
    const kv = /^(Site|Hours|Tags):\s*(.*)$/.exec(part.trim());
    if (part.trim() === "Most Meaningful") meta.is_most_meaningful = true;
    else if (kv?.[1] === "Site") meta.experience_label = kv[2];
    else if (kv?.[1] === "Hours" && /^\d+(\.\d+)?$/.test(kv[2])) meta.hours = parseFloat(kv[2]);
    else if (kv?.[1] === "Tags") meta.tags = splitTags(kv[2]);
    else return {};
  }
  lines.splice(i, 1);
  return meta;
}

function sectionDrafts(s: Section, fallback: string, isPreamble: boolean): JournalDraft[] {
  // A preamble that is only a top-level title ("# Clinical journal") is not an entry.
  if (isPreamble && s.lines.every((l) => !l.trim() || /^#\s+\S/.test(l.trim()))) return [];
  const meta = takeMetaLine(s.lines);
  const body = s.lines.join("\n").trim();
  if (!body && !s.title) return [];
  return finishAll({ entry_date: s.date ?? fallback, title: s.title, body, ...meta });
}

/**
 * Split text into one entry per date header line. Text before the first header becomes its own
 * entry (dated defaultDate). No headers at all: the whole text is one entry. Empty input: [].
 */
export function splitByDates(text: string, opts: SplitOptions = {}): JournalDraft[] {
  const ref = opts.ref ?? new Date();
  const fallback = opts.defaultDate ?? todayISO(ref);
  const lines = text.replace(/\r\n?/g, "\n").split("\n");

  const sections: Section[] = [{ date: null, title: "", lines: [] }];
  for (const line of lines) {
    const header = parseHeaderLine(line, ref);
    if (header) sections.push({ date: header.date, title: header.title, lines: [] });
    else sections[sections.length - 1].lines.push(line);
  }

  return sections.flatMap((s, i) => sectionDrafts(s, fallback, i === 0 && sections.length > 1));
}

/** Number of date header lines in the text. */
export function countDateHeaders(text: string, ref: Date = new Date()): number {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((l) => parseHeaderLine(l, ref) !== null).length;
}

/** Split markdown on `#` headings. A heading that is a date sets the entry date. */
export function splitByHeadings(text: string, opts: SplitOptions = {}): JournalDraft[] {
  const ref = opts.ref ?? new Date();
  const fallback = opts.defaultDate ?? todayISO(ref);
  const lines = text.replace(/\r\n?/g, "\n").split("\n");

  const sections: Section[] = [{ date: null, title: "", lines: [] }];
  let inFence = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) inFence = !inFence;
    const m = !inFence ? /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line) : null;
    if (m) {
      const header = parseHeaderLine(line, ref);
      sections.push({ date: header?.date ?? null, title: header ? header.title : m[1], lines: [] });
    } else {
      sections[sections.length - 1].lines.push(line);
    }
  }

  return sections.flatMap((s, i) => sectionDrafts(s, fallback, i === 0 && sections.length > 1));
}

/**
 * Splitter for pasted text, .txt, .md and .docx text: by date headers when there are any, else by
 * markdown headings when there are any, else a single entry.
 */
export function splitDocument(text: string, opts: SplitOptions = {}): JournalDraft[] {
  const ref = opts.ref ?? new Date();
  if (countDateHeaders(text, ref) > 0) return splitByDates(text, opts);
  if (/^#{1,6}\s+\S/m.test(text)) {
    const byHeading = splitByHeadings(text, opts);
    if (byHeading.length > 0) return byHeading;
  }
  return splitByDates(text, opts);
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

export type CsvField = "date" | "title" | "body" | "site" | "hours" | "tags";
export type CsvMapping = Record<CsvField, string | null> & {
  /** Our own export's most_meaningful column; detected automatically, not user-mappable. */
  meaningful?: string | null;
};

const COLUMN_ALIASES: Record<CsvField, string[]> = {
  date: ["date", "entry date", "entry_date", "day", "when"],
  title: ["title", "subject", "heading", "name", "headline"],
  body: ["body", "notes", "note", "reflection", "entry", "text", "description", "content", "journal"],
  site: ["site", "organization", "organisation", "org", "location", "experience", "clinic", "hospital", "place"],
  hours: ["hours", "hrs", "duration", "time"],
  tags: ["tags", "tag", "themes", "competencies", "categories", "category"],
};

/** Match CSV headers to journal fields, case-insensitively. Each header is used at most once. */
export function detectCsvMapping(headers: string[]): CsvMapping {
  const mapping: CsvMapping = { date: null, title: null, body: null, site: null, hours: null, tags: null };
  const used = new Set<string>();
  const norm = (h: string) => h.trim().toLowerCase().replace(/[_-]+/g, " ");
  (Object.keys(COLUMN_ALIASES) as CsvField[]).forEach((field) => {
    for (const alias of COLUMN_ALIASES[field]) {
      const hit = headers.find((h) => !used.has(h) && norm(h) === alias.replace(/_/g, " "));
      if (hit) {
        mapping[field] = hit;
        used.add(hit);
        return;
      }
    }
  });
  const meaningful = headers.find((h) => !used.has(h) && /^most[ _-]?meaningful$/i.test(h.trim()));
  if (meaningful) mapping.meaningful = meaningful;
  return mapping;
}

function splitTags(raw: string): string[] {
  return raw
    .split(/[,;|]/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Parse CSV text into header names and row objects (papaparse). */
export function parseCsvText(text: string): { headers: string[]; rows: Record<string, string>[]; error?: string } {
  const result = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  const headers = (result.meta.fields ?? []).filter((h) => h !== "");
  const fatal = result.errors.find((e) => e.type === "Delimiter" || e.type === "Quotes");
  return { headers, rows: result.data, error: fatal && headers.length === 0 ? fatal.message : undefined };
}

/**
 * Map CSV rows to drafts using a column mapping (see detectCsvMapping). Rows with neither a body
 * nor a title are skipped. A missing or unparseable date falls back to defaultDate.
 */
export function parseCsvRows(
  rows: Record<string, string>[],
  mapping: CsvMapping,
  opts: SplitOptions = {},
): JournalDraft[] {
  const ref = opts.ref ?? new Date();
  const fallback = opts.defaultDate ?? todayISO(ref);
  // Undo the leading ' our CSV export adds to formula-looking cells (=, +, -, @).
  const get = (row: Record<string, string>, col: string | null | undefined) =>
    col ? String(row[col] ?? "").replace(/^'(?=[=+\-@\t\r])/, "").trim() : "";

  const out: JournalDraft[] = [];
  for (const row of rows) {
    const body = get(row, mapping.body);
    const title = get(row, mapping.title);
    if (!body && !title) continue;
    const date = parseDateString(get(row, mapping.date), ref) ?? fallback;
    const hoursRaw = get(row, mapping.hours);
    const hours = hoursRaw && /^\d+(\.\d+)?$/.test(hoursRaw) ? parseFloat(hoursRaw) : null;
    out.push(
      finish({
        entry_date: date,
        title,
        body,
        experience_label: get(row, mapping.site) || null,
        hours,
        tags: splitTags(get(row, mapping.tags)),
        is_most_meaningful: /^(yes|true|1|x)$/i.test(get(row, mapping.meaningful)),
      }),
    );
  }
  return out;
}
