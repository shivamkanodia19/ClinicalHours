// Pure rules for the candidate import (no I/O). Documented in docs/directory/expansion.md.
import { normalizeHost } from "./lib.ts";

const SMALL = new Set(["and", "of", "for", "the", "at", "in", "on", "to", "a", "an", "de", "la", "del"]);
const UPPER = new Set(["llc", "lllp", "lp", "llp", "pllc", "pc", "va", "fqhc", "hiv", "ii", "iii", "iv", "nw", "ne", "sw", "se", "usa", "ymca", "wic", "cbo", "hcs", "lpn", "ob", "gyn", "ihs", "dba"]);

/** Fixes the casing left by title(): legal suffixes, VA, small words, directions. */
export function niceName(raw: string): string {
  const words = raw.replace(/\s+/g, " ").trim().split(" ");
  return words
    .map((w, i) => {
      const core = w.replace(/[^A-Za-z]/g, "").toLowerCase();
      if (UPPER.has(core)) return w.replace(/[A-Za-z]+/, (m) => m.toUpperCase());
      if (i > 0 && SMALL.has(core)) return w.toLowerCase();
      return w;
    })
    .join(" ");
}

/** Strips a trailing legal suffix for use in a composed name. */
export function stripLegal(s: string): string {
  return s.replace(/[,\s]+(inc\.?|incorporated|llc|corp\.?|corporation)\s*$/i, "").trim();
}

export function niceAddress(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.replace(/\s+/g, " ").trim();
  if (!s || s === "-") return null;
  s = s.replace(/\b(Ne|Nw|Se|Sw)\b/g, (m) => m.toUpperCase()).replace(/\bPo Box\b/gi, "PO Box").replace(/\bP\.?o\.? Box\b/gi, "PO Box");
  return s.length > 500 ? null : s;
}

export function isPoBoxOnly(addr: string | null | undefined): boolean {
  return !!addr && /^\s*(p\.?\s*o\.?\s*box|post office box|box\s+\d)/i.test(addr);
}

export function hasStreetAddress(addr: string | null | undefined): boolean {
  if (!addr) return false;
  const t = addr.trim();
  if (t.length < 5 || !/\d/.test(t) || isPoBoxOnly(t)) return false;
  return /[A-Za-z]/.test(t);
}

export function niceCity(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = raw.replace(/\s+/g, " ").trim();
  if (!t || /\d/.test(t) || t.length > 60) return null;
  return t.replace(/\bSt\b\.?(?=\s)/g, "St.").replace(/\bFt\b\.?(?=\s)/g, "Ft.");
}

export function phoneFmt(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const d = raw.replace(/\D/g, "");
  const n = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
  if (n.length !== 10) return null;
  if (/^(\d)\1{9}$/.test(n) || n.startsWith("000")) return null;
  return `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}`;
}

/** Returns an http(s) URL (<= 500 chars) or null. Bare hosts get http:// like the existing rows. */
export function cleanWebsite(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.trim().replace(/[‎‏​]/g, "");
  if (!s || /\s/.test(s) || s.includes("@") || /^(n\/?a|none|null|no website|unknown|-+)$/i.test(s)) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "http://" + s;
  if (!/^https?:\/\//i.test(s)) return null;
  const host = normalizeHost(s);
  if (!host || !host.includes(".") || !/^[a-z0-9.-]+$/.test(host)) return null;
  if (/^(facebook|instagram|twitter|x|linkedin|youtube)\.com$/.test(host)) return null; // not a facility site
  if (/\.(or|og|ogr|rg|con|cm|ocm|nte|comm|coom|om|vom|orgg)$/.test(host)) return null; // source typo for com/org/net
  s = s.replace(/^(https?:\/\/)([^/?#]+)/i, (_, p, h) => p.toLowerCase() + h.toLowerCase());
  return s.length <= 500 ? s : null;
}

export function slugify(s: string): string {
  return s
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/g, "");
}

/** name; + city when the name does not already contain it; then state; then -2, -3 ... Never returns a taken slug. */
export function makeSlug(name: string, city: string | null, state: string, taken: Set<string>): string {
  const nameSlug = slugify(name);
  const citySlug = city ? slugify(city) : "";
  const withCity = citySlug && !("-" + nameSlug + "-").includes("-" + citySlug + "-") ? slugify(`${name} ${city}`) : nameSlug;
  const options = [withCity, slugify(`${withCity} ${state}`)];
  for (const o of options) if (o.length >= 3 && !taken.has(o)) return o;
  let n = 2;
  for (;;) {
    const s = `${options[1].slice(0, 100 - String(n).length - 1)}-${n}`;
    if (!taken.has(s)) return s;
    n++;
  }
}

// ----------------------------------------------------------------------------- HRSA inclusion
export interface HrsaSite {
  locType: string; setting: string; calendar: string; hours: number | null; name: string; address: string | null;
}
const HRSA_NAME_EXCLUDE =
  /\b(mobile|health van|medical van|dental van|school[- ]based|schools?|telehealth|tele-health|telemedicine|virtual|administrat\w*|admin|corporate|headquarters|hq|warehouse|billing|seasonal|call center|outreach (van|unit|program))\b/i;
/** Returns null when the site is included, otherwise the reason it is excluded. */
export function hrsaExclusion(s: HrsaSite): string | null {
  if (s.locType !== "Permanent") return "not_permanent";
  if (/school/i.test(s.setting)) return "school_based";
  if (/shelter/i.test(s.setting)) return "shelter_co_located";
  if (/seasonal/i.test(s.calendar)) return "seasonal";
  if (s.hours != null && s.hours <= 0) return "no_operating_hours";
  if (HRSA_NAME_EXCLUDE.test(s.name)) return "name_admin_mobile_school_telehealth";
  if (!hasStreetAddress(s.address)) return "no_street_address";
  return null;
}

const FACILITY_WORD = /\b(health|clinic|center|centre|medical|care|dental|hospital|family|wellness|pediatric|pediatrics|community|physicians|practice|services|associates|medicine|behavioral|women|doctors|urgent|primary)\b/i;
/** HRSA site names are often a bare town or a program ("Casa Grande"); prefix the operating organization then. */
export function hrsaDisplayName(site: string, org: string | null): string {
  const s = niceName(site);
  if (FACILITY_WORD.test(s) || !org) return s.slice(0, 200);
  const o = niceName(stripLegal(org));
  if (!o || s.toLowerCase().includes(o.toLowerCase())) return s.slice(0, 200);
  return `${o} - ${s}`.slice(0, 200);
}

export const IMPORT_TYPE = { hospice: "hospice", community_health_center: "clinic", hospital: "hospital", clinic: "clinic" } as const;
