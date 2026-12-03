import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import type { Map as MapboxMap, GeoJSONSource, MapLayerMouseEvent } from "mapbox-gl";
import { MapPinOff } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { logger } from "@/lib/logger";
import { MAPBOX_TOKEN } from "@/lib/mapbox";
import { tokenColor } from "./opportunityUtils";

export interface MapPoint {
  id: string;
  name: string;
  type: string;
  latitude?: number | null;
  longitude?: number | null;
}

interface MapCanvasProps {
  points: MapPoint[];
  selectedId?: string | null;
  hoveredId?: string | null;
  onSelect?: (id: string | null) => void;
  /** Visitor's location (drawn as a dot). */
  center?: { lat: number; lng: number } | null;
  /** Change this value to re-fit the camera to `points`. */
  fitKey?: string;
  cluster?: boolean;
  /** Extra padding (px) when fitting/flying, e.g. to clear an overlay panel. */
  padding?: { top: number; right: number; bottom: number; left: number };
  className?: string;
  ariaLabel?: string;
  /** Called when the map can't render (no token, or the token was rejected). */
  onUnavailable?: () => void;
}

const UNAVAILABLE = "The map is unavailable right now. Use the list view to browse places.";
const US_CENTER: [number, number] = [-98.58, 39.83];
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function toGeoJSON(points: MapPoint[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: points
      .filter((p) => p.latitude != null && p.longitude != null)
      .map((p) => ({
        type: "Feature" as const,
        id: undefined,
        geometry: { type: "Point" as const, coordinates: [Number(p.longitude), Number(p.latitude)] },
        properties: { id: p.id, name: p.name, type: p.type },
      })),
  };
}

/**
 * Mapbox canvas shared by /opportunities (split view) and /map.
 * mapbox-gl (JS + CSS) is imported dynamically on mount, so it never lands in another route's bundle.
 */
export default function MapCanvas({
  points,
  selectedId = null,
  hoveredId = null,
  onSelect,
  center = null,
  fitKey,
  cluster = true,
  padding = { top: 48, right: 48, bottom: 48, left: 48 },
  className,
  ariaLabel = "Map of clinical opportunities",
  onUnavailable,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapboxMap | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(MAPBOX_TOKEN ? null : UNAVAILABLE);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onUnavailableRef = useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;
  useEffect(() => {
    if (error) onUnavailableRef.current?.();
  }, [error]);
  const paddingRef = useRef(padding);
  paddingRef.current = padding;
  // Basemap follows the site theme: light-v11 on paper, dark-v11 in dark mode.
  // Changing theme re-creates the map so layers pick up the new token colors.
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  // ── Init ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!MAPBOX_TOKEN || !containerRef.current || mapRef.current) return;
    let cancelled = false;
    let ro: ResizeObserver | null = null;

    (async () => {
      try {
        const [{ default: mapboxgl }] = await Promise.all([
          import("mapbox-gl"),
          import("mapbox-gl/dist/mapbox-gl.css"),
        ]);
        if (cancelled || !containerRef.current) return;
        mapboxgl.accessToken = MAPBOX_TOKEN;

        const map = new mapboxgl.Map({
          container: containerRef.current,
          style: isDark ? "mapbox://styles/mapbox/dark-v11" : "mapbox://styles/mapbox/light-v11",
          center: US_CENTER,
          zoom: 3.2,
          attributionControl: false,
          cooperativeGestures: false,
          fadeDuration: prefersReducedMotion() ? 0 : 200,
        });
        mapRef.current = map;
        map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "bottom-right");
        map.addControl(new mapboxgl.AttributionControl({ compact: true }), "bottom-left");

        // Marker colors come from theme tokens (index.css), read after the theme class is applied.
        const primary = tokenColor("primary", 1, "hsl(5, 45%, 38%)");
        const coral = tokenColor("brand-coral", 1, "hsl(4, 45%, 61%)");
        const indigo = tokenColor("indigo", 1, "hsl(270, 13%, 40%)");
        const info = tokenColor("info", 1, "hsl(200, 40%, 28%)");
        const warning = tokenColor("warning", 1, "hsl(32, 70%, 28%)");
        const ink = tokenColor("surface", 1, "hsl(0, 0%, 100%)");
        const fg = tokenColor("foreground", 1, "hsl(222, 24%, 14%)");
        const typeColor = ["match", ["get", "type"], "hospital", primary, "clinic", indigo, "hospice", info, "emt", warning, coral];

        map.on("load", () => {
          if (cancelled) return;
          map.addSource("opps", { type: "geojson", data: EMPTY, cluster, clusterMaxZoom: 11, clusterRadius: 44 });
          map.addSource("me", { type: "geojson", data: EMPTY });

          map.addLayer({
            id: "clusters",
            type: "circle",
            source: "opps",
            filter: ["has", "point_count"],
            paint: {
              "circle-color": tokenColor("primary-soft", 0.92, "hsl(8, 50%, 94%)"),
              "circle-stroke-color": tokenColor("primary", 1, "hsl(5, 45%, 38%)"),
              "circle-stroke-width": 1.5,
              "circle-radius": ["step", ["get", "point_count"], 15, 25, 19, 100, 24, 500, 30],
            },
          });
          map.addLayer({
            id: "cluster-count",
            type: "symbol",
            source: "opps",
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-font": ["DIN Pro Medium", "Arial Unicode MS Bold"],
              "text-size": 12,
            },
            paint: { "text-color": fg },
          });
          map.addLayer({
            id: "points",
            type: "circle",
            source: "opps",
            filter: ["!", ["has", "point_count"]],
            paint: {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              "circle-color": typeColor as any,
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 4, 10, 6, 14, 8],
              "circle-stroke-color": ink,
              "circle-stroke-width": 1.5,
            },
          });
          map.addLayer({
            id: "points-active",
            type: "circle",
            source: "opps",
            filter: ["in", ["get", "id"], ["literal", []]],
            paint: {
              "circle-color": primary,
              "circle-radius": 10,
              "circle-stroke-color": fg,
              "circle-stroke-width": 2,
            },
          });
          map.addLayer({
            id: "me-halo",
            type: "circle",
            source: "me",
            paint: { "circle-color": tokenColor("info", 0.2), "circle-radius": 14 },
          });
          map.addLayer({
            id: "me",
            type: "circle",
            source: "me",
            paint: { "circle-color": info, "circle-radius": 6, "circle-stroke-color": fg, "circle-stroke-width": 2 },
          });

          map.on("click", "clusters", (e: MapLayerMouseEvent) => {
            const f = e.features?.[0];
            if (!f || f.geometry.type !== "Point") return;
            const src = map.getSource("opps") as GeoJSONSource;
            src.getClusterExpansionZoom(f.properties?.cluster_id, (err, zoom) => {
              if (err) return;
              const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number];
              if (prefersReducedMotion()) map.jumpTo({ center: coords, zoom: zoom ?? 10 });
              else map.easeTo({ center: coords, zoom: zoom ?? 10, duration: 450 });
            });
          });
          map.on("click", "points", (e: MapLayerMouseEvent) => {
            const id = e.features?.[0]?.properties?.id as string | undefined;
            if (id) onSelectRef.current?.(id);
          });
          map.on("click", (e) => {
            const hit = map.queryRenderedFeatures(e.point, { layers: ["points", "clusters"] });
            if (!hit.length) onSelectRef.current?.(null);
          });
          for (const layer of ["clusters", "points"]) {
            map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
            map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
          }
          setReady(true);
        });
        map.on("error", (e) => {
          logger.error("Mapbox error", e?.error);
          // Style/token rejected (401/403): nothing will render, so say so instead of showing a blank canvas.
          const status = (e?.error as { status?: number } | undefined)?.status;
          if (status === 401 || status === 403) setError(UNAVAILABLE);
        });

        ro = new ResizeObserver(() => map.resize());
        ro.observe(containerRef.current);
      } catch (err) {
        logger.error("Failed to load map", err);
        if (!cancelled) setError(UNAVAILABLE);
      }
    })();

    return () => {
      cancelled = true;
      ro?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
      setReady(false);
    };
    // Init once per theme; `cluster` is fixed for a given mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDark]);

  // ── Data ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    (mapRef.current.getSource("opps") as GeoJSONSource | undefined)?.setData(toGeoJSON(points));
  }, [ready, points]);

  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const data: GeoJSON.FeatureCollection = center
      ? {
          type: "FeatureCollection",
          features: [{ type: "Feature", geometry: { type: "Point", coordinates: [center.lng, center.lat] }, properties: {} }],
        }
      : EMPTY;
    (mapRef.current.getSource("me") as GeoJSONSource | undefined)?.setData(data);
  }, [ready, center]);

  // Highlight selected + hovered.
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const ids = [selectedId, hoveredId].filter(Boolean) as string[];
    mapRef.current.setFilter("points-active", ["in", ["get", "id"], ["literal", ids]]);
  }, [ready, selectedId, hoveredId]);

  // Fly to the selected point when it is off-screen.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !selectedId) return;
    const p = points.find((x) => x.id === selectedId);
    if (!p || p.latitude == null || p.longitude == null) return;
    const lngLat: [number, number] = [Number(p.longitude), Number(p.latitude)];
    if (map.getBounds()?.contains(lngLat) && map.getZoom() >= 8) return;
    const opts = { center: lngLat, zoom: Math.max(map.getZoom(), 10), padding: paddingRef.current };
    if (prefersReducedMotion()) map.jumpTo(opts);
    else map.easeTo({ ...opts, duration: 600 });
    // Only when the selection changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, selectedId]);

  // Fit to points when fitKey changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const coords = points
      .filter((p) => p.latitude != null && p.longitude != null)
      .map((p) => [Number(p.longitude), Number(p.latitude)] as [number, number]);
    if (center) coords.push([center.lng, center.lat]);
    if (!coords.length) return;
    let minX = coords[0][0], minY = coords[0][1], maxX = minX, maxY = minY;
    for (const [x, y] of coords) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    map.fitBounds(
      [[minX, minY], [maxX, maxY]],
      { padding: paddingRef.current, maxZoom: 12, duration: prefersReducedMotion() ? 0 : 500 },
    );
    // Only refit when the caller says the result set changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitKey]);

  return (
    <div className={cn("relative overflow-hidden bg-surface", className)}>
      {/* Inline style: mapbox-gl.css sets .mapboxgl-map{position:relative}, which would override a class and collapse the height to 0. */}
      <div ref={containerRef} style={{ position: "absolute", inset: 0 }} role="region" aria-label={ariaLabel} />
      {!ready && !error && (
        <div className="absolute inset-0" aria-hidden="true">
          <Skeleton className="h-full w-full rounded-none" />
        </div>
      )}
      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface-sunken px-6 text-center text-ui text-muted-foreground">
          <MapPinOff className="h-5 w-5" aria-hidden="true" />
          {error}
        </div>
      )}
    </div>
  );
}
