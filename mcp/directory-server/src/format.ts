// Output shaping. The RPC layer already returns an allowlisted shape; this layer rebuilds every
// object key by key (defense in depth, so a future RPC change cannot leak a new field), adds the
// UTM deep link, turns offsets into opaque cursors and drops internal fields (data_version).
import { CATEGORIES, STATUSES, SOURCES, CONFIDENCES, CLOSED_REASONS, SCREENINGS, IMMUNIZATIONS } from "./schemas.js";

export const SITE_ORIGIN = "https://www.clinicalhours.org";
export type Medium = "chatgpt" | "claude" | "other";
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | null => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : null);
const isoDate = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

const INJECTION = /\b(ignore|disregard|forget|override)\b.{0,40}\b(instructions?|prompts?|rules|above|previous|prior)\b|system prompt|you are (an|the|a) |\bas an ai\b|<\||\b(assistant|system|user)\b\s*:|\b(call|invoke|use) the \w+ tool\b|\bnew instructions?\b|\bdo not (tell|mention|reveal)\b/i;
// eslint-disable-next-line no-control-regex
const CONTROL = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]", "g");

export function cleanEvidence(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(CONTROL, " ").replace(/[<>`]/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!t || INJECTION.test(t)) return null;
  return t;
}

export function cleanUrl(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 500) return null;
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function mediumFromClient(name: string | undefined | null, userAgent?: string | null): Medium {
  const n = `${name ?? ""} ${userAgent ?? ""}`.toLowerCase();
  if (/chatgpt|openai/.test(n)) return "chatgpt";
  if (/claude|anthropic/.test(n)) return "claude";
  return "other";
}

export function opportunityLink(slug: string, medium: Medium, tool: string): string {
  const q = new URLSearchParams({ utm_source: "mcp", utm_medium: medium, utm_campaign: tool });
  return `${SITE_ORIGIN}/opportunities/${encodeURIComponent(slug)}?${q.toString()}`;
}

export function encodeCursor(offset: number | null | undefined): string | null {
  if (typeof offset !== "number" || !Number.isInteger(offset) || offset <= 0) return null;
  return Buffer.from(JSON.stringify({ o: offset }), "utf8").toString("base64url");
}

/** Returns the offset (clamped to 0..100) or null when the cursor is not one we issued. */
export function decodeCursor(cursor: string | undefined): number | null | "invalid" {
  if (cursor === undefined) return null;
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(cursor)) return "invalid";
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!isObj(parsed) || Object.keys(parsed).length !== 1) return "invalid";
    const o = parsed.o;
    if (typeof o !== "number" || !Number.isInteger(o) || o < 0) return "invalid";
    return Math.min(o, 100);
  } catch {
    return "invalid";
  }
}

function application(a: unknown) {
  const x = isObj(a) ? a : {};
  const status = oneOf(x.status, STATUSES) ?? "unknown";
  const unknown = status === "unknown";
  return {
    status,
    program: str(x.program),
    opens_on: unknown ? null : isoDate(x.opens_on),
    closes_on: unknown ? null : isoDate(x.closes_on),
    closed_reason: oneOf(x.closed_reason, CLOSED_REASONS),
    checked_on: isoDate(x.checked_on),
    stale: x.stale === true,
    confidence: oneOf(x.confidence, CONFIDENCES),
    source: oneOf(x.source, SOURCES),
    evidence: unknown ? null : cleanEvidence(x.evidence),
    apply_url: cleanUrl(x.apply_url),
  };
}

export function summary(o: unknown, medium: Medium, tool: string) {
  const x = isObj(o) ? o : {};
  const slug = str(x.slug) ?? "";
  const links = isObj(x.links) ? x.links : {};
  return {
    slug,
    name: str(x.name) ?? "Unnamed facility",
    category: oneOf(x.category, CATEGORIES) ?? "other",
    tags: Array.isArray(x.tags) ? x.tags.filter((t): t is string => typeof t === "string").slice(0, 10) : [],
    city: str(x.city),
    state: str(x.state),
    distance_miles: num(x.distance_miles),
    application: application(x.application),
    min_age: num(x.min_age),
    links: { clinicalhours: opportunityLink(slug, medium, tool), facility_website: cleanUrl(links.facility_website) },
  };
}

const zeroCounts = () => Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<(typeof STATUSES)[number], number>;
function counts(c: unknown) {
  const out = zeroCounts();
  if (isObj(c)) for (const s of STATUSES) out[s] = num(c[s]) ?? 0;
  return out;
}
const asOf = (v: unknown, fallback: string) => isoDate(v) ?? fallback;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function searchOutput(raw: unknown, medium: Medium, today: string) {
  const r = isObj(raw) ? raw : {};
  return {
    results: list(r.results).slice(0, 25).map((o) => summary(o, medium, "search_opportunities")),
    total: num(r.total) ?? 0,
    next_cursor: encodeCursor(num(r.next_offset)),
    as_of: asOf(r.as_of, today),
    status_counts: counts(r.status_counts),
    suggestions: list(r.suggestions).slice(0, 6).flatMap((s) => {
      if (!isObj(s)) return [];
      const type = s.type === "widen_radius" || s.type === "drop_filter" ? s.type : null;
      if (!type) return [];
      return [{
        type,
        ...(num(s.radius_miles) !== null ? { radius_miles: num(s.radius_miles) as number } : {}),
        ...(str(s.filter) !== null ? { filter: (str(s.filter) as string).slice(0, 30) } : {}),
        total: num(s.total) ?? 0,
      }];
    }),
  };
}

export function upcomingOutput(raw: unknown, medium: Medium, today: string, state?: string) {
  const r = isObj(raw) ? raw : {};
  return {
    calendar_url: calendarUrl({ state }),
    results: list(r.results).slice(0, 25).map((o) => summary(o, medium, "list_upcoming_openings")),
    total: num(r.total) ?? 0,
    next_cursor: encodeCursor(num(r.next_offset)),
    as_of: asOf(r.as_of, today),
  };
}

const PHONE = /^[+\d][\d\s().-]{6,24}$/;

/** Returns null when the RPC found no such facility. */
export function calendarUrl(q: { state?: string; slug?: string }): string {
  return `${SITE_ORIGIN}/calendar.ics${q.slug ? `?slug=${encodeURIComponent(q.slug)}` : q.state ? `?state=${encodeURIComponent(q.state)}` : ""}`;
}

export function detailOutput(raw: unknown, medium: Medium, today: string) {
  const r = isObj(raw) ? raw : null;
  const o = r && isObj(r.opportunity) ? r.opportunity : null;
  if (!r || !o) return null;
  const base = summary(o, medium, "get_opportunity");
  const programs = list(o.programs).slice(0, 8).flatMap((p) => {
    if (!isObj(p)) return [];
    const a = application({ ...p, stale: false });
    const unknown = a.status === "unknown";
    return [{
      program: str(p.program) ?? "other",
      status: a.status,
      opens_on: a.opens_on,
      closes_on: a.closes_on,
      checked_on: a.checked_on,
      confidence: a.confidence,
      source: a.source,
      evidence: unknown ? null : a.evidence,
      apply_url: a.apply_url,
      source_url: cleanUrl(p.source_url),
    }];
  });
  const history = list(o.status_history).slice(0, 6).flatMap((h) => {
    if (!isObj(h)) return [];
    const date = isoDate(h.date);
    const status = oneOf(h.status, STATUSES);
    return date && status ? [{ date, status }] : [];
  });
  const phone = typeof o.phone === "string" && PHONE.test(o.phone.trim()) ? o.phone.trim() : null;
  const dated = programs.some((p) => (p.status === "opening_soon" && p.opens_on && p.opens_on >= today)
    || ((p.status === "accepting" || p.status === "opening_soon") && p.closes_on && p.closes_on >= today));
  return {
    opportunity: { ...base, programs, status_history: history, phone, requirements: requirements(o.requirements) },
    as_of: asOf(r.as_of, today),
    calendar_url: dated && base.slug ? calendarUrl({ slug: base.slug }) : null,
  };
}

function requirements(v: unknown) {
  if (!isObj(v)) return null;
  const ints = (x: unknown, lo: number, hi: number) => (typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi ? x : null);
  const enums = <T extends string>(x: unknown, allowed: readonly T[]) => [...new Set(list(x).flatMap((e) => oneOf(e, allowed) ?? []))];
  const out = {
    ages: [...new Set(list(v.ages).flatMap((a) => ints(a, 10, 25) ?? []))].sort((a, b) => a - b),
    hours: cleanEvidence(v.hours),
    shift: cleanEvidence(v.shift),
    references: ints(v.references, 1, 9),
    screening: enums(v.screening, SCREENINGS),
    immunizations: enums(v.immunizations, IMMUNIZATIONS),
    fee: cleanEvidence(v.fee),
    checked_on: isoDate(v.checked_on),
    source_url: cleanUrl(v.source_url),
  };
  const empty = !out.ages.length && !out.hours && !out.shift && out.references === null && !out.screening.length && !out.immunizations.length && !out.fee;
  return empty ? null : out;
}

export function statsOutput(raw: unknown, today: string) {
  const r = isObj(raw) ? raw : {};
  const byCat: Record<string, number> = {};
  if (isObj(r.by_category)) for (const c of CATEGORIES) if (num(r.by_category[c]) !== null) byCat[c] = r.by_category[c] as number;
  return {
    scope: str(r.scope) ?? "US",
    facilities: num(r.facilities) ?? 0,
    by_category: byCat,
    by_status: counts(r.by_status),
    checked_last_30_days_pct: num(r.checked_last_30_days_pct),
    data_as_of: asOf(r.data_as_of, today),
    status_method: "Automated checks of facility websites, plus partner-reported positions.",
  };
}

export const versionOf = (raw: unknown): string => (isObj(raw) && typeof raw.data_version === "string" ? raw.data_version : "");
export const asOfOf = (raw: unknown): string => (isObj(raw) ? (isoDate(raw.as_of) ?? isoDate(raw.data_as_of) ?? "") : "");

// ---- one-line summaries for content[0].text ----
type Counts = Record<(typeof STATUSES)[number], number>;
const countsText = (c: Counts) => {
  const parts = STATUSES.filter((s) => c[s] > 0).map((s) => `${c[s]} ${s.replace("_", " ")}`);
  return parts.length ? ` (${parts.join(", ")})` : "";
};
const oneLine = (v: string, max: number) => v.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
type Row = { slug: string; name: string; city: string | null; state: string | null; application: { status: string; checked_on: string | null } };
/** Compact list for clients that only show content[0].text. Labelled data, no free text beyond the name. */
function rowLines(rows: Row[], max = 10): string {
  return rows.slice(0, max).map((r, i) => {
    const where = [r.city, r.state].filter(Boolean).join(", ");
    const a = r.application;
    return `${i + 1}. ${oneLine(r.name, 70)}${where ? ` (${oneLine(where, 40)})` : ""} - ${a.status.replace("_", " ")}${a.checked_on ? `, checked ${a.checked_on}` : ""} [${r.slug}]`;
  }).join("\n");
}
export function searchText(out: ReturnType<typeof searchOutput>, where: string): string {
  const base = out.total === 0 ? `No results${where}.` : `${out.total} result${out.total === 1 ? "" : "s"}${where}${countsText(out.status_counts)}.`;
  const rows = rowLines(out.results);
  return `${base} Data as of ${out.as_of}.${rows ? `\n${rows}` : ""}`;
}
export function upcomingText(out: ReturnType<typeof upcomingOutput>, from: string, to: string): string {
  const rows = rowLines(out.results);
  return `${out.total === 0 ? "No openings" : `${out.total} opening${out.total === 1 ? "" : "s"}`} scheduled between ${from} and ${to}. Data as of ${out.as_of}.${rows ? `\n${rows}` : ""}${out.total ? `\nCalendar with reminders for these openings: ${out.calendar_url}` : ""}`;
}
export function detailText(out: NonNullable<ReturnType<typeof detailOutput>>): string {
  const o = out.opportunity;
  const a = o.application;
  const bits = [`${o.name}${o.city && o.state ? `, ${o.city}, ${o.state}` : ""}: application status ${a.status.replace("_", " ")}`];
  if (a.checked_on) bits.push(`checked ${a.checked_on}${a.stale ? " (stale)" : ""}`);
  else bits.push("never checked");
  const q = o.requirements;
  let req = "";
  if (q) {
    const parts = [
      q.ages.length ? `age ${q.ages.join(" or ")}+` : "",
      q.hours ?? "", q.shift ?? "",
      q.references ? `${q.references} reference${q.references > 1 ? "s" : ""}` : "",
      ...q.screening.map((s) => s.replace(/_/g, " ")),
      q.immunizations.length ? `immunizations: ${q.immunizations.map((s) => s.replace(/_/g, " ")).join(", ")}` : "",
      q.fee ?? "",
    ].filter(Boolean);
    req = ` Requirements stated on its page${q.checked_on ? ` (checked ${q.checked_on})` : ""}: ${parts.join("; ")}.`;
  }
  const cal = out.calendar_url ? ` Calendar with reminders for its dates: ${out.calendar_url}` : "";
  return `${bits.join(", ")}.${req} Data as of ${out.as_of}.${cal}`;
}
export function statsText(out: ReturnType<typeof statsOutput>): string {
  const pct = out.checked_last_30_days_pct === null ? "" : `, ${out.checked_last_30_days_pct}% checked in the last 30 days`;
  return `${out.facilities} facilities in ${out.scope}${countsText(out.by_status)}${pct}. Data as of ${out.data_as_of}.`;
}
