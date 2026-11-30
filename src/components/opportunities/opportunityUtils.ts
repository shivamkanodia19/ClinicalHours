import { US_STATE_ABBREVIATIONS } from "@/lib/data/usStates";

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
  if (!type) return "Opportunity";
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

/** "Checked Oct 2026" from a timestamp, or null when we have no date. */
export function formatChecked(date: string | null | undefined): string | null {
  if (!date) return null;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return `Checked ${d.toLocaleDateString("en-US", { month: "short", year: "numeric" })}`;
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

export function opportunityPath(opp: { slug?: string | null; id: string }): string {
  return `/opportunities/${opp.slug || opp.id}`;
}

/** "4-8 hours/week" and "Varies" are the common values; hide anything that is not human-readable. */
export function cleanHours(hours: string | null | undefined): string | null {
  const h = (hours ?? "").trim();
  if (!h || /^-?\d+\.\d{4,}$/.test(h)) return null;
  return h;
}

export function formatDistance(miles: number | null | undefined): string | null {
  if (miles == null || !Number.isFinite(miles)) return null;
  if (miles < 1) return "< 1 mi";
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
