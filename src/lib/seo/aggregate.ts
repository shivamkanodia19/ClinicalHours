/**
 * Listing aggregation (by state / city / type). Runtime-agnostic: the prerender writes
 * the result to dist/seo-data/*.json, and the client recomputes it from Supabase when
 * those files are unavailable (local dev).
 */
import { resolvePlaces, type LocatableRow } from "./location";
import { US_STATES, type UsState } from "./usStates";
import type { ItemStatus } from "./hubStatus";

export interface LiteOpportunity extends LocatableRow {
  id: string;
  slug: string | null;
  name: string;
  type: string;
  website?: string | null;
  updated_at?: string | null;
}

export interface HubItem {
  slug: string;
  name: string;
  type: string;
  city: string | null;
  citySlug: string | null;
  hasWebsite: boolean;
  /** Confirmed application status, attached at build time. Absent = not confirmed yet. */
  status?: ItemStatus;
}

export interface CityCount {
  name: string;
  slug: string;
  count: number;
}

export interface StateSummary {
  abbr: string;
  slug: string;
  name: string;
  count: number;
  byType: Record<string, number>;
  cities: CityCount[];
}

export interface StateDetail extends StateSummary {
  generatedAt: string;
  items: HubItem[];
}

export interface DatasetSummary {
  generatedAt: string;
  total: number;
  withWebsite: number;
  byType: Record<string, number>;
  statesCovered: number;
  unlocated: number;
  states: StateSummary[];
}

/** Minimum listings for a city page to be generated / indexed. */
export const CITY_MIN_LISTINGS = 5;

export interface Aggregated {
  summary: DatasetSummary;
  details: Map<string, StateDetail>;
  /** Resolved place per opportunity id. */
  placeById: Map<string, { city: string | null; citySlug: string | null; state: UsState | null }>;
}

export function aggregate(rows: LiteOpportunity[], now = new Date()): Aggregated {
  const resolved = resolvePlaces(rows);
  const generatedAt = now.toISOString();
  const byType: Record<string, number> = {};
  const perState = new Map<string, { st: UsState; items: HubItem[]; byType: Record<string, number> }>();
  const placeById: Aggregated["placeById"] = new Map();
  let withWebsite = 0;
  let unlocated = 0;

  for (const r of resolved) {
    byType[r.type] = (byType[r.type] ?? 0) + 1;
    const hasWebsite = Boolean(r.website && /^https?:\/\//i.test(r.website));
    if (hasWebsite) withWebsite++;
    placeById.set(r.id, { city: r.place.city, citySlug: r.place.citySlug, state: r.place.state });
    const st = r.place.state;
    if (!st) {
      unlocated++;
      continue;
    }
    let bucket = perState.get(st.abbr);
    if (!bucket) {
      bucket = { st, items: [], byType: {} };
      perState.set(st.abbr, bucket);
    }
    bucket.byType[r.type] = (bucket.byType[r.type] ?? 0) + 1;
    if (r.slug) {
      bucket.items.push({
        slug: r.slug,
        name: r.name,
        type: r.type,
        city: r.place.city,
        citySlug: r.place.citySlug,
        hasWebsite,
      });
    }
  }

  const details = new Map<string, StateDetail>();
  const states: StateSummary[] = [];
  for (const st of US_STATES) {
    const bucket = perState.get(st.abbr);
    if (!bucket) continue;
    const cityMap = new Map<string, { names: Map<string, number>; count: number }>();
    for (const it of bucket.items) {
      if (!it.citySlug || !it.city) continue;
      let c = cityMap.get(it.citySlug);
      if (!c) {
        c = { names: new Map(), count: 0 };
        cityMap.set(it.citySlug, c);
      }
      c.count++;
      c.names.set(it.city, (c.names.get(it.city) ?? 0) + 1);
    }
    const cities: CityCount[] = [...cityMap.entries()]
      .map(([slug, c]) => ({
        slug,
        count: c.count,
        name: [...c.names.entries()].sort((a, b) => b[1] - a[1])[0][0],
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    // Normalize item city spellings to the canonical one.
    const canonicalName = new Map(cities.map((c) => [c.slug, c.name]));
    for (const it of bucket.items) if (it.citySlug) it.city = canonicalName.get(it.citySlug) ?? it.city;

    bucket.items.sort(
      (a, b) =>
        typeRank(a.type) - typeRank(b.type) ||
        Number(b.hasWebsite) - Number(a.hasWebsite) ||
        a.name.localeCompare(b.name),
    );
    const total = Object.values(bucket.byType).reduce((s, n) => s + n, 0);
    const summary: StateSummary = {
      abbr: st.abbr,
      slug: st.slug,
      name: st.name,
      count: total,
      byType: bucket.byType,
      cities: cities.slice(0, 40),
    };
    states.push(summary);
    details.set(st.slug, { ...summary, cities, generatedAt, items: bucket.items });
  }
  states.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    summary: {
      generatedAt,
      total: rows.length,
      withWebsite,
      byType,
      statesCovered: states.length,
      unlocated,
      states,
    },
    details,
    placeById,
  };
}

const TYPE_ORDER = ["hospital", "clinic", "hospice", "emt", "volunteer"];
function typeRank(t: string): number {
  const i = TYPE_ORDER.indexOf(t);
  return i === -1 ? 99 : i;
}

/** "702 hospitals, clinics and EMT programs" style breakdown sentence. */
export function typeBreakdown(byType: Record<string, number>, plural: Record<string, string>): string {
  const parts = Object.entries(byType)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `${n.toLocaleString("en-US")} ${n === 1 ? singular(plural[t] ?? t) : plural[t] ?? t}`);
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

function singular(p: string): string {
  return p.replace(/ programs$/, " program").replace(/ies$/, "y").replace(/s$/, "");
}
