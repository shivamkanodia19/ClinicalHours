import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { logger } from "@/lib/logger";
import type { Opportunity } from "@/types";
import { rankByMatch, tokenFilter } from "@/lib/searchMatch";
import { parseLocation } from "@/components/opportunities/opportunityUtils";

export interface OpportunityFilters {
  q: string;
  type: string; // "" = all
  state: string; // two-letter code, "" = any
  near: { lat: number; lng: number } | null;
  /** Miles, only used with `near`. null = no cap: sort the whole directory by distance. */
  radius: number | null;
}

interface SearchState {
  results: Opportunity[];
  /** Exact total when known (non-distance queries); null for radius searches. */
  total: number | null;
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

async function fetchPage(filters: OpportunityFilters, offset: number) {
  const q = filters.q.trim().slice(0, 100);

  if (filters.near) {
    const { data, error } = await supabase.rpc("get_opportunities_by_distance", {
      user_lat: filters.near.lat,
      user_lon: filters.near.lng,
      filter_type: filters.type || null,
      search_term: q || null,
      page_limit: PAGE_SIZE,
      page_offset: offset,
      max_distance_miles: filters.radius ?? undefined,
    });
    if (error) throw error;
    const rows = (data ?? []) as DistanceRow[];
    // The RPC does not return slug / hospital_id; fetch them so links stay canonical.
    const slugs = new Map<string, { slug: string | null; hospital_id: string | null; state_code: string | null }>();
    if (rows.length) {
      const { data: extra } = await supabase
        .from("opportunities")
        .select("id, slug, hospital_id, state_code")
        .in("id", rows.map((r) => r.id));
      (extra ?? []).forEach((r) => slugs.set(r.id, { slug: r.slug, hospital_id: r.hospital_id, state_code: r.state_code }));
    }
    const results: Opportunity[] = rows.map((r) => ({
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
    return { results, total: null as number | null, hasMore: rows.length === PAGE_SIZE };
  }

  let query = supabase.from("opportunities_with_ratings").select(LIST_COLUMNS, { count: "exact" });
  if (filters.type) query = query.eq("type", filters.type);
  if (filters.state) query = query.ilike("location", `%, ${filters.state}`);
  if (q) {
    // Every word must match the name or the location, so "Austin TX" and
    // "children's boston" work as well as "Austin, TX".
    const tokens = q
      .split(/[\s,]+/)
      .map((t) => escapeLike(t.replace(/\.$/, "")))
      .filter(Boolean)
      .slice(0, 5);
    if (tokens.length === 1) {
      query = query.or(tokenFilter(tokens[0]));
    } else if (tokens.length > 1) {
      const groups = tokens.map((t) => `or(${tokenFilter(t)})`).join(",");
      query = query.or(`and(${groups})`);
    }
  }
  const { data, error, count } = await query.order("name", { ascending: true }).range(offset, offset + PAGE_SIZE - 1);
  if (error) throw error;
  const mapped: Opportunity[] = (data ?? []).map((r) => ({
    ...(r as unknown as Opportunity),
    latitude: r.latitude != null ? Number(r.latitude) : null,
    longitude: r.longitude != null ? Number(r.longitude) : null,
    requirements: (r.requirements as string[] | null) ?? [],
    avg_rating: r.avg_rating != null ? Number(r.avg_rating) : undefined,
    review_count: r.review_count != null ? Number(r.review_count) : undefined,
  }));
  // Name matches first within the page (the query itself is A to Z).
  const results = offset === 0 ? rankByMatch(mapped, q) : mapped;
  // The ratings view has no state column; look it up only for rows whose location text lacks one.
  const missing = results.filter((r) => !parseLocation(r.location).state).map((r) => r.id);
  if (missing.length) {
    const { data: states } = await supabase.from("opportunities").select("id, state_code").in("id", missing);
    const byId = new Map((states ?? []).map((s) => [s.id, s.state_code]));
    for (const r of results) if (byId.has(r.id)) r.state_code = byId.get(r.id) ?? null;
  }
  const total = count ?? results.length;
  return { results, total, hasMore: offset + results.length < total };
}

/** Paged opportunity search driven by URL filters. Stale responses are dropped. */
export function useOpportunitySearch(filters: OpportunityFilters, enabled = true) {
  const [state, setState] = useState<SearchState>({
    results: [],
    total: null,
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
      hasMore: sameFilters ? s.hasMore : false,
      loadingMore: false,
      loading: true,
      error: null,
    }));
    try {
      const page = await fetchPage(filtersRef.current, 0);
      if (id !== requestRef.current) return;
      settledKeyRef.current = runKey;
      setState({ results: page.results, total: page.total, hasMore: page.hasMore, loading: false, loadingMore: false, error: null });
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
      setState((st) => ({ ...st, results: [], total: null, hasMore: false, loading: true, error: null }));
      return;
    }
    void run();
  }, [key, run, enabled]);

  const loadMore = useCallback(async () => {
    if (state.loading || state.loadingMore || !state.hasMore) return;
    const id = requestRef.current;
    setState((s) => ({ ...s, loadingMore: true }));
    try {
      const page = await fetchPage(filtersRef.current, state.results.length);
      if (id !== requestRef.current) return;
      setState((s) => {
        const seen = new Set(s.results.map((r) => r.id));
        return {
          ...s,
          results: [...s.results, ...page.results.filter((r) => !seen.has(r.id))],
          total: page.total ?? s.total,
          hasMore: page.hasMore,
          loadingMore: false,
        };
      });
    } catch (err) {
      if (id !== requestRef.current) return;
      logger.error("Opportunity load-more failed", err);
      setState((s) => ({ ...s, loadingMore: false, error: "Couldn't load more results." }));
    }
  }, [state.loading, state.loadingMore, state.hasMore, state.results.length]);

  return { ...state, loadMore, retry: run };
}
