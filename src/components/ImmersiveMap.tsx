import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  List as ListIcon,
  Loader2,
  LocateFixed,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { logger } from "@/lib/logger";
import { fetchSuppressedIds, withoutSuppressed } from "@/lib/suppressedListings";
import { MAP_AVAILABLE } from "@/lib/mapbox";
import { EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import {
  trackFilterChanged,
  trackOpportunitySearch,
  trackOpportunityViewed,
  trackFeature,
  trackOutboundApplyClick,
} from "@/lib/tracking";
import { useAccountGate } from "@/components/opportunities/SignInPrompt";
import { INTENT_EVENTS } from "@/components/opportunities/PendingIntentRunner";
import { gateOn, mapCardAllowed } from "@/lib/accountWall";
import { useSavedOpportunities } from "@/components/opportunities/useSavedOpportunities";
import {
  DEFAULT_RADIUS,
  OPPORTUNITY_TYPES,
  RADIUS_OPTIONS,
  hoursChip,
  displayName,
  formatLocation,
  ensureHttps,
  formatDistance,
  haversineMiles,
  opportunityPath,
  typeBadgeClass,
  typeLabel,
} from "@/components/opportunities/opportunityUtils";

const MapCanvas = lazy(() => import("@/components/opportunities/MapCanvas"));

interface MapOpportunity {
  id: string;
  name: string;
  type: string;
  location: string;
  latitude: number;
  longitude: number;
  slug: string | null;
  state_code?: string | null;
  distance?: number;
}

interface SelectedDetail {
  website: string | null;
  hours_required: string | null;
  avg_rating: number | null;
  review_count: number;
  description: string | null;
}

const BATCH = 1000;
const PAGE_TIMEOUT_MS = 15000;
const WAVE = 4; // concurrent page requests; 27 at once overwhelmed the API (500s)

type PointRow = { id: string; name: string; type: string; location: string; latitude: unknown; longitude: unknown; slug: string | null; state_code: string | null };

async function fetchPage(i: number, withCount: boolean) {
  const run = () =>
    supabase
      .from("opportunities")
      .select("id, name, type, location, latitude, longitude, slug, state_code", withCount ? { count: "exact" } : undefined)
      .not("latitude", "is", null)
      .not("longitude", "is", null)
      .order("id")
      .range(i * BATCH, i * BATCH + BATCH - 1)
      .abortSignal(AbortSignal.timeout(PAGE_TIMEOUT_MS)); // a hung request becomes an error instead of an endless spinner
  const safeRun = async () => {
    try {
      return await run();
    } catch (err) {
      return { data: null, count: null, error: err as Error };
    }
  };
  const res = await safeRun();
  if (!res.error) return res;
  await new Promise((r) => setTimeout(r, 400)); // one retry for transient 5xx
  return safeRun();
}

const toPoint = (r: PointRow): MapOpportunity => ({
  id: r.id,
  name: r.name,
  type: r.type,
  location: r.location,
  latitude: Number(r.latitude),
  longitude: Number(r.longitude),
  slug: r.slug,
  state_code: r.state_code,
});

/**
 * All geocoded opportunities (~26k rows), light columns only. The first page carries the count; the rest load in small waves.
 * `onBatch` gets everything loaded so far after the first page and after each wave, so the map shows places within a moment
 * and "Loading sites…" is gone after the first page instead of after the last of ~27.
 */
async function fetchAllPoints(onBatch: (points: MapOpportunity[]) => void): Promise<{ partial: boolean }> {
  const suppressedRequest = fetchSuppressedIds(); // hidden listings stay off the map, as on the list and the SEO pages
  const first = await fetchPage(0, true);
  if (first.error) throw first.error;
  const suppressed = await suppressedRequest;
  const rows: PointRow[] = [...((first.data as PointRow[] | null) ?? [])];
  const emit = () => onBatch(withoutSuppressed(rows, suppressed).map(toPoint));
  emit();
  const pages = Math.max(1, Math.ceil((first.count ?? rows.length) / BATCH));
  let partial = false;
  for (let start = 1; start < pages; start += WAVE) {
    const wave = await Promise.all(
      Array.from({ length: Math.min(WAVE, pages - start) }, (_, k) => fetchPage(start + k, false)),
    );
    for (const b of wave) {
      if (b.error) {
        partial = true; // keep what loaded; the student can retry
        continue;
      }
      rows.push(...((b.data as PointRow[] | null) ?? []));
    }
    emit();
  }
  return { partial };
}

/** A complete load is kept for the session, so reopening /map does not repeat ~27 requests. "Try again" bypasses it. */
const POINTS_TTL_MS = 15 * 60 * 1000;
let pointsCache: { points: MapOpportunity[]; at: number } | null = null;

const DETAIL_UNAVAILABLE: SelectedDetail = { website: null, hours_required: null, avg_rating: null, review_count: 0, description: null };

const ANY = "any";

/** Full-screen opportunities map (/map). mapbox-gl loads only inside MapCanvas. */
const ImmersiveMap = () => {
  const { user, isGuest } = useAuth();
  const { toast } = useToast();
  const reduceMotion = useReducedMotion();
  const { ensure, gate } = useAccountGate();
  const saved = useSavedOpportunities("map");

  const [points, setPoints] = useState<MapOpportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [partial, setPartial] = useState(false);

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [type, setType] = useState("");
  const [near, setNear] = useState<{ lat: number; lng: number } | null>(null);
  const [radius, setRadius] = useState<number>(DEFAULT_RADIUS);
  const [savedOnly, setSavedOnly] = useState(false);
  const [locating, setLocating] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false); // mobile filters

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SelectedDetail | null>(null);

  // The map can't render without a valid token (or if Mapbox rejects it). Don't download 26k points for nothing,
  // and don't leave "Loading sites…" on screen under the fallback message.
  const [mapDown, setMapDown] = useState(!MAP_AVAILABLE);
  // Nothing useful is left on a dead map, so send the student to the list with a one-line notice.
  const navigate = useNavigate();
  useEffect(() => {
    if (!mapDown) return;
    trackFeature("map", "unavailable_shown", { source: "map_page", token_present: MAP_AVAILABLE });
    navigate("/opportunities?notice=map", { replace: true });
  }, [mapDown, navigate]);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!MAP_AVAILABLE) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setError(null);
    setPartial(false);
    if (attempt === 0 && pointsCache && Date.now() - pointsCache.at < POINTS_TTL_MS) {
      setPoints(pointsCache.points);
      setLoading(false);
      return;
    }
    setLoading(true);
    let gotAny = false;
    let latest: MapOpportunity[] = [];
    fetchAllPoints((p) => {
      if (cancelled) return;
      gotAny = true;
      latest = p;
      setPoints(p);
      setLoading(false);
    })
      .then((r) => {
        if (cancelled) return;
        setPartial(r.partial);
        if (!r.partial && latest.length) pointsCache = { points: latest, at: Date.now() };
      })
      .catch((err) => {
        logger.error("Map data failed", err);
        // A later page failing leaves the places already loaded on the map; only an empty map needs the error.
        if (!cancelled && !gotAny) setError("Couldn't load opportunities.");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const filtered = useMemo(() => {
    const q = debouncedQuery.toLowerCase();
    let list = points;
    if (type) list = list.filter((p) => p.type === type);
    if (savedOnly) list = list.filter((p) => saved.savedIds.has(p.id));
    if (q) list = list.filter((p) => p.name.toLowerCase().includes(q) || p.location.toLowerCase().includes(q));
    if (near) {
      list = list
        .map((p) => ({ ...p, distance: haversineMiles(near.lat, near.lng, p.latitude, p.longitude) }))
        .filter((p) => (p.distance ?? 0) <= radius)
        .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
    }
    return list;
  }, [points, type, savedOnly, saved.savedIds, debouncedQuery, near, radius]);

  // Search tracking (debounced by debouncedQuery).
  const lastTracked = useRef("");
  useEffect(() => {
    if (loading || debouncedQuery.length < 2 || lastTracked.current === debouncedQuery) return;
    lastTracked.current = debouncedQuery;
    trackOpportunitySearch(debouncedQuery, filtered.length, { source: "map", filters: { type: type || null, near: !!near } });
  }, [debouncedQuery, filtered.length, loading, type, near]);

  const selected = useMemo(() => points.find((p) => p.id === selectedId) ?? null, [points, selectedId]);
  // A new search or filter makes the open place sheet stale: close it (it is also closed when the place is no longer in the results).
  useEffect(() => {
    setSelectedId(null);
  }, [debouncedQuery, type, savedOnly, near, radius]);
  useEffect(() => {
    if (selectedId && !loading && !filtered.some((p) => p.id === selectedId)) setSelectedId(null);
  }, [filtered, selectedId, loading]);
  const selectedDistance = selected && near ? haversineMiles(near.lat, near.lng, selected.latitude, selected.longitude) : null;

  // Account gate: three place cards per session are free; the fourth asks for an account (then opens by itself after sign-up).
  const handleSelect = useCallback(
    (id: string | null, force = false) => {
      if (id && !force && !user && gateOn() && !mapCardAllowed(id)) {
        ensure("see more places on the map", { trigger: "map_card", pending: { action: "open_map", opportunityId: id } });
        return;
      }
      setSelectedId(id);
      if (id) trackOpportunityViewed(id, { source: "map" });
    },
    [user, ensure],
  );
  useEffect(() => {
    const onOpen = (e: Event) => {
      const id = (e as CustomEvent).detail;
      if (typeof id === "string") handleSelect(id, true);
    };
    window.addEventListener(INTENT_EVENTS.openMapCard, onOpen);
    return () => window.removeEventListener(INTENT_EVENTS.openMapCard, onOpen);
  }, [handleSelect]);

  useEffect(() => {
    setDetail(null);
    if (!selectedId) return;
    let cancelled = false;
    supabase
      .from("opportunities_with_ratings")
      .select("website, hours_required, avg_rating, review_count, description")
      .eq("id", selectedId)
      .maybeSingle()
      .then(({ data, error: detailError }) => {
        if (cancelled) return;
        if (detailError || !data) {
          setDetail(DETAIL_UNAVAILABLE);
          return;
        }
        setDetail({
          website: data.website,
          hours_required: data.hours_required,
          avg_rating: data.avg_rating != null ? Number(data.avg_rating) : null,
          review_count: Number(data.review_count ?? 0),
          description: data.description,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const requestLocation = () => {
    if (!navigator.geolocation) {
      toast({ title: "Location isn't available", description: "Search by city instead." });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setNear({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        trackFilterChanged("location", "geolocation", { source: "map" });
      },
      () => {
        setLocating(false);
        toast({ title: "Couldn't get your location", description: "Allow location access in your browser, or search by city." });
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
    );
  };

  const changeType = (v: string) => {
    const value = v === ANY ? "" : v;
    setType(value);
    trackFilterChanged("type", value || "all", { source: "map" });
  };
  const changeRadius = (v: string) => {
    setRadius(Number(v));
    trackFilterChanged("radius", Number(v), { source: "map" });
  };
  const toggleSavedOnly = () => {
    if (!ensure("see your saved opportunities", { trigger: "saved_only" })) return;
    setSavedOnly((s) => {
      trackFilterChanged("saved_only", !s, { source: "map" });
      return !s;
    });
  };
  const toggleSave = (id: string) => {
    if (!ensure(saved.savedIds.has(id) ? "manage saved opportunities" : "save opportunities", { saveOpportunityId: id })) return;
    void saved.toggle(id);
  };

  const hasTabBar = !!user || isGuest;
  const fitKey = `${type}|${savedOnly}|${debouncedQuery}|${near ? `${near.lat},${near.lng},${radius}` : ""}|${loading}`;
  const nearestList = near ? filtered.slice(0, 25) : [];

  const filtersUI = (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value.slice(0, 100))}
          placeholder="Search by name or city"
          aria-label="Search the map by name or city"
          className="pl-9"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Select value={type || ANY} onValueChange={changeType}>
          <SelectTrigger className="h-9 w-[8.5rem]" aria-label="Filter by type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>All types</SelectItem>
            {OPPORTUNITY_TYPES.map((t) => (
              <SelectItem key={t.value} value={t.value}>
                {t.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {near ? (
          <div className="flex items-center gap-1 rounded-md border border-border-strong bg-primary-soft pl-2.5 text-ui text-foreground">
            <LocateFixed className="h-4 w-4 text-primary" strokeWidth={1.75} aria-hidden="true" />
            <Select value={String(radius)} onValueChange={changeRadius}>
              <SelectTrigger className="h-8 w-[5.5rem] border-0 bg-transparent px-1.5 shadow-none" aria-label="Radius">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RADIUS_OPTIONS.map((r) => (
                  <SelectItem key={r} value={String(r)}>
                    {r} mi
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <button
              type="button"
              onClick={() => {
                setNear(null);
                trackFilterChanged("location", "cleared", { source: "map" });
              }}
              className="mr-1 inline-flex h-7 w-7 items-center justify-center rounded-sm hover:bg-accent"
              aria-label="Stop filtering by your location"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        ) : (
          <Button variant="outline" size="sm" onClick={requestLocation} disabled={locating} className="h-9 gap-1.5">
            {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
            Use my location
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={toggleSavedOnly}
          aria-pressed={savedOnly}
          className={cn("h-9", savedOnly && "bg-primary-soft hover:bg-primary-soft")}
        >
          <Bookmark strokeWidth={1.75} />
          Saved only
        </Button>
      </div>
      <p className="text-ui text-muted-foreground" aria-live="polite">
        {mapDown ? (
          <>
            The map is unavailable right now.{" "}
            <Link to="/opportunities" className="link">
              Browse the list
            </Link>
          </>
        ) : loading ? (
          "Loading sites…"
        ) : error ? (
          <span className="text-destructive">
            {error}{" "}
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="link">
              Try again
            </button>
          </span>
        ) : (
          <>
            <span className="font-medium tabular-nums text-foreground">{filtered.length.toLocaleString()}</span>{" "}
            {filtered.length === 1 ? "place" : "places"}
            {near ? ` within ${radius} mi` : " on the map"}
            {partial && (
              <>
                {". Some places didn't load. "}
                <button type="button" onClick={() => setAttempt((n) => n + 1)} className="link">
                  Try again
                </button>
              </>
            )}
          </>
        )}
      </p>
    </div>
  );

  const selectedCard = selected && (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-sans text-h4 font-semibold leading-snug text-foreground">{displayName(selected.name)}</h2>
          <p className="mt-0.5 text-meta text-muted-foreground">
            <span className={typeBadgeClass(selected.type)}>{typeLabel(selected.type)}</span> · {formatLocation(selected.location, selected.state_code)}
            {formatDistance(selectedDistance) && <> · <span className="tabular-nums">{formatDistance(selectedDistance)}</span></>}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSelectedId(null)}
          className="-mr-1 -mt-1 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label="Close"
        >
          <X className="h-5 w-5" strokeWidth={1.75} />
        </button>
      </div>
      {detail ? (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-meta text-muted-foreground">
          {hoursChip(detail.hours_required) && <span className="tabular-nums">{hoursChip(detail.hours_required)}</span>}
          {detail.review_count > 0 && detail.avg_rating != null && (
            <span className="tabular-nums">
              {detail.avg_rating.toFixed(1)}
              <span className="sr-only"> out of 5</span> rating ({detail.review_count})
            </span>
          )}
        </div>
      ) : (
        <Skeleton className="h-4 w-40" />
      )}
      <div className="grid grid-cols-[auto_1fr] gap-2">
        <Button
          variant="outline"
          size="icon"
          onClick={() => toggleSave(selected.id)}
          disabled={saved.pendingIds.has(selected.id)}
          aria-pressed={saved.savedIds.has(selected.id)}
          aria-label="Save"
          title={saved.savedIds.has(selected.id) ? "Saved" : "Save"}
        >
          {saved.pendingIds.has(selected.id) ? (
            <Loader2 className="animate-spin" />
          ) : saved.savedIds.has(selected.id) ? (
            <BookmarkCheck className="text-primary" strokeWidth={1.75} />
          ) : (
            <Bookmark strokeWidth={1.75} />
          )}
        </Button>
        <Button asChild>
          <Link to={opportunityPath(selected)} state={{ from: "map" }}>
            View details
          </Link>
        </Button>
      </div>
      {detail?.website && (
        <a
          href={ensureHttps(detail.website)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackOutboundApplyClick(selected.id, ensureHttps(detail.website!), { source: "map", label: "website" })}
          className="link inline-flex items-center gap-1.5 text-ui"
        >
          Visit website <ExternalLink className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      )}
    </div>
  );

  return (
    <div
      className="fixed inset-x-0 top-nav overflow-hidden bg-background"
      style={{ bottom: hasTabBar ? "calc(56px + env(safe-area-inset-bottom))" : 0 }}
    >
      <Suspense fallback={<div className="skeleton-shimmer absolute inset-0" aria-hidden="true" />}>
        <MapCanvas
          className="absolute inset-0"
          points={filtered}
          selectedId={selectedId}
          onSelect={handleSelect}
          center={near}
          onUnavailable={() => setMapDown(true)}
          fitKey={fitKey}
          padding={{ top: 64, right: 64, bottom: 64, left: 64 }}
        />
      </Suspense>

      {/* Desktop panel */}
      <div className="absolute left-4 top-4 hidden max-h-[calc(100%-2rem)] w-[22rem] flex-col gap-3 md:flex">
        <div className="rounded-lg border border-border bg-surface p-4 shadow-md">
          <h1 className="mb-3 font-sans text-h4 font-semibold">Places on the map</h1>
          {filtersUI}
        </div>
        {selectedCard ? (
          <div className="rounded-lg border border-border bg-surface p-4 shadow-md">{selectedCard}</div>
        ) : nearestList.length > 0 ? (
          <div className="min-h-0 overflow-y-auto rounded-lg border border-border bg-surface shadow-md">
            <p className="border-b border-border px-4 py-2 text-ui font-semibold text-foreground">Nearest to you</p>
            <ul className="divide-y divide-border">
              {nearestList.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(p.id)}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-[background-color] duration-150 hover:bg-accent"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-ui font-semibold text-foreground">{displayName(p.name)}</span>
                      <span className="block truncate text-meta text-muted-foreground">
                        <span className="text-indigo">{typeLabel(p.type)}</span> · {formatLocation(p.location, p.state_code)}
                      </span>
                    </span>
                    <span className="shrink-0 text-meta tabular-nums text-muted-foreground">{formatDistance(p.distance)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <Button variant="outline" asChild className="self-start shadow-md">
          <Link to="/opportunities">
            <ListIcon strokeWidth={1.75} /> Show as a list
          </Link>
        </Button>
      </div>

      {/* Mobile top bar */}
      <div className="absolute inset-x-3 top-3 md:hidden">
        <div className="flex items-center gap-2 rounded-lg border border-border bg-surface p-2 shadow-md">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value.slice(0, 100))}
              placeholder="Search name or city"
              aria-label="Search the map by name or city"
              className="h-9 border-0 bg-transparent pl-9 shadow-none"
            />
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setPanelOpen((o) => !o)}
            aria-expanded={panelOpen}
            aria-label="Filters"
            className={cn("h-9 w-9", panelOpen && "bg-accent")}
          >
            <SlidersHorizontal strokeWidth={1.75} />
          </Button>
          <Button variant="ghost" size="icon" asChild className="h-9 w-9">
            <Link to="/opportunities" aria-label="List view">
              <ListIcon strokeWidth={1.75} />
            </Link>
          </Button>
        </div>
        <AnimatePresence initial={false}>
          {panelOpen && (
            <motion.div
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15, ease: EASE_OUT }}
              className="mt-2 rounded-lg border border-border bg-surface p-3 shadow-md"
            >
              {filtersUI}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mobile bottom sheet */}
      <AnimatePresence>
        {selected && (
          <motion.div
            key={selected.id}
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15, ease: EASE_OUT }}
            className="absolute inset-x-0 bottom-0 z-10 rounded-t-lg border-t border-border bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-lg md:hidden"
            role="dialog"
            aria-label={displayName(selected.name)}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border-strong" aria-hidden="true" />
            {selectedCard}
          </motion.div>
        )}
      </AnimatePresence>

      {gate}
    </div>
  );
};

export default ImmersiveMap;
