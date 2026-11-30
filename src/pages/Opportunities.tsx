import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ChevronDown,
  List,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  RotateCcw,
  Search,
  SearchX,
  WifiOff,
  X,
} from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HospitalCard, HospitalCardSkeleton } from "@/components/HospitalCard";
import { useAccountGate } from "@/components/opportunities/SignInPrompt";
import { useSavedOpportunities } from "@/components/opportunities/useSavedOpportunities";
import { useOpportunitySearch, type OpportunityFilters } from "@/components/opportunities/useOpportunitySearch";
import {
  DEFAULT_RADIUS,
  OPPORTUNITY_TYPES,
  RADIUS_OPTIONS,
  STATE_NAME_BY_ABBR,
  STATE_OPTIONS,
  formatNear,
  opportunityPath,
  parseNear,
  typeLabel,
} from "@/components/opportunities/opportunityUtils";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { trackFilterChanged, trackOpportunitySearch, trackOpportunityViewed } from "@/lib/tracking";
import { EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { Opportunity } from "@/types";

const MapCanvas = lazy(() => import("@/components/opportunities/MapCanvas"));

const MAP_PREF_KEY = "ch_opps_show_map";
const ANY = "any";

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query).matches : false,
  );
  useEffect(() => {
    if (!window.matchMedia) return;
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

function readMapPref(): boolean {
  try {
    return localStorage.getItem(MAP_PREF_KEY) !== "0";
  } catch {
    return true;
  }
}

const Opportunities = () => {
  const [params, setParams] = useSearchParams();
  const { toast } = useToast();
  const reduceMotion = useReducedMotion();
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  // ── Filters (URL is the source of truth) ───────────────────────────
  const rawType = params.get("type") ?? "";
  const type = OPPORTUNITY_TYPES.some((t) => t.value === rawType) ? rawType : "";
  const rawState = (params.get("state") ?? "").toUpperCase();
  const stateCode = STATE_NAME_BY_ABBR[rawState] ? rawState : "";
  const near = parseNear(params.get("near"));
  const radiusParam = Number(params.get("radius"));
  const radius = (RADIUS_OPTIONS as readonly number[]).includes(radiusParam) ? radiusParam : DEFAULT_RADIUS;
  const q = (params.get("q") ?? "").slice(0, 100);
  const view = params.get("view") === "map" ? "map" : "list";

  const filters: OpportunityFilters = useMemo(
    () => ({ q, type, state: near ? "" : stateCode, near, radius }),
    // near is a fresh object per render; key on its string form
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q, type, stateCode, params.get("near"), radius],
  );
  const filterKey = JSON.stringify(filters);
  const hasFilters = Boolean(q || type || stateCode || near);

  const updateParams = useCallback(
    (patch: Record<string, string | null>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (v == null || v === "") next.delete(k);
            else next.set(k, v);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  // ── Search input (debounced into ?q) ───────────────────────────────
  const [searchInput, setSearchInput] = useState(q);
  const lastPushedQ = useRef(q);
  useEffect(() => {
    // External navigation (e.g. command palette) changed ?q.
    if (q !== lastPushedQ.current) {
      lastPushedQ.current = q;
      setSearchInput(q);
    }
  }, [q]);
  useEffect(() => {
    const next = searchInput.trim();
    if (next === q) return;
    const t = setTimeout(() => {
      lastPushedQ.current = next;
      updateParams({ q: next || null });
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput, q, updateParams]);

  // ── Data ───────────────────────────────────────────────────────────
  const { results, total, loading, loadingMore, hasMore, error, loadMore, retry } = useOpportunitySearch(filters);
  const { ensure, gate } = useAccountGate();
  const { user, isGuest } = useAuth();
  const hasTabBar = !!user || isGuest;
  const saved = useSavedOpportunities("list");

  const [catalogTotal, setCatalogTotal] = useState<number | null>(null);
  useEffect(() => {
    supabase
      .from("opportunities")
      .select("id", { count: "exact", head: true })
      .then(({ count }) => setCatalogTotal(count ?? null));
  }, []);

  // Which results also have internal positions ("Apply on ClinicalHours").
  const [directApplyIds, setDirectApplyIds] = useState<Set<string>>(new Set());
  const hospitalIdsKey = results.map((o) => o.hospital_id).filter(Boolean).join(",");
  useEffect(() => {
    const ids = hospitalIdsKey ? hospitalIdsKey.split(",") : [];
    if (!ids.length) {
      setDirectApplyIds(new Set());
      return;
    }
    let cancelled = false;
    supabase
      .from("hospital_pages")
      .select("hospital_id, hospital_positions!inner(id)")
      .in("hospital_id", ids)
      .eq("hospital_positions.status", "active")
      .then(({ data }) => {
        if (cancelled) return;
        setDirectApplyIds(new Set((data ?? []).map((p: { hospital_id: string | null }) => p.hospital_id).filter(Boolean) as string[]));
      });
    return () => {
      cancelled = true;
    };
  }, [hospitalIdsKey]);

  // ── Tracking: one search event per settled query ───────────────────
  const trackedSearchKey = useRef<string | null>(null);
  useEffect(() => {
    if (loading || error || q.trim().length < 2) return;
    if (trackedSearchKey.current === filterKey) return;
    trackedSearchKey.current = filterKey;
    trackOpportunitySearch(q, total ?? results.length, {
      filters: { type: type || null, state: stateCode || null, near: Boolean(near), radius: near ? radius : null },
      source: "list",
    });
  }, [loading, error, q, filterKey, total, results.length, type, stateCode, near, radius]);

  // ── Map state ──────────────────────────────────────────────────────
  const [showMapPref, setShowMapPref] = useState(readMapPref);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const mapVisible = isDesktop ? showMapPref : view === "map";
  const selected = results.find((r) => r.id === selectedId) ?? null;

  useEffect(() => setSelectedId(null), [filterKey]);

  const toggleDesktopMap = () => {
    setShowMapPref((v) => {
      try {
        localStorage.setItem(MAP_PREF_KEY, v ? "0" : "1");
      } catch {
        /* storage unavailable */
      }
      return !v;
    });
  };

  const handleMapSelect = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      if (!id) return;
      trackOpportunityViewed(id, { source: "map" });
      if (window.matchMedia?.("(min-width: 1024px)").matches) {
        document.getElementById(`opp-${id}`)?.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
      }
    },
    [reduceMotion],
  );

  // ── Filter handlers ────────────────────────────────────────────────
  const setType = (v: string) => {
    const value = v === ANY ? "" : v;
    updateParams({ type: value || null });
    trackFilterChanged("type", value || "all", { source: "list" });
  };
  const setStateFilter = (v: string) => {
    const value = v === ANY ? "" : v;
    updateParams({ state: value || null, near: null, radius: null });
    trackFilterChanged("state", value || "any", { source: "list" });
  };
  const setRadius = (v: string) => {
    updateParams({ radius: v });
    trackFilterChanged("radius", Number(v), { source: "list" });
  };
  const clearNear = () => {
    updateParams({ near: null, radius: null });
    trackFilterChanged("location", "cleared", { source: "list" });
  };
  const clearAll = () => {
    setSearchInput("");
    lastPushedQ.current = "";
    updateParams({ q: null, type: null, state: null, near: null, radius: null });
  };

  const [locating, setLocating] = useState(false);
  const requestLocation = () => {
    if (!navigator.geolocation) {
      toast({ title: "Location isn't available", description: "Pick a state or search by city instead." });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        updateParams({
          near: formatNear({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          radius: String(radius),
          state: null,
        });
        trackFilterChanged("location", "geolocation", { source: "list" });
      },
      () => {
        setLocating(false);
        toast({
          title: "Couldn't get your location",
          description: "Allow location access in your browser, or pick a state or search by city.",
        });
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
    );
  };

  const handleToggleSave = useCallback(
    (id: string) => {
      if (!ensure(saved.savedIds.has(id) ? "manage saved opportunities" : "save opportunities")) return;
      void saved.toggle(id);
    },
    [ensure, saved],
  );

  // ── Copy ───────────────────────────────────────────────────────────
  const countLabel = (() => {
    if (loading && !results.length) return "Searching…";
    if (near) return `${results.length}${hasMore ? "+" : ""} within ${radius} mi of you`;
    const n = total ?? results.length;
    return `${n.toLocaleString()} ${n === 1 ? "opportunity" : "opportunities"}`;
  })();
  const sortLabel = near ? "Nearest first" : "A–Z";

  const headline = stateCode
    ? `Clinical opportunities in ${STATE_NAME_BY_ABBR[stateCode]}`
    : "Clinical volunteering & shadowing opportunities";

  const mapPoints = results;

  return (
    <PageShell contained={false} footer={view !== "map" || isDesktop} mainClassName="!pb-24 md:!pb-12">
      <SEO
        title={stateCode ? `Clinical volunteering in ${STATE_NAME_BY_ABBR[stateCode]}` : "Find clinical volunteering & shadowing opportunities"}
        description={`Search ${catalogTotal ? catalogTotal.toLocaleString() : "thousands of"} hospitals, clinics, hospices and EMT programs that accept pre-med, pre-PA and pre-nursing volunteers. Filter by type, state and distance. Free.`}
        path="/opportunities"
        jsonLd={[
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: "https://www.clinicalhours.org/" },
              { "@type": "ListItem", position: 2, name: "Opportunities", item: "https://www.clinicalhours.org/opportunities" },
            ],
          },
        ]}
      />

      {/* ── Header ───────────────────────────────────────────────── */}
      <div className="container">
        <p className="eyebrow">Explore</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{headline}</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
          {catalogTotal ? (
            <>
              <span className="tabular-nums text-foreground">{catalogTotal.toLocaleString()}</span> hospitals, clinics,
              hospices and EMT programs. Free to browse, save and track.
            </>
          ) : (
            "Hospitals, clinics, hospices and EMT programs. Free to browse, save and track."
          )}
        </p>
      </div>

      {/* ── Filter bar ───────────────────────────────────────────── */}
      <div className="glass sticky top-nav z-30 mt-5 border-y border-border">
        <div className="container flex flex-col gap-2 py-3 lg:h-[4.25rem] lg:flex-row lg:items-center lg:py-0">
          <form
            role="search"
            className="relative flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              const next = searchInput.trim();
              lastPushedQ.current = next;
              updateParams({ q: next || null });
              (document.activeElement as HTMLElement | null)?.blur();
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              inputMode="search"
              enterKeyHint="search"
              placeholder="Search by name or city"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value.slice(0, 100))}
              className="pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden"
              maxLength={100}
              aria-label="Search opportunities by name or city"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </form>

          <div className="flex gap-2 overflow-x-auto scrollbar-none lg:overflow-visible">
            <Select value={type || ANY} onValueChange={setType}>
              <SelectTrigger className="h-10 w-[8.5rem] shrink-0" aria-label="Filter by type">
                <SelectValue placeholder="All types" />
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
              <div className="flex shrink-0 items-center gap-1 rounded-[0.625rem] border border-primary/30 bg-primary/10 pl-3 text-sm text-brand-soft">
                <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="whitespace-nowrap">Near you</span>
                <Select value={String(radius)} onValueChange={setRadius}>
                  <SelectTrigger className="h-8 w-[5.75rem] border-0 bg-transparent px-2 text-brand-soft shadow-none focus:ring-0" aria-label="Search radius">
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
                  onClick={clearNear}
                  className="mr-1 inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="Stop searching near your location"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <>
                <Select value={stateCode || ANY} onValueChange={setStateFilter}>
                  <SelectTrigger className="h-10 w-[9.5rem] shrink-0" aria-label="Filter by state">
                    <SelectValue placeholder="Any state" />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    <SelectItem value={ANY}>Any state</SelectItem>
                    {STATE_OPTIONS.map((s) => (
                      <SelectItem key={s.abbr} value={s.abbr}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button type="button" variant="outline" onClick={requestLocation} disabled={locating} className="h-10 shrink-0 gap-1.5">
                  {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
                  Use my location
                </Button>
              </>
            )}

            <Button
              type="button"
              variant="outline"
              onClick={toggleDesktopMap}
              className="hidden h-10 shrink-0 gap-1.5 lg:inline-flex"
              aria-pressed={showMapPref}
            >
              <MapIcon className="h-4 w-4" />
              {showMapPref ? "Hide map" : "Show map"}
            </Button>
          </div>
        </div>
      </div>

      {/* ── Results ──────────────────────────────────────────────── */}
      <div
        className={cn(
          "container pt-5",
          isDesktop && showMapPref && "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)] lg:gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]",
        )}
      >
        <section aria-label="Results" className={cn(!isDesktop && view === "map" && "hidden", !showMapPref && "mx-auto max-w-3xl")}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              <span className="font-medium text-foreground tabular-nums">{countLabel}</span>
              {!loading && results.length > 0 && <span> · {sortLabel}</span>}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:underline"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            )}
          </div>

          {error && !results.length ? (
            <EmptyState
              icon={WifiOff}
              title="Couldn't load opportunities"
              description={error}
              action={
                <Button variant="outline" onClick={() => void retry()}>
                  Try again
                </Button>
              }
            />
          ) : loading && !results.length ? (
            <div className="space-y-3" role="status" aria-label="Loading opportunities">
              {Array.from({ length: 6 }).map((_, i) => (
                <HospitalCardSkeleton key={i} />
              ))}
            </div>
          ) : !results.length ? (
            <EmptyState
              icon={SearchX}
              title={q ? `No matches for “${q}”` : "No opportunities match these filters"}
              description="Try a nearby city, a wider radius, or fewer filters."
              action={
                <>
                  {near && radius < 250 && (
                    <Button
                      variant="outline"
                      onClick={() => setRadius(String(RADIUS_OPTIONS.find((r) => r > radius) ?? 250))}
                    >
                      Widen to {RADIUS_OPTIONS.find((r) => r > radius) ?? 250} mi
                    </Button>
                  )}
                  {stateCode && (
                    <Button variant="outline" onClick={() => setStateFilter(ANY)}>
                      Search all states
                    </Button>
                  )}
                  {type && (
                    <Button variant="outline" onClick={() => setType(ANY)}>
                      All types
                    </Button>
                  )}
                  <Button onClick={clearAll}>Clear all filters</Button>
                </>
              }
            />
          ) : (
            <>
              <div className={cn("space-y-3 transition-opacity duration-200", loading && "opacity-60")}>
                {results.map((opp, i) => (
                  <HospitalCard
                    key={opp.id}
                    opportunity={opp}
                    position={i}
                    isSaved={saved.savedIds.has(opp.id)}
                    isSavedLoading={saved.loading}
                    isSaving={saved.pendingIds.has(opp.id)}
                    isActive={selectedId === opp.id}
                    hasDirectApply={opp.hospital_id ? directApplyIds.has(opp.hospital_id) : false}
                    onToggleSave={handleToggleSave}
                    onHover={isDesktop && showMapPref ? setHoveredId : undefined}
                  />
                ))}
              </div>
              {hasMore && (
                <div className="flex justify-center pt-5">
                  <Button variant="outline" onClick={() => void loadMore()} disabled={loadingMore} className="min-w-[11rem] gap-2">
                    {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronDown className="h-4 w-4" />}
                    {loadingMore ? "Loading…" : "Show more"}
                  </Button>
                </div>
              )}
              {error && results.length > 0 && <p className="pt-3 text-center text-sm text-destructive">{error}</p>}
              {!hasMore && results.length > 12 && (
                <p className="pt-6 text-center text-sm text-muted-foreground">
                  That's everything. Can't find a site?{" "}
                  <Link to="/contact" className="text-brand-soft underline-offset-4 hover:underline">
                    Tell us
                  </Link>
                  .
                </p>
              )}
            </>
          )}
        </section>

        {mapVisible && (
          <aside
            aria-label="Map"
            className={cn(
              isDesktop
                ? "sticky top-[calc(var(--nav-height)+4.25rem+1.25rem)] h-[calc(100dvh-var(--nav-height)-4.25rem-2.5rem)] overflow-hidden rounded-2xl border border-border shadow-elev-sm"
                : "relative -mx-4 h-[calc(100dvh-var(--nav-height)-12rem)] min-h-[22rem] overflow-hidden border-y border-border sm:mx-0 sm:rounded-2xl sm:border",
            )}
          >
            <Suspense fallback={<div className="skeleton-shimmer absolute inset-0" aria-hidden="true" />}>
              <MapCanvas
                className="absolute inset-0"
                points={mapPoints}
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={handleMapSelect}
                center={near}
                fitKey={`${filterKey}|${results.length > 0 ? results[0].id : ""}`}
              />
            </Suspense>
            {near && hasMore && (
              <div className="pointer-events-none absolute left-3 top-3 rounded-full border border-border bg-background/80 px-3 py-1 text-xs text-muted-foreground backdrop-blur">
                Showing the {results.length} nearest
              </div>
            )}
            {!isDesktop && <MobilePreview opportunity={selected} onClose={() => setSelectedId(null)} reduceMotion={!!reduceMotion} />}
          </aside>
        )}
      </div>

      {/* ── Mobile list/map toggle ───────────────────────────────── */}
      {!isDesktop && (
        <div
          className="pointer-events-none fixed inset-x-0 z-40 flex justify-center"
          style={{ bottom: hasTabBar ? "calc(56px + 1rem + env(safe-area-inset-bottom))" : "calc(1.25rem + env(safe-area-inset-bottom))" }}
        >
          <Button
            type="button"
            onClick={() => updateParams({ view: view === "map" ? null : "map" })}
            className="pointer-events-auto gap-2 rounded-full px-5 shadow-elev-lg"
          >
            {view === "map" ? <List className="h-4 w-4" /> : <MapIcon className="h-4 w-4" />}
            {view === "map" ? "List" : "Map"}
          </Button>
        </div>
      )}

      {gate}
    </PageShell>
  );
};

function MobilePreview({
  opportunity,
  onClose,
  reduceMotion,
}: {
  opportunity: Opportunity | null;
  onClose: () => void;
  reduceMotion: boolean;
}) {
  return (
    <AnimatePresence>
      {opportunity && (
        <motion.div
          key={opportunity.id}
          initial={reduceMotion ? false : { y: 16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { y: 16, opacity: 0 }}
          transition={{ duration: 0.25, ease: EASE_OUT }}
          className="absolute inset-x-3 bottom-3 z-10 rounded-2xl border border-border-strong bg-surface p-4 shadow-elev-lg"
          role="dialog"
          aria-label={opportunity.name}
        >
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-brand-soft">{typeLabel(opportunity.type)}</p>
              <p className="mt-0.5 font-display text-base font-semibold leading-snug">{opportunity.name}</p>
              <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{opportunity.location}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="-mr-1 -mt-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Close preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <Button asChild className="mt-3 w-full">
            <Link to={opportunityPath(opportunity)} state={{ from: "map" }}>
              View details
            </Link>
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default Opportunities;
