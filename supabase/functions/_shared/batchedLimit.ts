// Counts events in memory and says when the count is worth reporting to the shared database limit.
// The `track` function used to write two rate-limit rows for every batch of events; on the free database those
// writes were the most expensive query (2026-12-31). Ordinary visitors stay below `reportAt` and cost none.
// No imports, so Node can load it for the unit test.

const MAX_KEYS = 5000;

interface Entry {
  bucket: number;
  total: number;
  unreported: number;
  blocked: boolean;
}

export class BatchedLimit {
  private entries = new Map<string, Entry>();

  /** `max` events per window for one key; the database hears of it each time `reportAt` more have gathered. */
  constructor(private windowSeconds: number, private max: number, private reportAt: number) {}

  /** Adds n events. `report` is the number to pass to the database now, 0 for none. */
  add(key: string, n: number, nowMs = Date.now()): { allowed: boolean; report: number } {
    const bucket = Math.floor(nowMs / 1000 / this.windowSeconds);
    let entry = this.entries.get(key);
    if (!entry || entry.bucket !== bucket) {
      if (!entry && this.entries.size >= MAX_KEYS) this.prune(bucket);
      entry = { bucket, total: 0, unreported: 0, blocked: false };
      this.entries.set(key, entry);
    }
    if (entry.blocked || entry.total + n > this.max) return { allowed: false, report: 0 };
    entry.total += n;
    entry.unreported += n;
    if (entry.unreported < this.reportAt) return { allowed: true, report: 0 };
    const report = entry.unreported;
    entry.unreported = 0;
    return { allowed: true, report };
  }

  /** The database refused this key: refuse it here too, without asking again, until the window ends. */
  block(key: string): void {
    const entry = this.entries.get(key);
    if (entry) entry.blocked = true;
  }

  private prune(bucket: number): void {
    for (const [key, entry] of this.entries) if (entry.bucket !== bucket) this.entries.delete(key);
    if (this.entries.size >= MAX_KEYS) this.entries.clear();
  }
}
