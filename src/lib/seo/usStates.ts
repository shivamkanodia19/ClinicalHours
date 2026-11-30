/**
 * US states (+ DC, PR) with URL slugs and approximate bounding boxes.
 *
 * Shared by the client (StateHub/CityHub) and the build-time prerender
 * (scripts/prerender-seo.ts). Keep this file free of "@/..." imports and
 * browser/Node-only APIs so both runtimes can load it.
 *
 * Bounding boxes are [minLat, maxLat, minLng, maxLng], padded slightly. They are
 * only used to (a) narrow client queries and (b) as a last-resort fallback when
 * no labeled neighbor is close enough for nearest-neighbor state inference.
 */
export interface UsState {
  name: string;
  abbr: string;
  slug: string;
  bbox: [number, number, number, number];
}

const s = (name: string, abbr: string, bbox: [number, number, number, number]): UsState => ({
  name,
  abbr,
  slug: name.toLowerCase().replace(/\s+/g, "-"),
  bbox,
});

export const US_STATES: UsState[] = [
  s("Alabama", "AL", [30.1, 35.05, -88.5, -84.85]),
  s("Alaska", "AK", [51.0, 71.5, -180, -129.9]),
  s("Arizona", "AZ", [31.3, 37.05, -114.85, -109.0]),
  s("Arkansas", "AR", [33.0, 36.5, -94.65, -89.6]),
  s("California", "CA", [32.5, 42.05, -124.5, -114.1]),
  s("Colorado", "CO", [36.95, 41.05, -109.1, -102.0]),
  s("Connecticut", "CT", [40.95, 42.05, -73.75, -71.75]),
  s("Delaware", "DE", [38.45, 39.85, -75.8, -75.0]),
  s("District of Columbia", "DC", [38.79, 39.0, -77.12, -76.9]),
  s("Florida", "FL", [24.4, 31.0, -87.65, -79.95]),
  s("Georgia", "GA", [30.35, 35.0, -85.65, -80.8]),
  s("Hawaii", "HI", [18.9, 22.3, -160.3, -154.75]),
  s("Idaho", "ID", [41.95, 49.0, -117.25, -111.0]),
  s("Illinois", "IL", [36.95, 42.5, -91.55, -87.0]),
  s("Indiana", "IN", [37.75, 41.8, -88.1, -84.75]),
  s("Iowa", "IA", [40.35, 43.5, -96.65, -90.1]),
  s("Kansas", "KS", [36.95, 40.05, -102.1, -94.55]),
  s("Kentucky", "KY", [36.45, 39.15, -89.6, -81.95]),
  s("Louisiana", "LA", [28.9, 33.05, -94.05, -88.8]),
  s("Maine", "ME", [42.95, 47.5, -71.1, -66.9]),
  s("Maryland", "MD", [37.9, 39.75, -79.5, -75.0]),
  s("Massachusetts", "MA", [41.2, 42.9, -73.5, -69.9]),
  s("Michigan", "MI", [41.7, 48.3, -90.45, -82.1]),
  s("Minnesota", "MN", [43.5, 49.4, -97.25, -89.5]),
  s("Mississippi", "MS", [30.15, 35.0, -91.7, -88.1]),
  s("Missouri", "MO", [35.99, 40.62, -95.8, -89.1]),
  s("Montana", "MT", [44.35, 49.0, -116.05, -104.0]),
  s("Nebraska", "NE", [39.99, 43.0, -104.06, -95.3]),
  s("Nevada", "NV", [35.0, 42.0, -120.0, -114.0]),
  s("New Hampshire", "NH", [42.7, 45.3, -72.56, -70.6]),
  s("New Jersey", "NJ", [38.9, 41.36, -75.56, -73.88]),
  s("New Mexico", "NM", [31.33, 37.0, -109.05, -103.0]),
  s("New York", "NY", [40.49, 45.02, -79.77, -71.85]),
  s("North Carolina", "NC", [33.84, 36.59, -84.32, -75.4]),
  s("North Dakota", "ND", [45.93, 49.0, -104.05, -96.55]),
  s("Ohio", "OH", [38.4, 41.98, -84.82, -80.52]),
  s("Oklahoma", "OK", [33.62, 37.0, -103.0, -94.43]),
  s("Oregon", "OR", [41.99, 46.3, -124.6, -116.46]),
  s("Pennsylvania", "PA", [39.72, 42.27, -80.52, -74.69]),
  s("Rhode Island", "RI", [41.14, 42.02, -71.9, -71.1]),
  s("South Carolina", "SC", [32.03, 35.22, -83.36, -78.54]),
  s("South Dakota", "SD", [42.48, 45.95, -104.06, -96.43]),
  s("Tennessee", "TN", [34.98, 36.68, -90.31, -81.65]),
  s("Texas", "TX", [25.83, 36.5, -106.65, -93.5]),
  s("Utah", "UT", [36.99, 42.0, -114.05, -109.04]),
  s("Vermont", "VT", [42.72, 45.02, -73.44, -71.46]),
  s("Virginia", "VA", [36.54, 39.47, -83.68, -75.24]),
  s("Washington", "WA", [45.54, 49.0, -124.8, -116.9]),
  s("West Virginia", "WV", [37.2, 40.64, -82.65, -77.72]),
  s("Wisconsin", "WI", [42.49, 47.1, -92.9, -86.8]),
  s("Wyoming", "WY", [40.99, 45.01, -111.06, -104.05]),
  s("Puerto Rico", "PR", [17.88, 18.52, -67.3, -65.2]),
];

export const STATE_BY_ABBR: Record<string, UsState> = Object.fromEntries(US_STATES.map((st) => [st.abbr, st]));
export const STATE_BY_SLUG: Record<string, UsState> = Object.fromEntries(US_STATES.map((st) => [st.slug, st]));
const STATE_BY_LOWER_NAME: Record<string, UsState> = Object.fromEntries(
  US_STATES.map((st) => [st.name.toLowerCase(), st]),
);

/** "TX" | "Texas" | "texas" → UsState (or undefined). */
export function findState(token: string | null | undefined): UsState | undefined {
  if (!token) return undefined;
  const t = token.trim();
  if (!t) return undefined;
  return STATE_BY_ABBR[t.toUpperCase()] ?? STATE_BY_LOWER_NAME[t.toLowerCase()];
}

export function stateHubPath(st: Pick<UsState, "slug">): string {
  return `/clinical-volunteering/${st.slug}`;
}

export function cityHubPath(st: Pick<UsState, "slug">, citySlug: string): string {
  return `/clinical-volunteering/${st.slug}/${citySlug}`;
}

/** States whose bbox contains the point, smallest box first. */
export function statesContaining(lat: number, lng: number): UsState[] {
  return US_STATES.filter(
    (st) => lat >= st.bbox[0] && lat <= st.bbox[1] && lng >= st.bbox[2] && lng <= st.bbox[3],
  ).sort((a, b) => area(a) - area(b));
}

function area(st: UsState): number {
  return (st.bbox[1] - st.bbox[0]) * (st.bbox[3] - st.bbox[2]);
}
