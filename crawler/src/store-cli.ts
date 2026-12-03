// CliStore: PgStore semantics over the owner's logged-in `supabase` CLI instead of a direct Postgres connection
// (used when CRAWLER_DATABASE_URL is absent and --via-cli is passed). It never creates roles or secrets.
//  - Reads run immediately (`supabase db query --linked -f file`, JSON out).
//  - Writes are buffered and shipped in batches as one SQL file (BEGIN ... COMMIT); a failed batch is retried
//    item by item so one bad page cannot lose the others.
//  - Parameters are inlined as dollar-quoted literals with a tag that cannot occur in the value, numbers only
//    when finite, so untrusted page text can never break out of its literal.
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { PgStore, type Db, type NewPage, type PageRow, type RunStats, type SystemRow } from "./db.ts";
import { FANOUT_SYSTEM_SQL } from "./fanout.ts";
import type { HostSnapshot } from "./fetch.ts";
import { computeTier } from "./scheduler.ts";

const run = promisify(execFile);

/** Render one JS value as a SQL literal. Strings are dollar-quoted with a fresh tag absent from the text. */
export function sqlLiteral(v: unknown): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error("non-finite number in SQL param");
    return String(v);
  }
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) throw new Error("invalid Date in SQL param");
    return `'${v.toISOString()}'::timestamptz`;
  }
  const s = String(v).replace(/\u0000/g, "");
  let tag: string;
  do tag = `$q${randomBytes(4).toString("hex")}$`; while (s.includes(tag));
  return `${tag}${s}${tag}`;
}

/** Replace $1..$n in `sql` with literals (single pass: substituted text is never rescanned). */
export function inlineParams(sql: string, params: unknown[] = []): string {
  return sql.replace(/\$(\d+)/g, (_, n) => {
    const i = Number(n) - 1;
    if (i < 0 || i >= params.length) throw new Error(`missing SQL param $${n}`);
    return sqlLiteral(params[i]);
  });
}

export interface CliDbOpts { projectRef: string; bin?: string; batchSize?: number; log?: (s: string) => void }
export type CliExec = (script: string) => Promise<Record<string, any>[]>;

export class CliDb implements Db {
  private pending: string[] = [];
  private chain: Promise<void> = Promise.resolve();
  private batchSize: number;
  failures = 0;
  batches = 0;
  constructor(private o: CliDbOpts, private exec: CliExec = (s) => this.runCli(s)) { this.batchSize = o.batchSize ?? 40; }

  /** The CLI's login-role bootstrap fails transiently now and then; retry (writes are one atomic transaction). */
  private async runCli(script: string): Promise<Record<string, any>[]> {
    let last: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return await this.runCliOnce(script); }
      catch (e) { last = e; await new Promise((r) => setTimeout(r, 2000 * (attempt + 1))); }
    }
    throw last;
  }

  private async runCliOnce(script: string): Promise<Record<string, any>[]> {
    const dir = mkdtempSync(join(tmpdir(), "crawl-cli-"));
    const file = join(dir, "q.sql");
    try {
      writeFileSync(file, script, { mode: 0o600 });
      const { stdout } = await run(this.o.bin ?? "supabase",
        ["db", "query", "--linked", "--project-ref", this.o.projectRef, "-f", file],
        { maxBuffer: 256 * 1024 * 1024, timeout: 300_000 });
      const start = stdout.indexOf("{");
      if (start < 0) return [];
      const j = JSON.parse(stdout.slice(start));
      return Array.isArray(j.rows) ? j.rows : [];
    } catch (e) {
      const err = e as { stderr?: string; message: string };
      throw new Error(`supabase db query failed: ${(err.stderr || err.message).split("\n").filter(Boolean).slice(-4).join(" ").slice(0, 600)}`);
    } finally {
      try { unlinkSync(file); rmdirSync(dir); } catch { /* best effort */ }
    }
  }

  /** Immediate read/write. Buffered writes go first so ordering is preserved. */
  async query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<T[]> {
    await this.flush();
    return (await this.exec(inlineParams(sql, params))) as T[];
  }

  /** Buffered: statements run in order inside one transaction at flush time. Callbacks must not use result rows. */
  async tx<T>(fn: (q: Db["query"]) => Promise<T>): Promise<T> {
    const stmts: string[] = [];
    const out = await fn(async (sql, params) => {
      stmts.push(`${inlineParams(sql, params).trim().replace(/;\s*$/, "")};`);
      return [] as any;
    });
    this.pending.push(stmts.join("\n"));
    if (this.pending.length >= this.batchSize) void this.flush().catch(() => {});
    return out;
  }

  flush(): Promise<void> {
    const items = this.pending.splice(0);
    this.chain = this.chain.then(async () => {
      if (!items.length) return;
      this.batches++;
      try { await this.exec(`BEGIN;\n${items.join("\n")}\nCOMMIT;`); return; }
      catch (e) { this.o.log?.(`batch of ${items.length} failed (${(e as Error).message}); retrying one by one`); }
      for (const it of items) {
        try { await this.exec(`BEGIN;\n${it}\nCOMMIT;`); }
        catch (e) { this.failures++; this.o.log?.(`write failed: ${(e as Error).message}`); }
      }
    });
    return this.chain;
  }

  async end(): Promise<void> { await this.flush(); }
}

const toDate = (v: unknown): Date | null => (v ? new Date(v as string) : null);

export class CliStore extends PgStore {
  constructor(readonly cli: CliDb) { super(cli); }

  async duePages(limit: number, now: Date, requestedOpportunityIds?: string[]): Promise<PageRow[]> {
    return (await super.duePages(limit, now, requestedOpportunityIds)).map((r) => ({
      ...r, last_changed_at: toDate(r.last_changed_at), created_at: toDate(r.created_at)!,
    }));
  }

  async loadHost(host: string): Promise<HostSnapshot | null> {
    const h = await super.loadHost(host);
    return h && { ...h, robotsFetchedAt: toDate(h.robotsFetchedAt), blockedUntil: toDate(h.blockedUntil) };
  }

  async saveHost(h: HostSnapshot): Promise<void> {          // buffered like page writes
    await this.cli.tx(async (q) => {
      await q(`INSERT INTO crawl.hosts (host, robots_txt, robots_fetched_at, crawl_delay_s, disallow_all, consecutive_failures, blocked_until, block_reason)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
               ON CONFLICT (host) DO UPDATE SET robots_txt = EXCLUDED.robots_txt, robots_fetched_at = EXCLUDED.robots_fetched_at,
                 crawl_delay_s = EXCLUDED.crawl_delay_s, disallow_all = EXCLUDED.disallow_all,
                 consecutive_failures = EXCLUDED.consecutive_failures, blocked_until = EXCLUDED.blocked_until,
                 block_reason = EXCLUDED.block_reason`,
        [h.host, h.robotsTxt, h.robotsFetchedAt, h.crawlDelayS, h.disallowAll, h.failures, h.blockedUntil, h.blockReason]);
    });
  }

  /** Same writes as PgStore.saveDiscovery, but page ids come from a subselect (no RETURNING across statements). */
  async saveDiscovery(system: SystemRow, pages: NewPage[], state: "found" | "none" | "blocked", now: Date): Promise<number[]> {
    await this.cli.tx(async (q) => {
      for (const p of pages) {
        await q(`INSERT INTO crawl.hosts(host) VALUES ($1) ON CONFLICT DO NOTHING`, [p.host]);
        const tier = computeTier({ page_kind: p.page_kind, raw_status: "unknown", opens_on: null, closes_on: null,
          partner_linked: false, last_changed_at: null, created_at: now, blocked: false, not_found: false }, now);
        await q(`INSERT INTO crawl.pages (url, host, system_key, page_kind, discovered_via, tier, next_check_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7)
                 ON CONFLICT (url) DO UPDATE SET system_key = COALESCE(crawl.pages.system_key, EXCLUDED.system_key)`,
          [p.url, p.host, p.system_key, p.page_kind, p.via, tier, now]);
        await q(FANOUT_SYSTEM_SQL.replace("SELECT $1,", "SELECT (SELECT id FROM crawl.pages WHERE url = $4),"),
          [null, system.system_key, p.page_kind, p.url]);
      }
      const retryDays = state === "found" ? 0 : state === "blocked" ? 30 : 90;
      await q(`UPDATE crawl.systems SET discovery_state = $2, discovery_attempts = discovery_attempts + 1,
                      last_discovery_at = $3, next_discovery_at = $3::timestamptz + make_interval(days => $4)
                WHERE system_key = $1`, [system.system_key, state, now, retryDays]);
    });
    return [];
  }

  async requestRediscovery(systemKey: string): Promise<void> {
    await this.cli.tx(async (q) => {
      await q(`UPDATE crawl.systems SET discovery_state = 'pending', next_discovery_at = now() WHERE system_key = $1`, [systemKey]);
    });
  }

  async finishRun(id: number | null, s: RunStats): Promise<void> {
    await super.finishRun(id, s);       // query() flushes pending writes first
    await this.cli.flush();
  }
}
