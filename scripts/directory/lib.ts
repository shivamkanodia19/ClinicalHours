// Shared helpers for the directory taxonomy scripts. Pure functions only (plus a tiny SQL runner).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import Papa from "papaparse";

export const REPO = path.resolve(new URL("../..", import.meta.url).pathname);
export const SRC = path.join(REPO, ".data-src");
export const PROJECT_REF = "txtzthvqbmcfciujrbpk";

export const STATE_CODES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","DC","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD",
  "MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD",
  "TN","TX","UT","VT","VA","WA","WV","WI","WY","PR","GU","VI",
] as const;
export const STATE_SET = new Set<string>(STATE_CODES);

export const STATE_NAMES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT",
  delaware: "DE", "district of columbia": "DC", "washington dc": "DC", "washington d.c.": "DC", florida: "FL",
  georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY",
  louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH",
  "new jersey": "NJ", "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND",
  ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC",
  "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT", virginia: "VA", washington: "WA",
  "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "puerto rico": "PR", guam: "GU", "virgin islands": "VI",
  "u.s. virgin islands": "VI", "us virgin islands": "VI",
};

export function readCsv(file: string): Record<string, string>[] {
  const text = readFileSync(file, "utf8").replace(/^﻿/, "");
  const res = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true });
  return res.data.map((row) => {
    const o: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) o[k.trim()] = typeof v === "string" ? v.trim() : v;
    return o;
  });
}

// ---------------------------------------------------------------------------------- SQL runner
export function sql<T = Record<string, unknown>>(query: string): T[] {
  const out = execFileSync(
    "supabase",
    ["db", "query", "--linked", "--project-ref", PROJECT_REF, query],
    { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] },
  );
  return (JSON.parse(out).rows ?? []) as T[];
}
export function sqlFile(file: string): void {
  execFileSync("supabase", ["db", "query", "--linked", "--project-ref", PROJECT_REF, "-f", file], {
    encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"],
  });
}

// ---------------------------------------------------------------------------------- geo
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0088, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

// ---------------------------------------------------------------------------------- names
const ABBREV: Record<string, string> = {
  st: "saint", mt: "mount", ft: "fort", ctr: "center", cntr: "center", med: "medical", hosp: "hospital",
  univ: "university", cmty: "community", comm: "community", hlth: "health", hlthcare: "healthcare",
  mem: "memorial", reg: "regional", rgnl: "regional", inst: "institute", assoc: "associates", ctrs: "centers",
  intl: "international", hlthsys: "healthsystem", n: "north", s: "south", e: "east", w: "west",
};
const STOP = new Set(["the", "of", "inc", "llc", "corp", "corporation", "company", "co", "ltd", "lp", "llp", "pllc", "pc", "dba", "at", "and", "a", "an", "in", "for"]);
// Words that do not identify one facility among many.
const GENERIC = new Set([
  "hospital", "hospitals", "medical", "center", "centers", "health", "healthcare", "clinic", "clinics", "system",
  "systems", "campus", "regional", "community", "services", "care", "network", "group", "associates", "main",
  "inpatient", "outpatient", "unit", "facility", "department", "dept", "general", "district", "county", "city",
]);

export function nameTokens(raw: string): string[] {
  const s = raw
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const out: string[] = [];
  for (const t of s.split(" ")) {
    if (!t) continue;
    const e = ABBREV[t] ?? t;
    if (STOP.has(e)) continue;
    out.push(e);
  }
  return out;
}
export function normName(raw: string): string { return nameTokens(raw).join(" "); }
export function distinctive(tokens: string[]): Set<string> {
  const d = new Set(tokens.filter((t) => !GENERIC.has(t)));
  return d;
}
export function normCity(raw: string | null | undefined): string {
  if (!raw) return "";
  return nameTokens(raw).join(" ");
}

/**
 * 0..1 name similarity. 1 only for identical normalized names. City words (cityToks) are ignored when judging
 * distinctive overlap, so "Kaiser San Diego" never matches "San Diego Family Health" on the city alone.
 */
export function nameScore(a: string[], b: string[], cityToks?: Set<string>): number {
  if (!a.length || !b.length) return 0;
  if (a.join(" ") === b.join(" ")) return 1;
  const a2 = cityToks ? a.filter((t) => !cityToks.has(t)) : a;
  const b2 = cityToks ? b.filter((t) => !cityToks.has(t)) : b;
  const da = distinctive(a2), db = distinctive(b2);
  if (da.size === 0 || db.size === 0) return cityToks ? 0 : jaccard(new Set(a), new Set(b)) * 0.9;
  const j = jaccard(da, db);
  const inter = [...da].filter((t) => db.has(t)).length;
  const subset = inter === Math.min(da.size, db.size);
  if (subset && Math.min(da.size, db.size) >= 2) return Math.max(j, 0.85);
  if (subset && da.size === db.size) return Math.max(j, jaccard(new Set(a2), new Set(b2)));
  return j;
}
function jaccard<T>(a: Set<T>, b: Set<T>): number {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const uni = a.size + b.size - inter;
  return uni === 0 ? 0 : inter / uni;
}

// ---------------------------------------------------------------------------------- hosts
export function normalizeHost(url: string | null | undefined): string | null {
  if (!url) return null;
  let s = url.trim().replace(/[‎‏]/g, "").replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, "");
  s = s.split(/[/?#:]/)[0].toLowerCase().replace(/^www[0-9]?\./, "");
  return s || null;
}

// Hosts where the registrable domain does NOT identify one organisation. system_key = the full host.
const SHARED_PLATFORMS = new Set([
  "facebook.com", "google.com", "sites.google.com", "wixsite.com", "wix.com", "squarespace.com", "weebly.com",
  "godaddysites.com", "business.site", "linktr.ee", "linkedin.com", "instagram.com", "yelp.com", "blogspot.com",
  "wordpress.com", "webflow.io", "carrd.co", "square.site", "mybluehost.me", "jimdosite.com", "myshopify.com",
]);
// Government suffixes where each subdomain is a separate facility/program.
const PER_HOST_SUFFIXES = ["va.gov", "health.mil", "nih.gov", "ihs.gov", "mil", "state.us"];
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "gov", "edu", "ac"]);

/** Registrable-domain heuristic (no network). The crawler may refine this by resolving redirects. */
export function systemKey(host: string | null): string | null {
  if (!host) return null;
  if (!/^[a-z0-9.-]+$/.test(host) || !host.includes(".")) return null;
  const labels = host.split(".");
  if (PER_HOST_SUFFIXES.some((s) => host === s || host.endsWith("." + s))) return host;
  let n = 2;
  const tld = labels[labels.length - 1];
  if (tld === "us" && labels.length >= 3 && labels[labels.length - 2].length === 2) n = 3; // e.g. foo.tx.us
  else if (tld.length === 2 && labels.length >= 3 && SECOND_LEVEL.has(labels[labels.length - 2])) n = 3; // foo.co.uk
  const key = labels.slice(-n).join(".");
  if (SHARED_PLATFORMS.has(key)) return host;
  return key;
}

// ---------------------------------------------------------------------------------- state / city parse
const JUNK_LOCATION = /^(batch\b|.*\bhospitals?$|(west|east|north|south|middle|central)\s+(coast|region)|.*\bregion\b|.*\bcsv\b|us|usa|united states)/i;

export interface ParsedLocation { city: string | null; state: string | null; junk: boolean; ambiguousState?: string }
export function parseLocation(location: string | null | undefined): ParsedLocation {
  const raw = (location ?? "").trim();
  if (!raw) return { city: null, state: null, junk: false };
  if (JUNK_LOCATION.test(raw)) return { city: null, state: null, junk: true };
  const m = raw.match(/^(.*?),\s*([^,]+?)\s*$/);
  if (m) {
    const tail = m[2].trim();
    const up = tail.toUpperCase().replace(/\./g, "");
    let st: string | null = null;
    if (/^[A-Z]{2}$/.test(up) && STATE_SET.has(up)) st = up;
    else if (STATE_NAMES[tail.toLowerCase()]) st = STATE_NAMES[tail.toLowerCase()];
    if (st) return { city: cleanCity(m[1]), state: st, junk: false };
    // "City, US" / "City, Country": city is usable, state unknown
    if (/^(us|usa|united states)$/i.test(tail)) return { city: cleanCity(m[1]), state: null, junk: true };
    return { city: cleanCity(m[1]), state: null, junk: true };
  }
  // single token: a city name, or a full state name
  // "Washington", "Nevada", "Indiana": a city or a state name; the caller disambiguates with coordinates.
  if (STATE_NAMES[raw.toLowerCase()]) return { city: cleanCity(raw), state: null, junk: false, ambiguousState: STATE_NAMES[raw.toLowerCase()] };
  return { city: cleanCity(raw), state: null, junk: false };
}
function cleanCity(s: string): string | null {
  const t = s.replace(/\s+/g, " ").trim();
  if (!t || t.length > 60 || /\d/.test(t)) return null;
  return t;
}

export function title(s: string): string {
  return s.toLowerCase().replace(/(^|[\s\-/(])([a-z])/g, (_, p, c) => p + c.toUpperCase()).replace(/\bMc([a-z])/g, (_, c) => "Mc" + c.toUpperCase());
}

export function parseZip(z: string | null | undefined): string | null {
  const m = (z ?? "").match(/\d{5}/);
  return m ? m[0] : null;
}
