/**
 * Mapbox public token check, shared by the map canvas and every place that advertises the map.
 * A valid public token is pk.<payload>.<signature>; a truncated one only produces 401s, so treat it as missing.
 */
export function validMapboxToken(raw: string | null | undefined): string {
  const t = (raw ?? "").trim();
  return t.split(".").length === 3 ? t : "";
}

export const MAPBOX_TOKEN = validMapboxToken(import.meta.env.VITE_MAPBOX_PUBLIC_TOKEN);

/** False when the map cannot render, so callers hide their map entry points instead of promising one. */
export const MAP_AVAILABLE = MAPBOX_TOKEN !== "";
