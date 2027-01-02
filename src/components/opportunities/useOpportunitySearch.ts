import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { logger } from "@/lib/logger";
import type { Opportunity } from "@/types";
import { abbreviateTrailingState, cleanSearchQuery, matchesQuery, queryTokens, rankByMatch, resolveSearch, tokenFilter } from "@/lib/searchMatch";
import { parseLocation, sortByDisplayName } from "@/components/opportunities/opportunityUtils";
import { OPEN_STATUSES, nearestOpen, openFirst } from "@/components/opportunities/listingStatus";

export interface OpportunityFilters {
  q: string;
  type: string; // "" = all
  state: string; // two-letter code, "" = any
  near: { lat: number; lng: number } | null;
  /** Miles, only used with `near`. null = no cap: sort the whole directory by distance. */
  radius: number | null;
  /** "Taking applications": accepting, rolling or opening soon only. */
  open: boolean;
}

interface SearchState {
  results: Opportunity[];
  /** Exact total when known (list queries, and distance queries without a radius that are searched or filtered); null otherwise. */
  total: number | null;
  /** Where the next page starts (a raw row offset; differs from results.length when rows are filtered client-side). */
  next: number;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
}

const PAGE_SIZE = 24;

const LIST_COLUMNS =
  "id, name, type, location, latitude, longitude, hours_required, acceptance_likelihood, description, requirements, website, slug, hospital_id, logo_url, avg_rating, review_count";

function escapeLike(term: string): string {
  return term.replace(/[%_\\]/g, "\\$&").replace(/,/g, "\\,").replace(/[()]/g, "");
}

/** Every word must match the name or the location, so "Austin TX" and "children's boston" work as well as "Austin, TX". */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyQuery<T extends { or: (filters: string) => any }>(query: T, q: string): T {
  const tokens = q
    .split(/[\s,]+/)
    .map((t) => escapeLike(t.replace(/\.$/, "")))
    .filter(Boolean)
    .slice(0, 5);
  if (tokens.length === 1) return query.or(tokenFilter(tokens[0]));
  if (tokens.length > 1) return query.or(`and(${tokens.map((t) => `or(${tokenFilter(t)})`).join(",")})`);
  return query;
}

interface DistanceRow {
  id: string;
  name: string;
  type: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  hours_required: string;
  acceptance_likelihood: string;
  description: string | null;
  requirements: string[] | null;
  website: string | null;
  avg_rating: number | null;
  review_count: number | null;
  distance_miles: number | null;
  logo_url: string | null;
}

/**
 * "Taking applications" near a point. The distance RPC has no status filter and only a few hundred places have one, so read
 * those from the view and sort them by distance here. Needs the status column (migration 20261220000500).
 */
async function fetchNearestOpen(filters: OpportunityFilters, q: string, state: string, offset: number) {
  let query = supabase
    .from("opportunities_with_ratings")
    .select(`${LIST_COLUMNS}, state_code, app_status`)
    .in("app_status", OPEN_STATUSES)
    .eq("suppressed", false);
  if (filters.type) query = query.eq("type", filters.type);
  if (state) query = query.eq("state_code", state);
  query = applyQuery(query, q);
  const { data, error } = await query.limit(1000);
  if (error) throw error;
  const rows = ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
    ...(r as unknown as Opportunity),
    latitude: r.latitude != null ? Number(r.latitude) : null,
    longitude: r.longitude != null ? Number(r.longitude) : null,
    requirements: (r.requirements as string[] | null) ?? [],
    avg_rating: r.avg_rating != null ? Number(r.avg_rating) : undefined,
    review_count: r.review_count != null ? Number(r.review_count) : undefined,
  }));
  const { page, total } = nearestOpen(rows, filters.near!, filters.radius, offset, PAGE_SIZE);
  return { results: page as Opportunity[], total, next: offset + page.length, hasMore: offset + page.length < total };
}

async function fetchPage(filters: OpportunityFilters, offset: number) {
  // "Dallas, Texas" is a state filter (TX) plus the text "Dallas": many locations have a city but no state text.
  const resolved = resolveSearch(filters.q, filters.state);
  const stateFilter = resolved.state;
  if (filters.near && filters.open) return fetchNearestOpen(filters, resolved.text, stateFilter, offset);
  // The distance search still reads a trailing state as text ("Houston, tx"): locations read "City, ST".
  const q = filters.near ? abbreviateTrailingState(cleanSearchQuery(filters.q.trim().slice(0, 100))) : resolved.text;

  if (filters.near) {
    // The distance RPC only does substring matching, so "osu" also returns "Urosurgical". Ask it for the longest word
    // (a superset of the word-start matches) and apply the word-start rule here, scanning on until a page is full.
    const tokens = queryTokens(q);
    const rpcTerm = tokens.length ? tokens.reduce((a, b) => (b.length > a.length ? b : a)) : "";
    const clientFilter = tokens.length > 0;
    const batch = clientFilter ? 100 : PAGE_SIZE;
    const kept: DistanceRow[] = [];
    let raw = offset;
    let more = true;
    for (let round = 0; round < (clientFilter ? 5 : 1); round++) {
      const { data, error } = await supabase.rpc("get_opportunities_by_distance", {
        user_lat: filters.near.lat,
        user_lon: filters.near.lng,
        filter_type: filters.type || null,
        search_term: rpcTerm || null,
        page_limit: batch,
        page_offset: raw,
        max_distance_miles: filters.radius ?? undefined,
      });
      if (error) throw error;
      const got = (data ?? []) as DistanceRow[];
      let consumed = got.length;
      let full = false;
      for (let i = 0; i < got.length; i++) {
        if (clientFilter && !matchesQuery(got[i].name, got[i].location, q)) continue;
        kept.push(got[i]);
        if (kept.length === PAGE_SIZE) {
          consumed = i + 1;
          full = true;
          break;
        }
      }
      raw += consumed;
      if (full) {
        more = consumed < got.length || got.length === batch;
        break;
      }
      if (got.length < batch) {
        more = false;
        break;
      }
    }
    const rows = kept;
    const hasMoreRows = more;
    // The RPC does not return slug / hospital_id; fetch them so links stay canonical.
    const slugs = new Map<string, { slug: string | null; hospital_id: string | null; state_code: string | null }>();
    if (rows.length) {
      const { data: extra } = await supabase
        .from("opportunities")
        .select("id, slug, hospital_id, state_code")
        .in("id", rows.map((r) => r.id));
      (extra ?? []).forEach((r) => slugs.set(r.id, { slug: r.slug, hospital_id: r.hospital_id, state_code: r.state_code }));
    }
    // Status chips: the RPC has no status, so read it for this page from the view (ignored if the column is not there yet).
    const statuses = new Map<string, string | null>();
    if (rows.length) {
      const { data: st } = await supabase
        .from("opportunities_with_ratings")
        .select("id, app_status")
        .in("id", rows.map((r) => r.id));
      ((st ?? []) as unknown as Array<{ id: string; app_status: string | null }>).forEach((r) => statuses.set(r.id, r.app_status));
    }
    const results: Opportunity[] = rows.map((r) => ({
      app_status: statuses.get(r.id) ?? null,
      id: r.id,
      name: r.name,
      type: r.type,
      location: r.location,
      latitude: r.latitude != null ? Number(r.latitude) : null,
      longitude: r.longitude != null ? Number(r.longitude) : null,
      hours_required: r.hours_required,
      acceptance_likelihood: r.acceptance_likelihood,
      description: r.description,
      requirements: r.requirements ?? [],
      website: r.website,
      logo_url: r.logo_url,
      avg_rating: r.avg_rating != null ? Number(r.avg_rating) : undefined,
      review_count: r.review_count != null ? Number(r.review_count) : undefined,
      distance: r.distance_miles != null ? Number(r.distance_miles) : undefined,
      slug: slugs.get(r.id)?.slug ?? null,
      hospital_id: slugs.get(r.id)?.hospital_id ?? null,
      state_code: slugs.get(r.id)?.state_code ?? null,
    }));
    // Without a radius the total is every place that passes the filters. Count it exactly only when a filter or search
    // is applied (the page already knows the unfiltered catalog size); a radius search has no cheap total.
    let total: number | null = null;
    if (offset === 0 && filters.radius == null && (q || filters.type)) {
      // Listed places only, like the distance search itself.
      let cq = supabase.from("opportunities_with_ratings").select("id", { count: "exact", head: true }).eq("suppressed", false);
      if (filters.type) cq = cq.eq("type", filters.type);
      cq = applyQuery(cq, q);
      const { count } = await cq;
      total = count ?? null;
    }
    return { results, total, next: raw, hasMore: hasMoreRows && results.length > 0 };
  }

  const runList = (level: 0 | 1 | 2) => {
    // level 2 also uses the view's app_status / status_rank (migration 20261220000500); level 1 uses state_code and
    // suppressed (20261220000300); level 0 is the original view. Each fallback keeps Explore working before a migration is applied.
    const cols = level === 2 ? `${LIST_COLUMNS}, state_code, app_status` : level === 1 ? `${LIST_COLUMNS}, state_code` : LIST_COLUMNS;
    let query = supabase.from("opportunities_with_ratings").select(cols, { count: "exact" });
    if (filters.type) query = query.eq("type", filters.type);
    if (stateFilter) query = level >= 1 ? query.eq("state_code", stateFilter) : query.ilike("location", `%, ${stateFilter}`);
    if (level >= 1) query = query.eq("suppressed", false);
    if (filters.open) query = query.in("app_status", OPEN_STATUSES);
    query = applyQuery(query, q);
    if (level === 2) query = query.order("status_rank", { ascending: true });
    return query.order("name", { ascending: true }).range(offset, offset + PAGE_SIZE - 1);
  };
  let res = await runList(2);
  const missingColumn = (e: { code?: string } | null) => e?.code === "42703" || e?.code === "PGRST204";
  if (missingColumn(res.error) && filters.open) throw res.error; // the filter cannot be honoured without the column
  if (missingColumn(res.error)) res = await runList(1);
  if (missingColumn(res.error)) res = await runList(0);
  const { data, error, count } = res;
  if (error) throw error;
  const mapped: Opportunity[] = ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
    ...(r as unknown as Opportunity),
    latitude: r.latitude != null ? Number(r.latitude) : null,
    longitude: r.longitude != null ? Number(r.longitude) : null,
    requirements: (r.requirements as string[] | null) ?? [],
    avg_rating: r.avg_rating != null ? Number(r.avg_rating) : undefined,
    review_count: r.review_count != null ? Number(r.review_count) : undefined,
  }));
  // The query orders by the raw directory name; people read the cleaned name ("_Foo", "Valle del Sol_502"), so order the
  // page by that, then put name matches first when searching (the page label says "Best match first" in that case).
  const byName = sortByDisplayName(mapped);
  const results = openFirst(offset === 0 ? rankByMatch(byName, q) : byName);
  // Rows that came back without a state_code (the migration is not applied yet) and whose location text has no state:
  // look the code up.
  const missing = results.filter((r) => !r.state_code && !parseLocation(r.location).state).map((r) => r.id);
  if (missing.length) {
    const { data: states } = await supabase.from("opportunities").select("id, state_code").in("id", missing);
    const byId = new Map((states ?? []).map((s) => [s.id, s.state_code]));
    for (const r of results) if (byId.has(r.id)) r.state_code = byId.get(r.id) ?? null;
  }
  const total = count ?? results.length;
  return { results, total, next: offset + results.length, hasMore: offset + results.length < total };
}

/** Paged opportunity search driven by URL filters. Stale responses are dropped. */
export function useOpportunitySearch(filters: OpportunityFilters, enabled = true) {
  const [state, setState] = useState<SearchState>({
    results: [],
    total: null,
    next: 0,
    loading: true,
    loadingMore: false,
    hasMore: false,
    error: null,
  });
  const requestRef = useRef(0);
  const settledKeyRef = useRef<string | null>(null);
  const key = JSON.stringify(filters);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const run = useCallback(async () => {
    const id = ++requestRef.current;
    const runKey = JSON.stringify(filtersRef.current);
    // New filters: drop the previous list so rows from the old filter never sit under the new label.
    // A plain retry (same filters) keeps what is on screen.
    const sameFilters = settledKeyRef.current === runKey;
    setState((s) => ({
      ...s,
      results: sameFilters ? s.results : [],
      total: sameFilters ? s.total : null,
      next: sameFilters ? s.next : 0,
      hasMore: sameFilters ? s.hasMore : false,
      loadingMore: false,
      loading: true,
      error: null,
    }));
    try {
      const page = await fetchPage(filtersRef.current, 0);
      if (id !== requestRef.current) return;
      settledKeyRef.current = runKey;
      setState({ results: page.results, total: page.total, next: page.next, hasMore: page.hasMore, loading: false, loadingMore: false, error: null });
    } catch (err) {
      if (id !== requestRef.current) return;
      logger.error("Opportunity search failed", err);
      setState((s) => ({ ...s, loading: false, error: "We couldn't load opportunities. Check your connection and try again." }));
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      // Waiting on something the query depends on (e.g. a geocoded ZIP): invalidate anything in flight and show loading.
      requestRef.current++;
      settledKeyRef.current = null;
      setState((st) => ({ ...st, results: [], total: null, next: 0, hasMore: false, loading: true, error: null }));
      return;
    }
    void run();
  }, [key, run, enabled]);

  const loadMore = useCallback(async () => {
    if (state.loading || state.loadingMore || !state.hasMore) return;
    const id = requestRef.current;
    setState((s) => ({ ...s, loadingMore: true }));
    try {
      const page = await fetchPage(filtersRef.current, state.next);
      if (id !== requestRef.current) return;
      setState((s) => {
        const seen = new Set(s.results.map((r) => r.id));
        return {
          ...s,
          results: [...s.results, ...page.results.filter((r) => !seen.has(r.id))],
          total: page.total ?? s.total,
          next: page.next,
          hasMore: page.hasMore,
          loadingMore: false,
          error: null,
        };
      });
    } catch (err) {
      if (id !== requestRef.current) return;
      logger.error("Opportunity load-more failed", err);
      setState((s) => ({ ...s, loadingMore: false, error: "Couldn't load more results." }));
    }
  }, [state.loading, state.loadingMore, state.hasMore, state.next]);

  return { ...state, loadMore, retry: run };
}
