/** Pure export formatters for the journal: CSV, Markdown, AMCAS text, print HTML. */
import Papa from "papaparse";
import { formatDisplayDate } from "./dates";
import { AMCAS_LIMIT, AMCAS_MEANINGFUL_LIMIT, type ExportableEntry } from "./types";

export const NO_EXPERIENCE_LABEL = "General";

function byDateAsc<T extends ExportableEntry>(entries: T[]): T[] {
  return [...entries].sort((a, b) => a.entry_date.localeCompare(b.entry_date));
}

/** CSV with the same columns the importer understands. Formula-looking cells are escaped. */
export function toCsv(entries: ExportableEntry[]): string {
  const rows = byDateAsc(entries).map((e) => ({
    date: e.entry_date,
    title: e.title ?? "",
    body: e.body,
    site: e.experience_label ?? "",
    hours: e.hours ?? "",
    tags: e.tags.join("; "),
    most_meaningful: e.is_most_meaningful ? "yes" : "",
  }));
  return Papa.unparse(
    { fields: ["date", "title", "body", "site", "hours", "tags", "most_meaningful"], data: rows },
    { escapeFormulae: true, newline: "\r\n" },
  );
}

/** Markdown for Notion / Obsidian: one `##` section per entry, oldest first. */
export function toMarkdown(entries: ExportableEntry[]): string {
  const parts: string[] = ["# Clinical journal", ""];
  for (const e of byDateAsc(entries)) {
    const heading = e.title?.trim() ? `${e.entry_date} - ${e.title.trim()}` : e.entry_date;
    parts.push(`## ${heading}`);
    const meta: string[] = [];
    if (e.experience_label) meta.push(`Site: ${e.experience_label}`);
    if (e.hours != null) meta.push(`Hours: ${e.hours}`);
    if (e.tags.length) meta.push(`Tags: ${e.tags.join(", ")}`);
    if (e.is_most_meaningful) meta.push("Most Meaningful");
    if (meta.length) parts.push(`*${meta.join(" | ")}*`);
    parts.push("", e.body.trim(), "");
  }
  return parts.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

/** Collapse all whitespace (AMCAS text boxes are single-paragraph friendly). */
export function collapseWhitespace(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function amcasLimitFor(isMostMeaningful: boolean): number {
  return isMostMeaningful ? AMCAS_MEANINGFUL_LIMIT : AMCAS_LIMIT;
}

/** AMCAS-style character count (whitespace collapsed). */
export function amcasCharCount(body: string): number {
  return collapseWhitespace(body).length;
}

/**
 * Trim text to a limit, cutting at a sentence end or word boundary where possible so we do not
 * leave a dangling half word. Returns the trimmed text.
 */
export function trimToLimit(text: string, limit: number): string {
  const s = collapseWhitespace(text);
  if (s.length <= limit) return s;
  const cut = s.slice(0, limit);
  const sentenceEnd = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  if (sentenceEnd > limit * 0.6) return cut.slice(0, sentenceEnd + 1);
  const space = cut.lastIndexOf(" ");
  return (space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd();
}

export interface AmcasGroup {
  label: string;
  entries: ExportableEntry[];
}

/** Group by experience/site (first appearance order by earliest entry), entries oldest first. */
export function groupByExperience(entries: ExportableEntry[]): AmcasGroup[] {
  const map = new Map<string, AmcasGroup>();
  for (const e of byDateAsc(entries)) {
    const label = e.experience_label?.trim() || NO_EXPERIENCE_LABEL;
    const key = label.toLowerCase();
    const g = map.get(key) ?? { label, entries: [] };
    g.entries.push(e);
    map.set(key, g);
  }
  return [...map.values()];
}

/**
 * Plain text for pasting into AMCAS: grouped by experience, each entry trimmed to 700 characters
 * (1325 for Most Meaningful) with its character count.
 */
export function toAmcasText(entries: ExportableEntry[]): string {
  const blocks: string[] = [];
  for (const group of groupByExperience(entries)) {
    const lines: string[] = [`=== ${group.label} ===`];
    for (const e of group.entries) {
      const limit = amcasLimitFor(e.is_most_meaningful);
      const original = amcasCharCount(e.body);
      const text = trimToLimit(e.body, limit);
      const tag = e.is_most_meaningful ? " [Most Meaningful]" : "";
      const title = e.title?.trim() ? ` ${e.title.trim()}` : "";
      const note = original > limit ? `, trimmed from ${original}` : "";
      lines.push("", `[${e.entry_date}]${title}${tag} (${text.length}/${limit} chars${note})`, text);
    }
    blocks.push(lines.join("\n"));
  }
  return blocks.join("\n\n") + (blocks.length ? "\n" : "");
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Standalone HTML document with a print stylesheet, for Print / Save as PDF. */
export function toPrintHtml(entries: ExportableEntry[]): string {
  const items = byDateAsc(entries)
    .map((e) => {
      const meta: string[] = [];
      if (e.experience_label) meta.push(escapeHtml(e.experience_label));
      if (e.hours != null) meta.push(`${e.hours} h`);
      if (e.tags.length) meta.push(e.tags.map(escapeHtml).join(", "));
      if (e.is_most_meaningful) meta.push("Most Meaningful");
      const body = escapeHtml(e.body.trim()).replace(/\n/g, "<br>");
      return `<article><h2>${escapeHtml(formatDisplayDate(e.entry_date))}${e.title?.trim() ? ` &ndash; ${escapeHtml(e.title.trim())}` : ""}</h2>${
        meta.length ? `<p class="meta">${meta.join(" &middot; ")}</p>` : ""
      }<p>${body}</p></article>`;
    })
    .join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Clinical journal</title><style>
@page{margin:18mm}
body{font:11pt/1.5 Georgia,serif;color:#111;max-width:42rem;margin:0 auto;padding:1rem}
h1{font-size:18pt;margin:0 0 .5rem}
h2{font-size:12pt;margin:0 0 .15rem}
article{break-inside:avoid;margin:0 0 1rem}
.meta{color:#555;font-size:9.5pt;margin:0 0 .25rem}
p{margin:0}
</style></head><body><h1>Clinical journal</h1>${items}</body></html>`;
}
