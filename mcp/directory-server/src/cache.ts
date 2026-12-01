// In-instance LRU with TTL (spec: 500 entries, 10 min). Entries are tagged with the RPC's
// data_version; when any response shows a newer version, entries from older versions are purged,
// so a materialized-view refresh invalidates the cache without an extra round trip.
export interface CacheEntry<T> { value: T; version: string; asOf: string; expires: number }

export class LruCache<T> {
  private map = new Map<string, CacheEntry<T>>();
  private latestVersion: string | null = null;
  constructor(private max = 500, private ttlMs = 10 * 60 * 1000) {}

  get(key: string, now: number, today: string): T | undefined {
    const e = this.map.get(key);
    if (!e) return undefined;
    // Invalid entries stay (the size cap evicts them) so getStale() can serve them if the database is down.
    if (e.expires <= now || e.asOf !== today || (this.latestVersion && e.version !== this.latestVersion)) return undefined;
    this.map.delete(key); // refresh recency
    this.map.set(key, e);
    return e.value;
  }

  /** An entry past its TTL or day, for use only when a fresh load failed. Gives up after maxAgeMs past expiry. */
  getStale(key: string, now: number, maxAgeMs = 6 * 60 * 60 * 1000): T | undefined {
    const e = this.map.get(key);
    return e && now - e.expires <= maxAgeMs ? e.value : undefined;
  }

  set(key: string, value: T, meta: { version: string; asOf: string }, now: number): void {
    if (this.latestVersion !== meta.version) {
      this.latestVersion = meta.version;
      for (const [k, e] of this.map) if (e.version !== meta.version) this.map.delete(k);
    }
    this.map.delete(key);
    this.map.set(key, { value, version: meta.version, asOf: meta.asOf, expires: now + this.ttlMs });
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  get size(): number { return this.map.size; }
  clear(): void { this.map.clear(); this.latestVersion = null; }
}

/** Stable key: tool name plus args with sorted keys and undefined dropped. */
export function cacheKey(tool: string, args: Record<string, unknown>): string {
  const norm = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(norm) :
    v && typeof v === "object" ? Object.fromEntries(Object.entries(v as object).filter(([, x]) => x !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, norm(x)])) :
    v;
  return `${tool}:${JSON.stringify(norm(args))}`;
}
