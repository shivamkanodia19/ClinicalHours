// Resolve a US ZIP code or a "city, state" to coordinates with OpenStreetMap Nominatim
// (same free, keyless service as citySearch.ts; already allowed by the CSP). Results are cached
// for the session so each place is looked up at most once (failures are retried).

import type { LatLng } from "@/components/opportunities/opportunityUtils";

export type { LatLng };

const cache = new Map<string, Promise<LatLng | null>>();

async function lookup(params: Record<string, string>): Promise<LatLng | null> {
  const qs = new URLSearchParams({ ...params, countrycodes: "us", format: "json", limit: "1" });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${qs.toString()}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ lat?: string; lon?: string }>;
    const lat = Number(data?.[0]?.lat);
    const lng = Number(data?.[0]?.lon);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  } catch {
    return null;
  }
}

function cached(key: string, params: Record<string, string>): Promise<LatLng | null> {
  let hit = cache.get(key);
  if (!hit) {
    hit = lookup(params);
    cache.set(key, hit);
    // Don't keep transient failures forever.
    void hit.then((v) => {
      if (!v) cache.delete(key);
    });
  }
  return hit;
}

export function geocodeZip(zip: string): Promise<LatLng | null> {
  return cached(`zip:${zip}`, { postalcode: zip });
}

export function geocodeCity(city: string, state?: string): Promise<LatLng | null> {
  return cached(`city:${city.toLowerCase()}|${state ?? ""}`, state ? { city, state } : { city });
}
