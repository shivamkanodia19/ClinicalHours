import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Bookmark,
  BookmarkCheck,
  Clock,
  ExternalLink,
  List as ListIcon,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  SlidersHorizontal,
  Star,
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
import { EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import {
  trackFilterChanged,
  trackOpportunitySearch,
  trackOpportunityViewed,
  trackOutboundApplyClick,
} from "@/lib/tracking";
import { useAccountGate } from "@/components/opportunities/SignInPrompt";
import { useSavedOpportunities } from "@/components/opportunities/useSavedOpportunities";
import {
  DEFAULT_RADIUS,
  OPPORTUNITY_TYPES,
  RADIUS_OPTIONS,
  cleanHours,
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

/** All geocoded opportunities, light columns only (~9.5k rows), fetched in parallel batches. */
async function fetchAllPoints(): Promise<MapOpportunity[]> {
  const { count, error } = await supabase
    .from("opportunities")
    .select("id", { count: "exact", head: true })
    .not("latitude", "is", null)
    .not("longitude", "is", null);
  if (error) throw error;
  const pages = Math.max(1, Math.ceil((count ?? 0) / BATCH));
  const batches = await Promise.all(
    Array.from({ length: pages }, (_, i) =>
      supabase
        .from("opportunities")
        .select("id, name, type, location, latitude, longitude, slug")
        .not("latitude", "is", null)
        .not("longitude", "is", null)
        .order("id")
        .range(i * BATCH, i * BATCH + BATCH - 1),
    ),
  );
  const out: MapOpportunity[] = [];
  for (const b of batches) {
    if (b.error) throw b.error;
    for (const r of b.data ?? []) {
      out.push({
        id: r.id,
        name: r.name,
        type: r.type,
        location: r.location,
        latitude: Number(r.latitude),
        longitude: Number(r.longitude),
        slug: r.slug,
      });
    }
  }
  return out;
}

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

  useEffect(() => {
    let cancelled = false;
    fetchAllPoints()
      .then((p) => !cancelled && setPoints(p))
      .catch((err) => {
        logger.error("Map data failed", err);
        if (!cancelled) setError("Couldn't load opportunities.");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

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
  const selectedDistance = selected && near ? haversineMiles(near.lat, near.lng, selected.latitude, selected.longitude) : null;

  const handleSelect = useCallback((id: string | null) => {
    setSelectedId(id);
    if (id) trackOpportunityViewed(id, { source: "map" });
  }, []);

  useEffect(() => {
    setDetail(null);
    if (!selectedId) return;
    let cancelled = false;
    supabase
      .from("opportunities_with_ratings")
      .select("website, hours_required, avg_rating, review_count, description")
      .eq("id", selectedId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data) return;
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
    if (!ensure("see your saved opportunities")) return;
    setSavedOnly((s) => {
      trackFilterChanged("saved_only", !s, { source: "map" });
      return !s;
    });
  };
  const toggleSave = (id: string) => {
    if (!ensure(saved.savedIds.has(id) ? "manage saved opportunities" : "save opportunities")) return;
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
          <div className="flex items-center gap-1 rounded-[0.625rem] border border-primary/30 bg-primary/10 pl-2.5 text-sm text-brand-soft">
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            <Select value={String(radius)} onValueChange={changeRadius}>
              <SelectTrigger className="h-8 w-[5.5rem] border-0 bg-transparent px-1.5 text-brand-soft shadow-none focus:ring-0" aria-label="Radius">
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
              className="mr-1 inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Stop filtering by your location"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <Button variant="outline" size="sm" onClick={requestLocation} disabled={locating} className="h-9 gap-1.5">
            {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
            Use my location
          </Button>
        )}
        <Button
          variant={savedOnly ? "secondary" : "outline"}
          size="sm"
          onClick={toggleSavedOnly}
          aria-pressed={savedOnly}
          className="h-9 gap-1.5"
        >
          <Bookmark className="h-4 w-4" />
          Saved
        </Button>
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {loading ? (
          "Loading sites…"
        ) : (
          <>
            <span className="font-medium tabular-nums text-foreground">{filtered.length.toLocaleString()}</span>{" "}
            {filtered.length === 1 ? "site" : "sites"}
            {near ? ` within ${radius} mi` : " on the map"}
          </>
        )}
      </p>
    </div>
  );

  const selectedCard = selected && (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium", typeBadgeClass(selected.type))}>
            {typeLabel(selected.type)}
          </span>
          <h2 className="mt-1.5 font-display text-base font-semibold leading-snug">{selected.name}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              {selected.location}
            </span>
            {formatDistance(selectedDistance) && <span className="tabular-nums text-brand-soft">{formatDistance(selectedDistance)}</span>}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSelectedId(null)}
          className="-mr-1 -mt-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {detail ? (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {cleanHours(detail.hours_required) && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {cleanHours(detail.hours_required)}
            </span>
          )}
          {detail.review_count > 0 && detail.avg_rating != null && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Star className="h-3.5 w-3.5 fill-warning text-warning" aria-hidden="true" />
              {detail.avg_rating.toFixed(1)} ({detail.review_count})
            </span>
          )}
        </div>
      ) : (
        <Skeleton className="h-4 w-40" />
      )}
      <div className="grid grid-cols-[auto_1fr] gap-2">
        <Button
          variant={saved.savedIds.has(selected.id) ? "secondary" : "outline"}
          size="icon"
          onClick={() => toggleSave(selected.id)}
          disabled={saved.pendingIds.has(selected.id)}
          aria-pressed={saved.savedIds.has(selected.id)}
          aria-label={saved.savedIds.has(selected.id) ? "Remove from saved" : "Save"}
        >
          {saved.savedIds.has(selected.id) ? <BookmarkCheck className="h-4 w-4 text-brand-soft" /> : <Bookmark className="h-4 w-4" />}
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
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-soft underline-offset-4 hover:underline"
        >
          Visit website <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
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
          fitKey={fitKey}
          padding={{ top: 64, right: 64, bottom: 64, left: 64 }}
        />
      </Suspense>

      {/* Desktop panel */}
      <div className="absolute left-4 top-4 hidden max-h-[calc(100%-2rem)] w-[22rem] flex-col gap-3 md:flex">
        <div className="glass rounded-2xl border border-border-strong p-4 shadow-elev-lg">
          <h1 className="mb-3 text-lg font-semibold">Opportunity map</h1>
          {filtersUI}
          {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
        </div>
        {selectedCard ? (
          <div className="glass rounded-2xl border border-border-strong p-4 shadow-elev-lg">{selectedCard}</div>
        ) : nearestList.length > 0 ? (
          <div className="glass min-h-0 overflow-y-auto rounded-2xl border border-border-strong p-2 shadow-elev-lg">
            <p className="px-2 pb-1 pt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Nearest to you</p>
            <ul>
              {nearestList.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(p.id)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {typeLabel(p.type)} · {p.location}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatDistance(p.distance)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <Button variant="outline" asChild className="glass self-start">
          <Link to="/opportunities">
            <ListIcon className="h-4 w-4" /> List view
          </Link>
        </Button>
      </div>

      {/* Mobile top bar */}
      <div className="absolute inset-x-3 top-3 md:hidden">
        <div className="glass flex items-center gap-2 rounded-2xl border border-border-strong p-2 shadow-elev-lg">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value.slice(0, 100))}
              placeholder="Search name or city"
              aria-label="Search the map by name or city"
              className="h-9 border-0 bg-transparent pl-9 shadow-none focus-visible:ring-0"
            />
          </div>
          <Button
            variant={panelOpen ? "secondary" : "ghost"}
            size="icon"
            onClick={() => setPanelOpen((o) => !o)}
            aria-expanded={panelOpen}
            aria-label="Filters"
            className="h-9 w-9"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" asChild className="h-9 w-9">
            <Link to="/opportunities" aria-label="List view">
              <ListIcon className="h-4 w-4" />
            </Link>
          </Button>
        </div>
        <AnimatePresence initial={false}>
          {panelOpen && (
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
              className="glass mt-2 rounded-2xl border border-border-strong p-3 shadow-elev-lg"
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
            initial={reduceMotion ? false : { y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { y: 24, opacity: 0 }}
            transition={{ duration: 0.25, ease: EASE_OUT }}
            className="absolute inset-x-0 bottom-0 z-10 rounded-t-2xl border-t border-border-strong bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-elev-lg md:hidden"
            role="dialog"
            aria-label={selected.name}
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
