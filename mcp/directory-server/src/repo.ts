// Read path: ONLY the 4 public RPCs, over PostgREST, with the public anon key.
// No service-role key anywhere in this module or its callers.
export type Json = unknown;

export class DirectoryError extends Error {
  constructor(public kind: "validation" | "unavailable", message: string) { super(message); }
}

export interface SearchArgs {
  query?: string; state?: string; city?: string; zip?: string; radius_miles: number;
  categories?: string[]; statuses?: string[]; programs?: string[]; max_min_age?: number;
  limit: number; offset: number;
}
export interface UpcomingArgs { state?: string; from?: string; to?: string; categories?: string[]; limit: number; offset: number }

export interface Repo {
  search(a: SearchArgs): Promise<Json>;
  getOpportunity(slug: string): Promise<Json>;
  upcoming(a: UpcomingArgs): Promise<Json>;
  stats(state?: string): Promise<Json>;
}

export interface SupabaseRepoConfig { url: string; anonKey: string; timeoutMs?: number; fetchImpl?: typeof fetch }

const drop = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));

export function createSupabaseRepo(cfg: SupabaseRepoConfig): Repo {
  const base = cfg.url.replace(/\/+$/, "");
  const doFetch = cfg.fetchImpl ?? fetch;
  // Concurrency cap: past this many in-flight RPCs per instance, fail fast instead of piling on the database.
  const MAX_INFLIGHT = 16;
  let inflight = 0;
  async function rpc(name: string, body: Record<string, unknown>): Promise<Json> {
    if (inflight >= MAX_INFLIGHT) throw new DirectoryError("unavailable", "The directory is busy. Try again in a moment.");
    inflight++;
    try { return await rpcInner(name, body); } finally { inflight--; }
  }
  async function rpcInner(name: string, body: Record<string, unknown>): Promise<Json> {
    let res: Response;
    try {
      res = await doFetch(`${base}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: { "content-type": "application/json", apikey: cfg.anonKey, authorization: `Bearer ${cfg.anonKey}` },
        body: JSON.stringify(drop(body)),
        signal: AbortSignal.timeout(cfg.timeoutMs ?? 3200),
      });
    } catch {
      throw new DirectoryError("unavailable", "The directory is temporarily unavailable. Try again in a moment.");
    }
    if (res.ok) return res.json();
    let err: { code?: string; message?: string } = {};
    try { err = await res.json(); } catch { /* ignore */ }
    // 22023 = the SQL layer's own actionable validation message; 22P02 = bad enum value.
    if (res.status === 400 && err.code === "22023" && typeof err.message === "string") {
      throw new DirectoryError("validation", err.message.slice(0, 300));
    }
    if (res.status === 400 && err.code === "22P02") {
      throw new DirectoryError("validation", "One of the filter values is not valid. Check categories, statuses and programs against the allowed values.");
    }
    throw new DirectoryError("unavailable", "The directory is temporarily unavailable. Try again in a moment.");
  }
  return {
    search: (a) => rpc("mcp_search_opportunities", {
      p_query: a.query, p_state: a.state, p_city: a.city, p_zip: a.zip, p_radius_miles: a.radius_miles,
      p_categories: a.categories, p_statuses: a.statuses, p_programs: a.programs, p_max_min_age: a.max_min_age,
      p_limit: a.limit, p_offset: a.offset,
    }),
    getOpportunity: (slug) => rpc("mcp_get_opportunity", { p_slug: slug }),
    upcoming: (a) => rpc("mcp_list_upcoming_openings", {
      p_state: a.state, p_from: a.from, p_to: a.to, p_categories: a.categories, p_limit: a.limit, p_offset: a.offset,
    }),
    stats: (state) => rpc("mcp_directory_stats", { p_state: state }),
  };
}
