/**
 * Location normalization for opportunities: state + city derivation.
 *
 * The `opportunities.location` column is inconsistent ("Bryan, Texas", "Fort Worth, TX",
 * a bare "Houston", or import junk like "Texas Hospitals" / "Batch CSV 5"). About a third
 * of rows carry no state at all, but nearly every row has lat/lng.
 *
 * Strategy (identical in the browser and in the build-time prerender):
 *   1. Parse "City, ST" / "City, State Name" from `location` (then `address`).
 *   2. Otherwise infer the state from lat/lng using the k nearest rows that DO have a
 *      parsed state (majority vote). Hospitals and clinics are dense, so the nearest
 *      labeled neighbors are almost always in the same state.
 *   3. Last resort: the smallest state bounding box that contains the point.
 *
 * No "@/..." imports: this file is also loaded by Node (tsx) at build time.
 */
import { findState, statesContaining, type UsState } from "./usStates";

export interface LocatableRow {
  location: string | null;
  address?: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
}

export interface ParsedPlace {
  city: string | null;
  state: UsState | null;
}

const JUNK_CITY = /(hospitals?$|\bbatch\b|\bcsv\b|\(|\)|^\d+$|^us$|^usa$|^united states$)/i;

/**
 * Internal import labels that leaked into `location` ("Batch CSV 5 (Raghav)", "Batch 3 (Mid)", "Texas Hospitals").
 * Word boundaries matter: a bare /csv/ also matches "Mechanicsville".
 */
const IMPORT_LOCATION = /(\bbatch\b|\bcsv\b|\([^)]*\)|^[^,]*\bhospitals$)/i;
/** Same idea for `type`, where "hospital" itself is a real value. */
const IMPORT_TYPE = /(\bbatch\b|\bcsv\b|\()/i;

/** True when a location string looks like an internal import label and must never be shown. */
export function isImportLocation(text: string | null | undefined): boolean {
  return !!text && IMPORT_LOCATION.test(text);
}

/** True when a type string looks like an internal import label and must never be shown. */
export function isImportType(text: string | null | undefined): boolean {
  return !!text && IMPORT_TYPE.test(text);
}

/** Lowercase, ASCII, hyphenated slug ("St. Louis" → "st-louis"). */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * One spelling per city, so variants share one hub page (Search Console showed "Saint Louis" and
 * "St. Louis" as two competing pages): "Saint X"/"St X" → "St. X", "N. X" → "North X", and a trailing
 * state code is dropped ("Las Vegas NV", "Washington D.C."). vercel.json redirects the old slugs.
 */
export function canonicalCityName(c: string): string {
  let out = c
    .replace(/^(saint|st\.?)\s+/i, "St. ")
    .replace(/^([nsew])\.?\s+(?=\w{2})/i, (_, d: string) => ({ n: "North ", s: "South ", e: "East ", w: "West " })[d.toLowerCase() as "n"]);
  const parts = out.split(" ");
  const last = parts[parts.length - 1].replace(/\./g, "");
  if (parts.length > 1 && /^[a-z]{2}$/i.test(last) && findState(last.toUpperCase())) out = parts.slice(0, -1).join(" ");
  return out;
}

function cleanCity(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const c = canonicalCityName(raw.replace(/\s+/g, " ").trim());
  if (!c || c.length > 60 || JUNK_CITY.test(c)) return null;
  // A bare state name is not a city ("Texas").
  if (findState(c) && !/^(new york|washington)$/i.test(c)) return null;
  return c;
}

/** Parse "City, ST" / "City, State" / "Street, City, ST 12345". */
export function parsePlaceString(text: string | null | undefined): ParsedPlace {
  if (!text) return { city: null, state: null };
  const parts = text
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return { city: null, state: null };
  if (parts.length === 1) return { city: cleanCity(parts[0]), state: null };

  // Walk from the end: last token may be "TX", "Texas", "TX 77001", or "USA".
  let i = parts.length - 1;
  if (/^(us|usa|united states)$/i.test(parts[i]) && i > 0) i -= 1;
  const stateToken = parts[i].replace(/\s+\d{5}(-\d{4})?$/, "");
  const state = findState(stateToken) ?? null;
  if (state) {
    return { city: i > 0 ? cleanCity(parts[i - 1]) : null, state };
  }
  return { city: cleanCity(parts[0]), state: null };
}

function num(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Parse only from text fields (no geo inference). */
export function parseRowPlace(row: LocatableRow): ParsedPlace {
  const fromLoc = parsePlaceString(row.location);
  if (fromLoc.state) return fromLoc;
  const fromAddr = parsePlaceString(row.address ?? null);
  if (fromAddr.state) return { city: fromLoc.city ?? fromAddr.city, state: fromAddr.state };
  return { city: fromLoc.city ?? fromAddr.city, state: null };
}

/* ── Nearest-neighbor state inference ─────────────────────────────── */

const CELL = 0.5; // degrees
const MAX_RING = 3; // search up to ±1.5° (~165 km)
const K = 3;

interface LabeledPoint {
  lat: number;
  lng: number;
  abbr: string;
}

export class StateLocator {
  private grid = new Map<string, LabeledPoint[]>();

  add(lat: number, lng: number, state: UsState): void {
    const key = this.key(lat, lng);
    const bucket = this.grid.get(key);
    const p = { lat, lng, abbr: state.abbr };
    if (bucket) bucket.push(p);
    else this.grid.set(key, [p]);
  }

  private key(lat: number, lng: number): string {
    return `${Math.floor(lat / CELL)}:${Math.floor(lng / CELL)}`;
  }

  /** Majority state among the K nearest labeled points, or bbox fallback. */
  locate(lat: number, lng: number): UsState | null {
    const cy = Math.floor(lat / CELL);
    const cx = Math.floor(lng / CELL);
    const cosLat = Math.cos((lat * Math.PI) / 180);
    let found: Array<{ d: number; abbr: string }> = [];
    for (let ring = 0; ring <= MAX_RING; ring++) {
      for (let dy = -ring; dy <= ring; dy++) {
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          const bucket = this.grid.get(`${cy + dy}:${cx + dx}`);
          if (!bucket) continue;
          for (const p of bucket) {
            const dLat = p.lat - lat;
            const dLng = (p.lng - lng) * cosLat;
            found.push({ d: dLat * dLat + dLng * dLng, abbr: p.abbr });
          }
        }
      }
      // Once we have K points and finished one extra ring, nearer points can't be missed.
      if (found.length >= K && ring >= 1) break;
    }
    if (found.length > 0) {
      found = found.sort((a, b) => a.d - b.d).slice(0, K);
      const votes = new Map<string, number>();
      for (const f of found) votes.set(f.abbr, (votes.get(f.abbr) ?? 0) + 1);
      let best = found[0].abbr;
      let bestVotes = votes.get(best) ?? 0;
      for (const [abbr, v] of votes) {
        if (v > bestVotes) {
          best = abbr;
          bestVotes = v;
        }
      }
      return findState(best) ?? null;
    }
    return statesContaining(lat, lng)[0] ?? null;
  }
}

export interface ResolvedPlace extends ParsedPlace {
  /** How the state was derived. */
  stateSource: "text" | "geo" | "none";
  citySlug: string | null;
}

/**
 * Resolve state + city for a batch of rows. Rows with a text-parsed state become the
 * labeled set for nearest-neighbor inference on the rest, so pass every row you have
 * (including neighbors outside the target area) for the best accuracy.
 */
export function resolvePlaces<T extends LocatableRow>(rows: T[]): Array<T & { place: ResolvedPlace }> {
  const parsed = rows.map((r) => parseRowPlace(r));
  const locator = new StateLocator();
  rows.forEach((r, i) => {
    const st = parsed[i].state;
    const lat = num(r.latitude);
    const lng = num(r.longitude);
    if (st && lat !== null && lng !== null) locator.add(lat, lng, st);
  });
  return rows.map((r, i) => {
    const p = parsed[i];
    let state = p.state;
    let stateSource: ResolvedPlace["stateSource"] = state ? "text" : "none";
    if (!state) {
      const lat = num(r.latitude);
      const lng = num(r.longitude);
      if (lat !== null && lng !== null) {
        state = locator.locate(lat, lng);
        if (state) stateSource = "geo";
      }
    }
    const city = p.city;
    return {
      ...r,
      place: { city, state, stateSource, citySlug: city ? slugify(city) : null },
    };
  });
}

/** "Houston, TX" style label for display. */
export function placeLabel(place: ParsedPlace): string {
  if (place.city && place.state) return `${place.city}, ${place.state.abbr}`;
  if (place.state) return place.state.name;
  return place.city ?? "";
}
