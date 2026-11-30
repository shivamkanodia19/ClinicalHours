/**
 * Client data access for the location hubs and the data page.
 *
 * 1. Try the build-time snapshot written by scripts/prerender-seo.ts
 *    (/seo-data/summary.json, /seo-data/states/<slug>.json). Same numbers as the
 *    prerendered HTML, one small request.
 * 2. Fall back to Supabase (public SELECT on opportunities) and aggregate in the browser
 *    with the same state-derivation logic. Used in local dev and if the snapshot is missing.
 */
import { supabase } from "@/integrations/supabase/client";
import { aggregate, type DatasetSummary, type LiteOpportunity, type StateDetail } from "./aggregate";

const SELECT = "id,slug,name,type,location,address,latitude,longitude,website";
const PAGE = 1000;

let liveCache: Promise<ReturnType<typeof aggregate>> | null = null;

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    if (!(res.headers.get("content-type") ?? "").includes("json")) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchAllLive(): Promise<LiteOpportunity[]> {
  const rows: LiteOpportunity[] = [];
  for (let from = 0; from < 50_000; from += PAGE) {
    const { data, error } = await supabase
      .from("opportunities")
      .select(SELECT)
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    const batch = (data ?? []) as unknown as LiteOpportunity[];
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }
  return rows;
}

function live() {
  if (!liveCache) {
    liveCache = fetchAllLive()
      .then((rows) => aggregate(rows))
      .catch((e) => {
        liveCache = null;
        throw e;
      });
  }
  return liveCache;
}

export async function loadDatasetSummary(): Promise<DatasetSummary> {
  const snap = await fetchJson<DatasetSummary>("/seo-data/summary.json");
  if (snap && Array.isArray(snap.states)) return snap;
  return (await live()).summary;
}

/** Returns null when the state has no listings / unknown slug. */
export async function loadStateDetail(slug: string): Promise<StateDetail | null> {
  const snap = await fetchJson<StateDetail>(`/seo-data/states/${encodeURIComponent(slug)}.json`);
  if (snap && Array.isArray(snap.items)) return snap;
  return (await live()).details.get(slug) ?? null;
}
