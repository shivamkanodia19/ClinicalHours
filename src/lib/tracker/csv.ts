import Papa from "papaparse";
import { normalizeStatus, type TrackerRow, type TrackerStatus } from "./rows";

export const CSV_HEADERS = [
  "Site",
  "Role",
  "Status",
  "Applied",
  "Deadline",
  "Follow-up",
  "Contact",
  "Contact email",
  "Hours",
  "Notes",
] as const;

/** Neutralize spreadsheet formula injection (=, +, -, @, tab, CR at the start of a cell). */
export function safeCell(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

export function rowsToCsv(rows: TrackerRow[]): string {
  const data = rows.map((r) => [
    safeCell(r.name),
    safeCell(r.role),
    r.status,
    r.appliedOn ?? "",
    r.deadline ?? "",
    r.followUp ?? "",
    safeCell(r.contactName),
    safeCell(r.contactEmail),
    r.hours == null ? "" : String(r.hours),
    safeCell(r.notes),
  ]);
  return Papa.unparse({ fields: [...CSV_HEADERS], data });
}

export interface ImportRow {
  organization_name: string;
  role_title: string | null;
  status: TrackerStatus;
  applied_on: string | null;
  deadline: string | null;
  follow_up_on: string | null;
  contact_name: string | null;
  contact_email: string | null;
  hours: number | null;
  notes: string | null;
  location: string | null;
  website: string | null;
}

export interface ImportResult {
  rows: ImportRow[];
  skipped: number;
  /** True when no recognizable site/name column was found. */
  missingSiteColumn: boolean;
}

const ALIASES: Record<string, string[]> = {
  name: ["site", "name", "organization", "organisation", "clinic", "hospital", "organization name", "site name", "place"],
  role: ["role", "role title", "position", "title"],
  status: ["status", "stage"],
  applied: ["applied", "applied on", "date applied", "applied date"],
  deadline: ["deadline", "due", "due date", "apply by"],
  followUp: ["follow-up", "follow up", "followup", "follow up on", "follow-up date", "reminder"],
  contact: ["contact", "contact name", "supervisor", "person"],
  email: ["contact email", "email", "e-mail"],
  hours: ["hours", "hrs"],
  notes: ["notes", "note", "comments"],
  location: ["location", "city"],
  website: ["website", "url", "link"],
};

const norm = (h: string) => h.trim().toLowerCase().replace(/\s+/g, " ");

/** Accepts YYYY-MM-DD, M/D/YYYY, M/D/YY. Returns null for anything else or impossible dates. */
export function parseDateCell(v: string | undefined): string | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (match) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s))) {
    m = Number(match[1]);
    d = Number(match[2]);
    y = Number(match[3]);
    if (match[3].length === 2) y += 2000;
  } else {
    return null;
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const clip = (v: string | undefined, max: number): string | null => {
  const s = (v ?? "").trim().slice(0, max);
  return s ? s : null;
};

export function parseImport(text: string): ImportResult {
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: norm,
  });
  const fields = parsed.meta.fields ?? [];
  const pick = (key: string): string | undefined => ALIASES[key].find((a) => fields.includes(a));
  const cols = Object.fromEntries(Object.keys(ALIASES).map((k) => [k, pick(k)])) as Record<string, string | undefined>;
  if (!cols.name) return { rows: [], skipped: 0, missingSiteColumn: true };

  const rows: ImportRow[] = [];
  let skipped = 0;
  for (const rec of parsed.data) {
    const get = (k: string) => (cols[k] ? rec[cols[k] as string] : undefined);
    const name = clip(get("name"), 200);
    if (!name) {
      skipped += 1;
      continue;
    }
    const hoursRaw = (get("hours") ?? "").trim();
    const hoursNum = hoursRaw === "" ? NaN : Number(hoursRaw);
    rows.push({
      organization_name: name,
      role_title: clip(get("role"), 200),
      status: normalizeStatus(get("status")),
      applied_on: parseDateCell(get("applied")),
      deadline: parseDateCell(get("deadline")),
      follow_up_on: parseDateCell(get("followUp")),
      contact_name: clip(get("contact"), 200),
      contact_email: clip(get("email"), 320),
      hours: Number.isFinite(hoursNum) && hoursNum >= 0 && hoursNum <= 100000 ? Math.round(hoursNum * 100) / 100 : null,
      notes: clip(get("notes"), 5000),
      location: clip(get("location"), 200),
      website: clip(get("website"), 500),
    });
  }
  return { rows, skipped, missingSiteColumn: false };
}
