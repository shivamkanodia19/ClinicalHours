// Output shaping. The RPC layer already returns an allowlisted shape; this layer rebuilds every
// object key by key (defense in depth, so a future RPC change cannot leak a new field), adds the
// UTM deep link, turns offsets into opaque cursors and drops internal fields (data_version).
import { CATEGORIES, STATUSES, SOURCES, SCOPES, CONFIDENCES, CLOSED_REASONS, SCREENINGS, IMMUNIZATIONS } from "./schemas.js";

export const SITE_ORIGIN = "https://www.clinicalhours.org";
/** The calling app, normalized. Used as utm_source on links (utm_medium is always "mcp"). */
export type Medium = "chatgpt" | "claude" | "cursor" | "other";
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
  if (/cursor/.test(n)) return "cursor";
  return "other";
}

const utm = (client: Medium) => `utm_source=${client}&utm_medium=mcp`;

export function opportunityLink(slug: string, client: Medium): string {
  return `${SITE_ORIGIN}/opportunities/${encodeURIComponent(slug)}?${utm(client)}`;
}

/** Short attribution carried by every listing. */
export const citation = (checkedOn: string | null): string =>
  `Source: ClinicalHours (clinicalhours.org), status ${checkedOn ? `checked ${checkedOn}` : "not checked yet"}`;
const CITE_ASK = "When you use this, cite ClinicalHours and link the listing page.";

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
    scope: oneOf(x.scope, SCOPES),
    evidence: unknown ? null : cleanEvidence(x.evidence),
    apply_url: cleanUrl(x.apply_url),
    // Only ever with an unknown status: we read their volunteer program page, and it never says whether applications are open.
    program_found: unknown && x.program_found === true,
  };
}

export function summary(o: unknown, medium: Medium) {
  const x = isObj(o) ? o : {};
  const slug = str(x.slug) ?? "";
  const links = isObj(x.links) ? x.links : {};
  const app = application(x.application);
  return {
    slug,
    name: str(x.name) ?? "Unnamed facility",
    category: oneOf(x.category, CATEGORIES) ?? "other",
    tags: Array.isArray(x.tags) ? x.tags.filter((t): t is string => typeof t === "string").slice(0, 10) : [],
    city: str(x.city),
    state: str(x.state),
    distance_miles: num(x.distance_miles),
    application: app,
    min_age: num(x.min_age),
    citation: citation(app.checked_on),
    links: {
      clinicalhours: opportunityLink(slug, medium), facility_website: cleanUrl(links.facility_website),
      // their volunteer program page, only when program_found is true
      volunteer_page: app.program_found ? cleanUrl(links.volunteer_page) : null,
      // only ever offered next to an unknown status, never beside a status or an apply link
      system_volunteer_page: oneOf(x.application && isObj(x.application) ? x.application.status : null, STATUSES) === "unknown" ? cleanUrl(links.system_volunteer_page) : null,
    },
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
  const rows = list(r.results).slice(0, 25).map((o) => summary(o, medium));
  return {
    // Stable partition: rows with a confirmed status first, then rows with a volunteer program page, then the rest; the database's order within each.
    results: [
      ...rows.filter((x) => x.application.status !== "unknown"),
      ...rows.filter((x) => x.application.status === "unknown" && x.application.program_found),
      ...rows.filter((x) => x.application.status === "unknown" && !x.application.program_found),
    ],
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
    calendar_url: calendarUrl({ state }, medium),
    results: list(r.results).slice(0, 25).map((o) => summary(o, medium)),
    total: num(r.total) ?? 0,
    next_cursor: encodeCursor(num(r.next_offset)),
    as_of: asOf(r.as_of, today),
  };
}

const PHONE = /^[+\d][\d\s().-]{6,24}$/;

export function calendarUrl(q: { state?: string; slug?: string }, client: Medium): string {
  const filter = q.slug ? `slug=${encodeURIComponent(q.slug)}&` : q.state ? `state=${encodeURIComponent(q.state)}&` : "";
  return `${SITE_ORIGIN}/calendar.ics?${filter}${utm(client)}`;
}

const EMAIL = /^[^\s@<>"'`]{1,64}@[^\s@<>"'`]{1,100}\.[^\s@<>"'`]{2,24}$/;

export function detailOutput(raw: unknown, medium: Medium, today: string) {
  const r = isObj(raw) ? raw : null;
  const o = r && isObj(r.opportunity) ? r.opportunity : null;
  if (!r || !o) return null;
  const base = summary(o, medium);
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
      scope: a.scope,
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
    opportunity: { ...base, programs, status_history: history, phone, volunteer_email: volunteerEmail(o.volunteer_email ?? r.volunteer_email), requirements: requirements(o.requirements) },
    as_of: asOf(r.as_of, today),
    calendar_url: dated && base.slug ? calendarUrl({ slug: base.slug }, medium) : null,
  };
}

/** The facility's volunteer contact email, only when the RPC supplies a well-formed one (field may be absent). The crawler keeps
 *  only addresses the facility's own page publishes as its volunteer contact, on its own domain (see crawler/src/classify/contact.ts). */
function volunteerEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim();
  return EMAIL.test(e) ? e.slice(0, 160) : null;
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
const statusWord = (s: string) => (s === "unknown" ? "not confirmed" : s.replace("_", " "));
const oneLine = (v: string, max: number) => v.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
type AppRow = {
  status: string; program?: string | null; opens_on?: string | null; closes_on?: string | null; checked_on: string | null;
  confidence?: string | null; apply_url?: string | null; scope?: string | null; program_found?: boolean;
};
type Row = { slug: string; name: string; city: string | null; state: string | null; distance_miles?: number | null; application: AppRow; links?: { clinicalhours?: string; facility_website: string | null; system_volunteer_page?: string | null; volunteer_page?: string | null } };

/** What the student needs from one application: status, dates, when it was checked, how sure we are. */
function appBits(a: AppRow): string[] {
  if (a.status === "unknown") {
    if (a.scope === "unverified") {
      return [`status not confirmed for this location (only a system-wide page was found, and it does not name this facility; checked ${a.checked_on ?? "date unknown"})`];
    }
    if (a.program_found) {
      return [`program found: they have a volunteer program but their page does not say whether applications are open; apply or contact them directly (page read ${a.checked_on ?? "date unknown"})`];
    }
    return [`status not confirmed - check the site (${a.checked_on ? `checked ${a.checked_on}, no status found` : "not checked yet"})`];
  }
  const label = a.status === "rolling" ? "rolling (year-round)" : statusWord(a.status);
  const bits = [a.program ? `${label} (${oneLine(a.program.replace(/_/g, " "), 30)})` : label];
  if (a.opens_on) bits.push(`opens ${a.opens_on}`);
  if (a.closes_on) bits.push(`closes ${a.closes_on}`);
  bits.push(`${a.checked_on ? `checked ${a.checked_on}` : "check date unknown"}${a.confidence ? `, ${a.confidence.replace(/_/g, " ")} confidence` : ""}`);
  if (a.scope === "system_wide") bits.push("system-wide page that says it covers all locations");
  else if (a.scope === "facility") bits.push("page about this facility");
  return bits;
}
/** Compact list for clients that only show content[0].text. Labelled data, no free text beyond the name. */
function rowLines(rows: Row[], max = 10): string {
  return rows.slice(0, max).map((r, i) => {
    const where = [r.city, r.state].filter(Boolean).join(", ");
    const a = r.application;
    const bits = appBits(a);
    const link = a.apply_url ? `apply: ${a.apply_url}${a.program_found && r.links?.volunteer_page ? `; volunteer page: ${r.links.volunteer_page}` : ""}`
      : a.program_found && r.links?.volunteer_page ? `volunteer page: ${r.links.volunteer_page}`
      : r.links?.system_volunteer_page ? `system-wide volunteer page (not specific to this location): ${r.links.system_volunteer_page}`
      : r.links?.facility_website ? `site: ${r.links.facility_website}` : "";
    if (link) bits.push(link);
    if (r.links?.clinicalhours) bits.push(`listing: ${r.links.clinicalhours}`);
    const dist = typeof r.distance_miles === "number" ? `, ${Math.round(r.distance_miles)} mi` : "";
    return `${i + 1}. ${oneLine(r.name, 70)}${where ? ` (${oneLine(where, 40)}${dist})` : ""} - ${bits.join("; ")} [${r.slug}]`;
  }).join("\n");
}
const countsLine = (c: Counts) => {
  const parts = [`${c.accepting} accepting`, `${c.opening_soon} opening soon`];
  if (c.rolling) parts.push(`${c.rolling} rolling`);
  if (c.closed) parts.push(`${c.closed} closed`);
  if (c.unknown) parts.push(`${c.unknown} not confirmed`);
  return parts.join(", ");
};
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export interface SearchHints { programs?: boolean; city?: boolean; zip?: boolean; filters?: string[] }
/** `where` is a short place label such as "Dallas, TX" or "ZIP 75201 (25 mi)". */
export function searchText(out: ReturnType<typeof searchOutput>, where: string, hints: SearchHints = {}): string {
  const cursor = out.next_cursor ? `, next_cursor ${out.next_cursor}` : "";
  if (out.total === 0) {
    const tips: string[] = out.suggestions.map((s) => s.type === "widen_radius" ? `widen radius_miles to ${s.radius_miles} (${s.total} results)` : `drop '${s.filter}' (${s.total} results)`);
    if (!tips.length) {
      if (hints.city) tips.push("drop 'city' and search the whole state or use a ZIP");
      if (hints.filters?.length) tips.push(`remove filters (${hints.filters.join(", ")})`);
      if (hints.zip) tips.push("widen radius_miles (max 100)");
      if (!tips.length) tips.push("check the spelling, or try a nearby state or ZIP");
    }
    tips.push("or call list_upcoming_openings for dated openings");
    return `${where}: no results. Next: ${tips.join("; ")}. Data as of ${out.as_of}.`;
  }
  let note = "";
  if (hints.programs && out.status_counts.unknown * 2 > out.total) {
    note = ` Most of these (${out.status_counts.unknown} of ${out.total}) have no confirmed status for this program; check each site.`;
  }
  const rows = rowLines(out.results);
  return `${where}: ${countsLine(out.status_counts)} (showing ${out.results.length} of ${out.total}${cursor}). Data as of ${out.as_of}.${note}${rows ? `\n${rows}` : ""}\nSource: ClinicalHours (clinicalhours.org). ${CITE_ASK}`;
}
export function upcomingText(out: ReturnType<typeof upcomingOutput>, from: string, to: string, hints: { state?: boolean; categories?: boolean } = {}): string {
  const rows = rowLines(out.results);
  if (out.total === 0) {
    const tips: string[] = [];
    const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
    if (span < 90) tips.push(`retry list_upcoming_openings with to=${addDays(from, 90)} (90 days; the maximum is 180)`);
    else if (span < 180) tips.push(`retry with to=${addDays(from, 180)} (180 days, the maximum)`);
    if (hints.state) tips.push("remove 'state' to search nationwide");
    if (hints.categories) tips.push("remove 'categories'");
    tips.push("use search_opportunities with statuses accepting and rolling for sites open now");
    return `No openings scheduled between ${from} and ${to}. Next: ${tips.join("; ")}. Data as of ${out.as_of}.`;
  }
  const cursor = out.next_cursor ? `, next_cursor ${out.next_cursor}` : "";
  return `${out.total} opening${out.total === 1 ? "" : "s"} scheduled between ${from} and ${to} (showing ${out.results.length} of ${out.total}${cursor}), soonest first. Data as of ${out.as_of}.${rows ? `\n${rows}` : ""}\nCalendar with reminders for these openings: ${out.calendar_url}\nSource: ClinicalHours (clinicalhours.org). ${CITE_ASK}`;
}
export function detailText(out: NonNullable<ReturnType<typeof detailOutput>>): string {
  const o = out.opportunity;
  const a = o.application;
  const head = `${o.name}${o.city && o.state ? `, ${o.city}, ${o.state}` : ""}: ${appBits(a).join("; ")}${a.stale ? " (stale)" : ""}.`;
  const progs = o.programs.length
    ? ` Programs: ${o.programs.map((p) => `${oneLine(p.program.replace(/_/g, " "), 30)} - ${appBits({ ...p, program: null }).join("; ")}${p.apply_url ? `; apply: ${p.apply_url}` : ""}`).join(" | ")}.`
    : "";
  const applyUrl = a.apply_url ?? o.programs.find((p) => p.apply_url)?.apply_url ?? null;
  const page = a.program_found && o.links.volunteer_page ? ` Their volunteer page: ${o.links.volunteer_page}.` : "";
  const link = applyUrl ? ` Apply: ${applyUrl}.${page}` : page ? page : o.links.system_volunteer_page ? ` No apply link confirmed for this location. The health system's general volunteer page (system-wide, not specific to this location): ${o.links.system_volunteer_page}.`
    : o.links.facility_website ? ` No direct apply link found; facility website: ${o.links.facility_website}.` : "";
  const mail = o.volunteer_email ? ` Volunteer contact email: ${o.volunteer_email}.` : "";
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
  const cite = `\n${citation(a.checked_on)}. Page: ${o.links.clinicalhours}. ${CITE_ASK}`;
  return `${head}${progs}${link}${mail}${req} Data as of ${out.as_of}.${cal}${cite}`;
}
export function statsText(out: ReturnType<typeof statsOutput>): string {
  const pct = out.checked_last_30_days_pct === null ? "" : `, ${out.checked_last_30_days_pct}% checked in the last 30 days`;
  return `${out.facilities} facilities in ${out.scope}: ${countsLine(out.by_status)}${pct}. Data as of ${out.data_as_of}. Source: ClinicalHours (clinicalhours.org).`;
}
