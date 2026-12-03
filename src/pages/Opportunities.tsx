import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SearchMissAsk } from "@/components/feedback/SearchMissAsk";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown, List, Loader2, LocateFixed, Map as MapIcon, Search, X } from "lucide-react";
import { Callout, EmptyState, PageHeader, PageShell, RowList } from "@/components/layout";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HospitalCard, HospitalCardSkeleton } from "@/components/HospitalCard";
import { useAccountGate } from "@/components/opportunities/SignInPrompt";
import { INTENT_EVENTS } from "@/components/opportunities/PendingIntentRunner";
import { gateOn, mapCardAllowed } from "@/lib/accountWall";
import { useSavedOpportunities } from "@/components/opportunities/useSavedOpportunities";
import { useOpportunitySearch, type OpportunityFilters } from "@/components/opportunities/useOpportunitySearch";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { profileCityState } from "@/components/profile/profileLogic";
import { CityPrompt } from "@/components/profile/NearbyOpenings";
import { geocodeCity, geocodeZip } from "@/lib/api/placeLookup";
import { MAP_AVAILABLE } from "@/lib/mapbox";
import {
  DEFAULT_RADIUS,
  OPPORTUNITY_TYPES,
  RADIUS_OPTIONS,
  STATE_NAME_BY_ABBR,
  STATE_OPTIONS,
  formatNear,
  farNote,
  resultCountText,
  displayName,
  formatLocation,
  opportunityPath,
  parseNear,
  parseZip,
  resolveNear,
  typeLabel,
} from "@/components/opportunities/opportunityUtils";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { trackFeature, trackFilterChanged, trackOpportunitySearch, trackOpportunityViewed } from "@/lib/tracking";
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
  const sortAz = params.get("sort") === "az";
  const openOnly = params.get("open") === "1";
  // /explore?city=Atlanta&state=GA: the city becomes the search text (then ?q owns it, so clearing works).
  const cityParam = (params.get("city") ?? "").slice(0, 100);
  // Set when the map turns out to be unusable at runtime (rejected token), so its entry points disappear.
  const [mapDown, setMapDown] = useState(false);
  const mapOk = MAP_AVAILABLE && !mapDown;
  const view = mapOk && params.get("view") === "map" ? "map" : "list";

  // A ZIP in the search box sorts by distance from that ZIP. There is no ZIP column, so geocode it.
  const zip = parseZip(q);
  const zipQuery = useQuery({
    queryKey: ["geocode-zip", zip],
    enabled: !!zip && !near,
    staleTime: Infinity,
    retry: false,
    queryFn: () => geocodeZip(zip!),
  });
  const zipLoc = zip && !near ? (zipQuery.data ?? null) : null;
  const zipFailed = !!zip && !near && !zipQuery.isLoading && !zipLoc;

  // Signed-in students with a saved city get distance order from it by default.
  const { profile, canEdit, isLoading: profileLoading, update: updateProfile } = useStudentProfile();
  const { city: homeCity, state: homeCode } = profileCityState(profile);
  const wantsHome = canEdit && !near && !zip && !stateCode && !sortAz;
  const homeQuery = useQuery({
    queryKey: ["geocode-city", homeCity.toLowerCase(), homeCode],
    enabled: wantsHome && !!homeCity,
    staleTime: Infinity,
    retry: false,
    queryFn: () => geocodeCity(homeCity, homeCode ? STATE_NAME_BY_ABBR[homeCode] : undefined),
  });
  const homeLoc = wantsHome ? (homeQuery.data ?? null) : null;
  const { near: sortFrom, kind: nearKind } = resolveNear({ urlNear: near, zip, zipLoc, homeLoc, stateCode, sortAz });
  const homeLabel = homeCity ? (homeCode ? `${homeCity}, ${homeCode}` : homeCity) : "";
  // Hold the first query until we know where to sort from, so the list doesn't reshuffle.
  const originPending =
    (!!zip && !near && zipQuery.isLoading) ||
    (wantsHome && (profileLoading || (!!homeCity && homeQuery.isLoading)));

  const filters: OpportunityFilters = useMemo(
    () => ({
      q: zipLoc ? "" : q,
      type,
      state: sortFrom ? "" : stateCode,
      near: sortFrom,
      radius: nearKind === "home" ? null : radius,
      open: openOnly,
    }),
    // sortFrom is a fresh object per render; key on its coordinates
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q, type, stateCode, sortFrom?.lat, sortFrom?.lng, nearKind, radius, zipLoc, openOnly],
  );
  const filterKey = JSON.stringify(filters);
  const hasFilters = Boolean(q || type || stateCode || near || openOnly);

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

  useEffect(() => {
    if (!cityParam) return;
    updateParams({ city: null, q: q || cityParam });
  }, [cityParam, q, updateParams]);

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
  const { results, total, loading, loadingMore, hasMore, error, loadMore, retry } = useOpportunitySearch(filters, !originPending);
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
  const mapVisible = mapOk && (isDesktop ? showMapPref : view === "map");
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
      // Account gate: three place cards per session are free (shared with /map), the fourth asks for an account.
      if (id && !user && gateOn() && !mapCardAllowed(id)) {
        ensure("see more places on the map", { trigger: "map_card", pending: { action: "open_map", opportunityId: id } });
        return;
      }
      setSelectedId(id);
      if (!id) return;
      trackOpportunityViewed(id, { source: "map" });
      if (window.matchMedia?.("(min-width: 1024px)").matches) {
        document.getElementById(`opp-${id}`)?.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
      }
    },
    [reduceMotion, user, ensure],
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
  const toggleOpenOnly = () => {
    updateParams({ open: openOnly ? null : "1" });
    trackFilterChanged("taking_applications", openOnly ? "off" : "on", { source: "list" });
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
    updateParams({ q: null, type: null, state: null, near: null, radius: null, open: null });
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

  // Account gate: the first page is free; the next page needs an account (signed-in students are unaffected).
  const askForMore = !user && gateOn();
  const wantMore = useRef(false);
  useEffect(() => {
    // After sign-up the runner asks for the page they tapped (see PendingIntentRunner).
    const onMore = () => {
      wantMore.current = true;
    };
    window.addEventListener(INTENT_EVENTS.loadMore, onMore);
    return () => window.removeEventListener(INTENT_EVENTS.loadMore, onMore);
  }, []);
  useEffect(() => {
    if (wantMore.current && user && !loading && hasMore) {
      wantMore.current = false;
      void loadMore();
    }
  }, [user, loading, hasMore, loadMore]);
  const handleLoadMore = () => {
    if (askForMore) {
      ensure("see all the places", {
        trigger: "see_more",
        heading: `Create a free account to see all ${total != null ? total.toLocaleString() : "the"} places${hasQuery ? ` for “${q}”` : ""}, and filter to the ones taking volunteers now`,
        pending: { action: "see_more_results" },
      });
      return;
    }
    void loadMore();
  };

  const handleToggleSave = useCallback(
    (id: string) => {
      if (!ensure(saved.savedIds.has(id) ? "manage saved opportunities" : "save opportunities", { saveOpportunityId: id })) return;
      void saved.toggle(id);
    },
    [ensure, saved],
  );

  // ── Copy ───────────────────────────────────────────────────────────
  const sortOrigin = nearKind === "zip" ? `ZIP ${zip}` : "you";
  const hasQuery = !zip && q.trim().length > 0;
  const countLabel = (() => {
    if ((loading || originPending) && !results.length) return "Searching…";
    if (sortFrom && nearKind !== "home") return resultCountText({ shown: results.length, total: null, hasMore, scope: `within ${radius} mi of ${sortOrigin}` });
    if (nearKind === "home") {
      // Unfiltered: the catalog size is already known. Filtered or searched: the hook counted it exactly.
      const known = total ?? (!q && !type ? catalogTotal : null);
      return resultCountText({ shown: results.length, total: known, hasMore });
    }
    return resultCountText({ shown: results.length, total: total ?? results.length, hasMore: false });
  })();
  // The list is A to Z, except that a typed name pushes closer name matches to the top.
  const orderNote = hasQuery ? "Best matches first, then A to Z." : openOnly ? "Sorted A to Z." : "Open and opening soon places first, then A to Z.";
  const listOrder = hasQuery ? "Best match first" : "A to Z";
  const sortLabel = nearKind === "home" ? `Nearest to ${homeLabel} first` : sortFrom ? "Nearest first" : listOrder;
  const farLabel = sortFrom && results.length > 0 ? farNote(results[0].distance) : null;
  const activeFilterCount = [q, type, near ? "near" : stateCode, openOnly].filter(Boolean).length;

  const headline = stateCode
    ? `Clinical opportunities in ${STATE_NAME_BY_ABBR[stateCode]}`
    : "Find a hospital, clinic or hospice that takes student volunteers";

  const mapPoints = results;
  const splitWithMap = mapOk && isDesktop && showMapPref;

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
        <PageHeader
          className="mb-6 md:mb-8"
          title={headline}
          description={
            catalogTotal ? (
              <>
                <span className="tabular-nums text-foreground">{catalogTotal.toLocaleString()}</span> hospitals, clinics,
                hospices and EMT programs. Search by name or city, or sort by distance from you.
              </>
            ) : (
              "Hospitals, clinics, hospices and EMT programs. Search by name or city, or sort by distance from you."
            )
          }
        />
      </div>

      <div
        className={cn(
          "container lg:grid lg:items-start lg:gap-8",
          splitWithMap
            ? "lg:grid-cols-[13.5rem_minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-6 xl:grid-cols-[15rem_minmax(0,1fr)_minmax(0,1fr)]"
            : "lg:grid-cols-[15rem_minmax(0,1fr)]",
        )}
      >
        {/* ── Filter rail (desktop) / filter bar (mobile) ─────────── */}
        <aside
          aria-label="Filters"
          className={cn(
            "sticky top-nav z-30 -mx-4 border-y border-border bg-background px-4 py-3 sm:-mx-6 sm:px-6",
            "lg:top-[calc(var(--nav-height)+1.5rem)] lg:mx-0 lg:rounded-lg lg:border lg:bg-surface-sunken lg:p-4",
          )}
        >
          <form
            role="search"
            className="lg:mb-5"
            onSubmit={(e) => {
              e.preventDefault();
              const next = searchInput.trim();
              lastPushedQ.current = next;
              updateParams({ q: next || null });
              (document.activeElement as HTMLElement | null)?.blur();
            }}
          >
            <label htmlFor="opp-search" className="mb-1.5 hidden text-ui font-medium text-foreground lg:block">
              Name or city
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
              <Input
                id="opp-search"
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
                  className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </form>

          <div className="mt-2 flex gap-2 overflow-x-auto scrollbar-none lg:mt-0 lg:flex-col lg:gap-5 lg:overflow-visible">
            <div className="min-w-[7.5rem] flex-1 lg:flex-none">
              <span id="opp-type-label" className="mb-1.5 hidden text-ui font-medium text-foreground lg:block">
                Type
              </span>
              <Select value={type || ANY} onValueChange={setType}>
                <SelectTrigger className="h-10 w-full" aria-label="Filter by type">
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
            </div>

            <div className={cn("flex gap-2 lg:flex-col lg:gap-2", near || zipLoc ? "shrink-0" : "min-w-0 flex-[1.4] lg:flex-none")}>
              <span className="mb-[-0.125rem] hidden text-ui font-medium text-foreground lg:block">Location</span>
              {near || zipLoc ? (
                <div className="flex shrink-0 items-center gap-1 rounded-md border border-border-strong bg-primary-soft pl-3 text-ui text-foreground">
                  <LocateFixed className="h-4 w-4 text-primary" strokeWidth={1.75} aria-hidden="true" />
                  <span className="whitespace-nowrap">{near ? "Near you" : `Near ${zip}`}</span>
                  <Select value={String(radius)} onValueChange={setRadius}>
                    <SelectTrigger className="h-9 w-[5.75rem] border-0 bg-transparent px-2 shadow-none" aria-label="Search radius">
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
                    onClick={near ? clearNear : () => { setSearchInput(""); lastPushedQ.current = ""; updateParams({ q: null }); }}
                    className="ml-auto mr-1 inline-flex h-7 w-7 items-center justify-center rounded-sm hover:bg-accent"
                    aria-label={near ? "Stop searching near your location" : "Clear ZIP code"}
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
              ) : (
                <>
                  <Select value={stateCode || ANY} onValueChange={setStateFilter}>
                    <SelectTrigger className="h-10 min-w-[7.5rem] flex-1 lg:w-full" aria-label="Filter by state">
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
                  <Button
                    type="button"
                    variant="outline"
                    onClick={requestLocation}
                    disabled={locating}
                    className="h-10 w-10 shrink-0 px-0 sm:w-auto sm:px-4 lg:w-full"
                  >
                    {locating ? <Loader2 className="animate-spin" aria-hidden="true" /> : <LocateFixed strokeWidth={1.75} aria-hidden="true" />}
                    <span className="sr-only sm:not-sr-only">Use my location</span>
                  </Button>
                </>
              )}
            </div>

            <div className="shrink-0 lg:shrink">
              <span className="mb-1.5 hidden text-ui font-medium text-foreground lg:block">Status</span>
              <button
                type="button"
                aria-pressed={openOnly}
                onClick={toggleOpenOnly}
                className={cn(
                  "inline-flex h-10 items-center whitespace-nowrap rounded-md border px-3 text-ui font-medium transition-[background-color,color] duration-150 lg:w-full",
                  openOnly ? "border-border-strong bg-primary-soft text-foreground" : "border-border-strong bg-surface text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                Open or opening soon
              </button>
              <details className="mt-1.5 hidden text-meta text-muted-foreground lg:block">
                <summary className="cursor-pointer select-none hover:text-foreground">What the status words mean</summary>
                <p className="mt-1">
                  Accepting: taking applications now. Rolling: applications reviewed year-round. Opening soon: opens on a known date.
                  Closed: not taking applications. "Checked" is the day we last read the program's own page.
                </p>
              </details>
            </div>
          </div>
        </aside>

        {/* ── Results ──────────────────────────────────────────────── */}
        <section aria-label="Results" className={cn("pt-5 lg:pt-0", !isDesktop && view === "map" && "hidden")}>
          <h2 className="sr-only">Results</h2>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-ui text-muted-foreground" aria-live="polite">
              <span className="font-semibold text-foreground tabular-nums">{countLabel}</span>
              {!loading && results.length > 0 && sortFrom && nearKind !== "home" && <span> · {sortLabel}</span>}
              {!loading && farLabel && <span> · {farLabel}</span>}
            </p>
            {mapOk && (
            <div
              role="group"
              aria-label="Map"
              className="hidden overflow-hidden rounded-md border border-border-strong text-ui lg:inline-flex"
            >
              {[
                { on: false, label: "List" },
                { on: true, label: "List and map" },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  aria-pressed={showMapPref === opt.on}
                  onClick={() => showMapPref !== opt.on && toggleDesktopMap()}
                  className={cn(
                    "h-8 px-3 font-medium transition-[background-color,color] duration-150 [&+&]:border-l [&+&]:border-border-strong",
                    showMapPref === opt.on ? "bg-primary-soft text-foreground" : "bg-surface text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            )}
          </div>

          {params.get("notice") === "map" && (
            <p role="status" className="mb-3 text-ui text-muted-foreground">
              The map is unavailable right now, so here is the list.{" "}
              <button type="button" className="link" onClick={() => updateParams({ notice: null })}>
                Dismiss
              </button>
            </p>
          )}
          {zipFailed && (
            <p className="mb-3 text-ui text-muted-foreground">
              We couldn't find ZIP {zip}. Try a city name instead, or check the digits.
            </p>
          )}
          {!loading && !originPending && results.length > 0 && !sortFrom && !zip && !sortAz && (
            <div className="mb-3 space-y-2 text-meta text-muted-foreground">
              <p>
                {orderNote} To sort by distance, use your location, enter a ZIP code
                {!canEdit ? ", or sign in and add your city" : ", or add your city here"}.
              </p>
              {canEdit && !homeCity && (
                <div className="max-w-xs">
                  <CityPrompt
                    id="explore-city"
                    onSave={async (c, st) => {
                      const ok = await updateProfile({ city: c, state: st });
                      if (ok) trackFeature("profile", "field_saved", { field: "location" });
                      return ok;
                    }}
                  />
                </div>
              )}
            </div>
          )}
          {sortAz && !sortFrom && (
            <p className="mb-3 text-meta text-muted-foreground">
              {orderNote}{" "}
              <button
                type="button"
                onClick={() => updateParams({ sort: null })}
                className="text-primary underline decoration-1 underline-offset-[0.16em] hover:text-primary-hover hover:decoration-[3px]"
              >
                Sort by distance
              </button>
            </p>
          )}

          {(hasFilters || nearKind === "home") && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {nearKind === "home" && <FilterChip label={`Nearest to ${homeLabel}`} onRemove={() => updateParams({ sort: "az" })} />}
              {q && <FilterChip label={`Search: “${q}”`} onRemove={() => { setSearchInput(""); lastPushedQ.current = ""; updateParams({ q: null }); }} />}
              {type && <FilterChip label={`Type: ${typeLabel(type)}`} onRemove={() => setType(ANY)} />}
              {stateCode && !near && <FilterChip label={`State: ${stateCode}`} onRemove={() => setStateFilter(ANY)} />}
              {near && <FilterChip label={`Within ${radius} mi of you`} onRemove={clearNear} />}
              {openOnly && <FilterChip label="Open or opening soon" onRemove={toggleOpenOnly} />}
              {activeFilterCount > 1 && (
                <button type="button" onClick={clearAll} className="text-meta text-primary underline decoration-1 underline-offset-[0.16em] hover:text-primary-hover hover:decoration-[3px]">
                  Clear all
                </button>
              )}
            </div>
          )}

          {error && !results.length ? (
            <div className="rounded-lg border border-border bg-surface p-6">
              <Callout variant="warning" title="We couldn't load places right now.">
                <p className="font-normal text-muted-foreground">{error}</p>
              </Callout>
              <Button variant="link" onClick={() => void retry()} className="ml-10 mt-2">
                Try again
              </Button>
            </div>
          ) : loading && !results.length ? (
            <RowList aria-label="Loading opportunities">
              {Array.from({ length: 6 }).map((_, i) => (
                <HospitalCardSkeleton key={i} />
              ))}
            </RowList>
          ) : !results.length ? (
            <>
            <EmptyState
              title={
                q
                  ? `No places match “${q}”`
                  : activeFilterCount > 1
                    ? `No places match all ${activeFilterCount} filters`
                    : "No places match this filter"
              }
              description="Try a nearby city, a wider radius, or drop a filter."
              action={
                <>
                  {sortFrom && nearKind !== "home" && radius < 250 && (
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
                      Show all types
                    </Button>
                  )}
                  <Button onClick={clearAll}>Clear all filters</Button>
                </>
              }
            />
            <SearchMissAsk
              query={q}
              filters={{ type, state: stateCode, near: Boolean(near), radius: near ? radius : null }}
            />
            </>
          ) : (
            <>
              <RowList
                aria-label="Opportunities"
                className={cn("transition-opacity duration-150", loading && "opacity-60")}
              >
                {results.map((opp, i) => (
                  <HospitalCard
                    key={opp.id}
                    opportunity={opp}
                    position={i}
                    isSaved={saved.savedIds.has(opp.id)}
                    isSavedLoading={saved.loading}
                    isSaving={saved.pendingIds.has(opp.id)}
                    isActive={selectedId === opp.id}
                    onToggleSave={handleToggleSave}
                    onHover={splitWithMap ? setHoveredId : undefined}
                  />
                ))}
              </RowList>
              {hasMore && (
                <div className="flex justify-center pt-5">
                  <div className="flex flex-col items-center gap-2 text-center">
                    {askForMore && total != null && (
                      <p className="max-w-md text-ui text-muted-foreground">
                        See all <span className="tabular-nums">{total.toLocaleString()}</span> places
                        {zip ? ` near ZIP ${zip}` : hasQuery ? ` for “${q}”` : ""}, and filter to the ones taking volunteers now.
                      </p>
                    )}
                    <Button variant="outline" onClick={handleLoadMore} disabled={loadingMore} className="min-w-[11rem]">
                      {loadingMore ? <Loader2 className="animate-spin" /> : <ChevronDown strokeWidth={1.75} />}
                      {loadingMore ? "Loading…" : askForMore ? "Create a free account to see more" : "Show more places"}
                    </Button>
                  </div>
                </div>
              )}
              {error && results.length > 0 && <p className="pt-3 text-center text-ui text-destructive">{error}</p>}
              {!hasMore && results.length > 12 && (
                <p className="pt-6 text-center text-ui text-muted-foreground">
                  That's the full list. Know a site we're missing?{" "}
                  <Link to="/contact" className="link">
                    Tell us about it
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
                ? "sticky top-[calc(var(--nav-height)+1.5rem)] h-[calc(100dvh-var(--nav-height)-3rem)] overflow-hidden rounded-lg border border-border"
                : "relative -mx-4 mt-3 h-[calc(100dvh-var(--nav-height)-14rem)] min-h-[22rem] overflow-hidden border-y border-border sm:mx-0 sm:rounded-lg sm:border",
            )}
          >
            <Suspense fallback={<div className="skeleton-shimmer absolute inset-0" aria-hidden="true" />}>
              <MapCanvas
                className="absolute inset-0"
                points={mapPoints}
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={handleMapSelect}
                center={nearKind === "home" ? null : sortFrom}
                homeCenter={homeLoc}
                onUnavailable={() => {
                  setMapDown(true);
                  trackFeature("map", "unavailable_shown", { source: "list" });
                }}
                fitKey={`${filterKey}|${results.length > 0 ? results[0].id : ""}`}
              />
            </Suspense>
            {sortFrom && hasMore && (
              <div className="pointer-events-none absolute left-3 top-3 rounded-sm border border-border bg-background px-2 py-1 text-meta text-muted-foreground">
                Showing the <span className="tabular-nums">{results.length}</span> nearest
              </div>
            )}
            {!isDesktop && <MobilePreview opportunity={selected} onClose={() => setSelectedId(null)} reduceMotion={!!reduceMotion} />}
          </aside>
        )}
      </div>

      {/* ── Mobile list/map toggle ───────────────────────────────── */}
      {!isDesktop && mapOk && (
        <div
          className="pointer-events-none fixed inset-x-0 z-40 flex justify-center"
          style={{ bottom: hasTabBar ? "calc(56px + 1rem + env(safe-area-inset-bottom))" : "calc(1.25rem + env(safe-area-inset-bottom))" }}
        >
          <Button
            type="button"
            onClick={() => updateParams({ view: view === "map" ? null : "map" })}
            className="pointer-events-auto px-5 shadow-md"
          >
            {view === "map" ? <List strokeWidth={1.75} /> : <MapIcon strokeWidth={1.75} />}
            {view === "map" ? "Show list" : "Show map"}
          </Button>
        </div>
      )}

      {gate}
    </PageShell>
  );
};

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex h-7 items-center gap-1 rounded-sm border border-border-strong bg-surface pl-2 text-meta text-foreground">
      {label}
      <button
        type="button"
        onClick={onRemove}
        className="inline-flex h-full w-7 items-center justify-center rounded-r-sm text-muted-foreground hover:bg-accent hover:text-foreground"
        aria-label={`Remove filter ${label}`}
      >
        <X className="h-3.5 w-3.5" strokeWidth={1.75} />
      </button>
    </span>
  );
}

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
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15, ease: EASE_OUT }}
          className="absolute inset-x-3 bottom-3 z-10 rounded-lg border border-border bg-surface p-4 shadow-md"
          role="dialog"
          aria-label={displayName(opportunity.name)}
        >
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-sans text-h4 font-semibold leading-snug text-foreground">{displayName(opportunity.name)}</p>
              <p className="mt-0.5 text-meta text-muted-foreground">
                <span className="text-indigo">{typeLabel(opportunity.type)}</span> · {formatLocation(opportunity.location, opportunity.state_code)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="-mr-1 -mt-1 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              aria-label="Close preview"
            >
              <X className="h-5 w-5" strokeWidth={1.75} />
            </button>
          </div>
          <Button asChild variant="outline" className="mt-3 w-full">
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
