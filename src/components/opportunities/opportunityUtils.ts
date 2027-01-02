import { US_STATE_ABBREVIATIONS } from "@/lib/data/usStates";
import { isImportLocation, isImportType } from "@/lib/seo/location";

/** Opportunity types present in the DB, with display labels. */
export const OPPORTUNITY_TYPES = [
  { value: "hospital", label: "Hospital" },
  { value: "clinic", label: "Clinic" },
  { value: "hospice", label: "Hospice" },
  { value: "emt", label: "EMT" },
] as const;

export const RADIUS_OPTIONS = [10, 25, 50, 100, 250] as const;
export const DEFAULT_RADIUS = 50;

/** Abbreviation → state name, e.g. "TX" → "Texas". */
export const STATE_NAME_BY_ABBR: Record<string, string> = Object.fromEntries(
  Object.entries(US_STATE_ABBREVIATIONS).map(([name, abbr]) => [abbr, name]),
);

export const STATE_OPTIONS = Object.entries(US_STATE_ABBREVIATIONS)
  .map(([name, abbr]) => ({ name, abbr }))
  .sort((a, b) => a.name.localeCompare(b.name));

export function typeLabel(type: string | null | undefined): string {
  if (!type || isImportType(type)) return "Opportunity";
  if (type === "emt") return "EMT";
  return type.charAt(0).toUpperCase() + type.slice(1);
}

/**
 * Category text class per type. Paper Ledger shows the type as plain violet-ink text in the
 * meta line, never as a badge (spec 6.7). Kept as a function so callers don't change.
 */
export function typeBadgeClass(_type?: string | null): string {
  return "text-indigo";
}

/**
 * "Details verified Oct 2026" from the listing's last_verified_at, or null when we have no date. This is the date the
 * facility's details (address, phone, type) were verified, not the openings status check ("Checked Dec 1").
 */
export function formatChecked(date: string | null | undefined): string | null {
  if (!date) return null;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return `Details verified ${d.toLocaleDateString("en-US", { month: "short", year: "numeric" })}`;
}

export function ensureHttps(url: string): string {
  if (!url) return url;
  if (/^https?:\/\//i.test(url)) return url;
  return `https://${url}`;
}

export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(ensureHttps(url)).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Split "Austin, TX" into its parts. Locations without a state return state = null. */
export function parseLocation(location: string | null | undefined): { city: string; state: string | null } {
  const raw = (location ?? "").trim();
  const m = raw.match(/^(.*?),\s*([A-Z]{2})$/);
  if (m) return { city: m[1].trim(), state: m[2] };
  return { city: raw, state: null };
}

/** Small allow-list of acronyms that imported names store as "Va", "Osu". Nothing is expanded. */
const ACRONYMS = ["va", "osu", "usaf", "ucla", "ucsf", "uab", "utmb", "unc", "uva", "umc", "md", "llc", "llp", "pllc", "pc", "ymca", "hiv", "icu", "er"];
const ACRONYM_RE = new RegExp(`\\b(?:${ACRONYMS.join("|")})\\b`, "gi");

/**
 * Display-only cleanup: drop leading "@" / "_" markers and import row suffixes ("Valle del Sol_502" -> "Valle del Sol"),
 * fix ordinal casing ("10Th" -> "10th") and capitalize the first letter ("heart Hospice" -> "Heart Hospice").
 * Never written back.
 */
export function displayName(name: string | null | undefined): string {
  const cleaned = (name ?? "")
    .replace(/^[@_\s]+/, "")
    .replace(/(?:_\s*\d+)+\s*$/, "")
    .replace(/_/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/\b(\d+)(St|Nd|Rd|Th)\b/g, (_, n: string, suf: string) => n + suf.toLowerCase());
  const fixed = cleaned.replace(ACRONYM_RE, (w) => w.toUpperCase());
  return fixed.charAt(0).toUpperCase() + fixed.slice(1);
}

/** Stable A to Z by the name people read (displayName), so the order matches what is on screen. */
export function sortByDisplayName<T extends { name: string }>(rows: T[]): T[] {
  return rows
    .map((r, i) => ({ r, i, k: displayName(r.name) }))
    .sort((a, b) => a.k.localeCompare(b.k, "en", { sensitivity: "base", numeric: true }) || a.i - b.i)
    .map((x) => x.r);
}

/** Miles past which "nearest first" results are worth flagging as far away. */
export const FAR_MILES = 50;

/** "Nearest match is 400 mi away." when even the closest result is far; null otherwise. */
export function farNote(nearestMiles: number | null | undefined): string | null {
  if (nearestMiles == null || !Number.isFinite(nearestMiles) || nearestMiles <= FAR_MILES) return null;
  return `Nearest match is ${formatDistance(nearestMiles)} away.`;
}

/** Text for the count line: exact when known, "Showing first N" when there is more we have not counted. */
export function resultCountText(i: { shown: number; total: number | null; hasMore: boolean; scope?: string }): string {
  const scope = i.scope ? ` ${i.scope}` : "";
  if (i.total != null) return `${i.total.toLocaleString()} ${i.total === 1 ? "place" : "places"}${scope}`;
  if (i.hasMore) return `Showing first ${i.shown}${scope}`;
  return `${i.shown} ${i.shown === 1 ? "place" : "places"}${scope}`;
}

/** A US ZIP typed into the search box ("08540" or "08540-1234"), or null. */
export function parseZip(value: string | null | undefined): string | null {
  const m = (value ?? "").trim().match(/^(\d{5})(?:-\d{4})?$/);
  return m ? m[1] : null;
}

/**
 * "Austin, TX" as stored; falls back to the state code when the location text has no state.
 * Never returns an internal import label ("Batch CSV 5 (Raghav)"): those fall back to "City, ST" from the city and state
 * columns, then to the state's name, then to nothing.
 */
export function formatLocation(location: string | null | undefined, stateCode?: string | null, city?: string | null): string {
  const loc = (location ?? "").trim();
  if (isImportLocation(loc)) {
    const c = (city ?? "").trim();
    const st = (stateCode ?? "").trim();
    if (c && st && !isImportLocation(c)) return `${c}, ${st}`;
    return st ? (STATE_NAME_BY_ABBR[st.toUpperCase()] ?? st) : "";
  }
  if (!loc || !stateCode || parseLocation(loc).state) return loc;
  return `${loc}, ${stateCode}`;
}

const OWNERSHIP_LABEL: Record<string, string> = {
  proprietary: "For-profit",
  "non-profit": "Non-profit",
  "government - local": "Local government",
  "government - federal": "Federal government",
  "government - state": "State government",
  "government - hospital district or authority": "Hospital district",
  physician: "Physician-owned",
  tribal: "Tribal",
};

/**
 * The HRSA import wrote "Federally designated community health center look-alike site operated by X in City, ST." on
 * hundreds of rows. "Look-alike site" is program jargon a student reads as "fake", so say it as "Community health center".
 */
function lookAlikeToPlain(text: string): string {
  return text.replace(/^Federally designated community health center look-alike site\b/i, "Community health center");
}

/** Street address as shown: the import appends "Apartment 103" / "Apt 4B" to some clinic addresses, which is noise on a listing. */
export function displayAddress(address: string | null | undefined): string {
  return (address ?? "").replace(/,?\s+(?:apartment|apt\.?)\s+#?[\w-]+\s*$/i, "").trim();
}

/**
 * Address line on a listing: street address plus "City, ST". Some imported addresses already end in the city and state
 * ("Dallas, TX 75246"), so the place is added only when the address does not already name it.
 */
export function addressWithPlace(address: string | null | undefined, placeLabel: string): string {
  const street = displayAddress(address);
  if (!street) return placeLabel;
  if (!placeLabel) return street;
  const lower = street.toLowerCase();
  if (lower.includes(placeLabel.toLowerCase())) return street;
  const city = placeLabel.split(",")[0].trim().toLowerCase();
  const endsWithState = /,?\s+[A-Z]{2}(\s+\d{5}(-\d{4})?)?$/.test(street);
  if (city && endsWithState && lower.includes(city)) return street;
  return `${street}, ${placeLabel}`;
}

/**
 * Imported hospital descriptions look like "General Acute Care Hospital. Ownership: Proprietary. Beds: 22.
 * Helipad: Y. Trauma: III". Rewrite those raw fields as plain words; other text passes through unchanged.
 */
export function humanizeDescription(text: string | null | undefined): string {
  const raw = lookAlikeToPlain((text ?? "").trim());
  if (!/(?:^|\. )(?:Ownership|Beds|Helipad|Trauma): /.test(raw)) return raw;
  const out: string[] = [];
  for (const part of raw.split(/\.\s+/)) {
    const seg = part.replace(/\.$/, "").trim();
    const m = seg.match(/^(Ownership|Beds|Helipad|Trauma): (.+)$/);
    if (!m) {
      if (seg) out.push(seg);
      continue;
    }
    const [, key, value] = m;
    const v = value.trim();
    if (key === "Ownership") out.push(OWNERSHIP_LABEL[v.toLowerCase()] ?? v);
    else if (key === "Beds") out.push(`${v} beds`);
    else if (key === "Helipad") {
      if (/^y/i.test(v)) out.push("Helipad on site");
    } else if (!/^(n|no|none)$/i.test(v)) out.push(`Trauma center, level ${v}`);
  }
  return out.length ? `${out.join(". ")}.` : "";
}

export function opportunityPath(opp: { slug?: string | null; id: string }): string {
  return `/opportunities/${opp.slug || opp.id}`;
}

/** "4-8 hours/week" and "Varies" are the common values; hide anything that is not human-readable. */
export function cleanHours(hours: string | null | undefined): string | null {
  const h = (hours ?? "").trim();
  if (!h || /^-?\d+\.\d{4,}$/.test(h)) return null;
  return h;
}

/** What a card or map popup shows for the hours field: a bare "Varies" is a time commitment with no answer, not an application status, so it says so plainly. */
export function hoursChip(hours: string | null | undefined): string | null {
  const h = cleanHours(hours);
  if (!h) return null;
  return /^varies\.?$/i.test(h) ? "Hours not listed" : h;
}

export function formatDistance(miles: number | null | undefined): string | null {
  if (miles == null || !Number.isFinite(miles)) return null;
  if (miles < 0.1) return "< 0.1 mi";
  if (miles < 1) return `${miles.toFixed(1)} mi`;
  return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;
}

export function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export type LatLng = { lat: number; lng: number };
/** Where the sort origin came from: the browser ("you"), a ZIP in the search box, or the student's saved city. */
export type NearKind = "you" | "zip" | "home";

/**
 * Pick the point results are sorted from. An explicit ?near wins, then a ZIP typed in the search box, then the
 * student's saved profile city. The profile city only applies to an unfiltered list, and "A to Z" opts out.
 */
export function resolveNear(i: {
  urlNear: LatLng | null;
  zip: string | null;
  zipLoc: LatLng | null;
  homeLoc: LatLng | null;
  stateCode: string;
  sortAz: boolean;
}): { near: LatLng | null; kind: NearKind | null } {
  if (i.urlNear) return { near: i.urlNear, kind: "you" };
  if (i.zip && i.zipLoc) return { near: i.zipLoc, kind: "zip" };
  if (!i.zip && !i.stateCode && !i.sortAz && i.homeLoc) return { near: i.homeLoc, kind: "home" };
  return { near: null, kind: null };
}

/** Parse "lat,lng" from a URL param. */
export function parseNear(value: string | null): { lat: number; lng: number } | null {
  if (!value) return null;
  const [a, b] = value.split(",").map(Number);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return null;
  return { lat: a, lng: b };
}

export function formatNear(loc: { lat: number; lng: number }): string {
  // ~1 km precision: good enough for sorting, avoids putting a precise home location in the URL.
  return `${loc.lat.toFixed(2)},${loc.lng.toFixed(2)}`;
}

/** Read an HSL token from :root as a comma-separated hsl() string that Mapbox can parse. */
export function tokenColor(name: string, alpha = 1, fallback = "hsl(168, 76%, 42%)"): string {
  if (typeof window === "undefined") return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  const parts = raw.split(/[\s/]+/).filter(Boolean);
  if (parts.length < 3) return fallback;
  const [h, s, l] = parts;
  return alpha >= 1 ? `hsl(${h}, ${s}, ${l})` : `hsla(${h}, ${s}, ${l}, ${alpha})`;
}

/** What a typical program asks for, by listing type. Shown only when the listing has no requirements of its own. */
export function requirementsBoilerplate(type: string): string {
  const lead = "We don't have their requirements on file. ";
  const tail = " Confirm with them before you apply.";
  switch (type) {
    case "hospice":
      return `${lead}Hospice volunteer programs usually ask for a minimum age (often 18), a background check, a TB test and a training course before you meet patients.${tail}`;
    case "emt":
      return `${lead}EMT and ambulance programs usually ask for a minimum age (often 18), a background check, immunization records and ride-along or class prerequisites.${tail}`;
    case "clinic":
      return `${lead}Clinics usually ask for a minimum age (often 16 or 18), a short application, immunization records and an orientation.${tail}`;
    default:
      return `${lead}Most hospital programs ask for a minimum age (often 16 or 18), a background check, immunization records (usually a TB test and a flu shot) and an orientation.${tail}`;
  }
}
