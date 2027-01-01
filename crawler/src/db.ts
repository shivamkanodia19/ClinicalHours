// Persistence. PgStore talks to Postgres directly (CRAWLER_DATABASE_URL = the crawler_writer role, never
// service_role). DryStore keeps everything in memory, reads systems through the public anon REST API, and writes nothing.
import { readFileSync } from "node:fs";
import pg from "pg";
import type { HostSnapshot } from "./fetch.ts";
import type { Coverage, Member } from "./coverage.ts";
import { fanoutSystemPage } from "./fanout.ts";
import { computeTier, nextCheckAt } from "./scheduler.ts";
import type { AppStatus, ClassifyResult, ClosedReason, Confidence, DiscoveredVia, ProgramKind, Scope } from "./types.ts";

// ---------------------------------------------------------------- shapes
export interface SystemRow { system_key: string; home_url: string; member_count: number }
export interface PageRow {
  id: number; url: string; host: string; system_key: string | null; page_kind: ProgramKind | null;
  etag: string | null; last_modified: string | null; content_hash: string | null;
  raw_status: AppStatus; opens_on: string | null; closes_on: string | null; apply_url: string | null;
  platform: string | null; min_age: number | null; evidence: string | null; confidence: Confidence | null;
  classifier_version: string | null; manual_lock: boolean; tier: number | null; source: string;
  last_changed_at: Date | null; created_at: Date;
  /** HTTP status of the previous fetch (null if never fetched). */
  http_status: number | null;
  /** Saved by a student or showing a positive status (crawl.priority_pages): fetched first, and at least weekly. */
  priority?: boolean;
}
export interface NewPage { url: string; host: string; system_key: string | null; page_kind: ProgramKind; via: DiscoveredVia }
export interface PageCheck {
  http_status: number | null; content_hash: string | null; prev_status: AppStatus | null; new_status: AppStatus | null;
  opens_on: string | null; closes_on: string | null; evidence: string | null; confidence: Confidence | null;
  error: string | null; duration_ms: number;
}
/** Columns of crawl.pages the crawler may change after a fetch. */
export interface PagePatch {
  etag?: string | null; last_modified?: string | null; content_hash?: string | null; final_url?: string | null;
  http_status?: number | null; tier?: number; next_check_at?: Date; last_fetched_at?: Date; last_changed_at?: Date;
  checked_at?: Date; page_kind?: ProgramKind; raw_status?: AppStatus; closed_reason?: ClosedReason | null;
  opens_on?: string | null; closes_on?: string | null; apply_url?: string | null; platform?: string | null;
  min_age?: number | null; evidence?: string | null; confidence?: Confidence | null; classifier_version?: string;
  /** JSON text of a Requirements object (text so both PgStore and CliStore pass it through unchanged). */
  requirements?: string | null;
  /** Describes the page, so (like requirements) written even under manual_lock. */
  volunteer_email?: string | null; volunteer_email_source?: "mailto" | "text" | null;
}
export interface CoverageRow { opportunity_id: string; coverage: Coverage }
export interface RunStats {
  pages_due: number; fetched: number; not_modified: number; unchanged_hash: number; changed: number;
  status_changes: number; errors: number; blocked_hosts: number; systems_discovered: number; pages_discovered: number;
}
export const emptyStats = (): RunStats => ({
  pages_due: 0, fetched: 0, not_modified: 0, unchanged_hash: 0, changed: 0, status_changes: 0, errors: 0,
  blocked_hosts: 0, systems_discovered: 0, pages_discovered: 0,
});

export interface Store {
  readonly dryRun: boolean;
  prepare(): Promise<void>;                                   // sync systems + seed links
  systemsToDiscover(limit: number, offset: number, now: Date): Promise<SystemRow[]>;
  saveDiscovery(system: SystemRow, pages: NewPage[], state: "found" | "none" | "blocked", now: Date): Promise<number[]>;
  /** requestedOpportunityIds: listings students asked about (see requestedOpportunityIds); their pages are read first. */
  duePages(limit: number, now: Date, requestedOpportunityIds?: string[]): Promise<PageRow[]>;
  /** Listings students asked us to check, most asked first (public.crawl_priority_requests). Optional (dry runs have none). */
  requestedOpportunityIds?(): Promise<string[]>;
  loadHost(host: string): Promise<HostSnapshot | null>;
  saveHost(h: HostSnapshot): Promise<void>;
  savePage(pageId: number, patch: PagePatch, check: PageCheck | null, review: string | null, coverage?: CoverageRow[]): Promise<void>;
  /** Facilities a page was fanned out to, with what is needed to tell whether the page names them. Optional (dry runs have none). */
  membersOfPage?(pageId: number): Promise<Member[]>;
  requestRediscovery(systemKey: string): Promise<void>;
  startRun(gitSha: string | null): Promise<number | null>;
  finishRun(id: number | null, s: RunStats): Promise<void>;
}

// ---------------------------------------------------------------- Postgres
export interface Db {
  query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<T[]>;
  tx<T>(fn: (q: Db["query"]) => Promise<T>): Promise<T>;
  end(): Promise<void>;
}

export function pgDb(url: string): Db {
  const local = /@(?:localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
  // max 4 stays under crawler_writer's connection limit (5). connectionTimeoutMillis keeps a dead pooler from hanging the
  // job; the role already carries statement_timeout=120s server-side.
  const pool = new pg.Pool({
    connectionString: url, max: 4, connectionTimeoutMillis: 20_000, idleTimeoutMillis: 30_000,
    application_name: "clinicalhours-crawler", ssl: local ? undefined : { rejectUnauthorized: false },
  });
  // The pooler closes idle connections; without a handler an 'error' event on an idle client crashes the whole run.
  pool.on("error", (e) => console.error(`warning: idle database connection error: ${e.message}`));
  return {
    async query(sql, params) { return (await pool.query(sql, params as any[])).rows; },
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        const out = await fn(async (sql, params) => (await c.query(sql, params as any[])).rows as any);
        await c.query("COMMIT");
        return out;
      } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; }
      finally { c.release(); }
    },
    end: () => pool.end(),
  };
}

/** The database or its pooler is up but too busy to let us in. A wrong password is not on this list: repeating it cannot help. */
const BUSY = /EAUTHQUERY|connection to database not available|ECHECKOUTTIMEOUT|timeout exceeded when trying to connect|connection terminated|ECONNRESET|ETIMEDOUT|the database system is (?:starting up|shutting down|in recovery)/i;

/** Waits for the free-tier database to accept a connection, for about seven minutes at most, before any work starts. */
export async function waitForDb(db: Db, opts: { waitsMs?: number[]; log?: (s: string) => void } = {}): Promise<void> {
  const { waitsMs = [30_000, 60_000, 120_000, 180_000], log = console.log } = opts;
  for (let i = 0; ; i++) {
    try { await db.query("SELECT 1"); return; }
    catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (i >= waitsMs.length || !BUSY.test(msg)) throw e;
      log(`warning: database busy (${msg}), trying again in ${waitsMs[i] / 1000}s`);
      await new Promise((r) => setTimeout(r, waitsMs[i]));
    }
  }
}

const PATCH_COLS: (keyof PagePatch)[] = [
  "etag", "last_modified", "content_hash", "final_url", "http_status", "tier", "next_check_at", "last_fetched_at",
  "last_changed_at", "checked_at", "page_kind", "raw_status", "closed_reason", "opens_on", "closes_on", "apply_url",
  "platform", "min_age", "evidence", "confidence", "classifier_version", "requirements",
  "volunteer_email", "volunteer_email_source",
];

export class PgStore implements Store {
  readonly dryRun = false;
  constructor(private db: Db) {}

  async prepare(): Promise<void> {
    await this.db.query(`
      INSERT INTO crawl.systems (system_key, home_url, member_count)
      SELECT system_key, 'https://' || mode() WITHIN GROUP (ORDER BY website_host), count(*)
        FROM crawl.opportunity_sites GROUP BY system_key
      ON CONFLICT (system_key) DO UPDATE SET member_count = EXCLUDED.member_count`);
    await this.db.tx(async (q) => {
      await q(`INSERT INTO crawl.hosts(host)
               SELECT DISTINCT lower(substring(application_url from '^https?://([^/:?#]+)')) FROM crawl.seed_links
               ON CONFLICT DO NOTHING`);
      await q(`INSERT INTO crawl.pages (url, host, system_key, discovered_via, tier, next_check_at)
               SELECT DISTINCT ON (application_url) application_url,
                      lower(substring(application_url from '^https?://([^/:?#]+)')), NULL, 'seed_application_links', 3, now()
                 FROM crawl.seed_links ORDER BY application_url
               ON CONFLICT (url) DO NOTHING`);
      await q(`INSERT INTO crawl.page_opportunities (page_id, opportunity_id, scope)
               SELECT p.id, sl.opportunity_id, CASE sl.match_type WHEN 'name' THEN 'facility' ELSE 'system' END
                 FROM crawl.seed_links sl JOIN crawl.pages p ON p.url = sl.application_url
               ON CONFLICT DO NOTHING`);
    });
  }

  systemsToDiscover(limit: number, offset: number, now: Date): Promise<SystemRow[]> {
    return this.db.query<SystemRow>(
      `SELECT system_key, home_url, member_count FROM crawl.systems
        WHERE (discovery_state = 'pending' OR (discovery_state = 'blocked' AND next_discovery_at <= $1))
          AND next_discovery_at <= $1
        ORDER BY member_count DESC, system_key LIMIT $2 OFFSET $3`, [now, limit, offset]);
  }

  async saveDiscovery(system: SystemRow, pages: NewPage[], state: "found" | "none" | "blocked", now: Date): Promise<number[]> {
    return this.db.tx(async (q) => {
      const ids: number[] = [];
      for (const p of pages) {
        await q(`INSERT INTO crawl.hosts(host) VALUES ($1) ON CONFLICT DO NOTHING`, [p.host]);
        const tier = computeTier({ page_kind: p.page_kind, raw_status: "unknown", opens_on: null, closes_on: null,
          partner_linked: false, last_changed_at: null, created_at: now, blocked: false, not_found: false }, now);
        const [row] = await q<{ id: number }>(
          `INSERT INTO crawl.pages (url, host, system_key, page_kind, discovered_via, tier, next_check_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (url) DO UPDATE SET system_key = COALESCE(crawl.pages.system_key, EXCLUDED.system_key)
           RETURNING id`, [p.url, p.host, p.system_key, p.page_kind, p.via, tier, now]);
        ids.push(row.id);
        await fanoutSystemPage(q, row.id, system.system_key, p.page_kind);
      }
      const retryDays = state === "found" ? 0 : state === "blocked" ? 30 : 90;
      await q(`UPDATE crawl.systems SET discovery_state = $2, discovery_attempts = discovery_attempts + 1,
                      last_discovery_at = $3, next_discovery_at = $3::timestamptz + make_interval(days => $4)
                WHERE system_key = $1`, [system.system_key, state, now, retryDays]);
      return ids;
    });
  }

  async requestedOpportunityIds(): Promise<string[]> {
    const rows = await this.db.query<{ opportunity_id: string }>(`SELECT opportunity_id::text FROM public.crawl_priority_requests(200, 60)`);
    return rows.map((r) => r.opportunity_id);
  }

  async duePages(limit: number, now: Date, requestedOpportunityIds: string[] = []): Promise<PageRow[]> {
    // Pages of listings a student asked us to check go first and are re-fetched after one day even when not due (the request
    // clears via status_requests_mark_covered() once a covered page is read). Priority pages (saved by a student, or showing a positive status) go first and are re-fetched at least weekly even
    // when their own schedule says later (an unchanged page used to fall to the monthly tier). Blocked hosts are never forced.
    return this.db.query<PageRow>(
      `SELECT p.id, p.url, p.host, p.system_key, p.page_kind, p.etag, p.last_modified, p.content_hash, p.raw_status,
              p.opens_on::text, p.closes_on::text, p.apply_url, p.platform, p.min_age, p.evidence, p.confidence, p.classifier_version,
              p.manual_lock, p.tier, p.source::text, p.last_changed_at, p.created_at, p.http_status,
              (pp.page_id IS NOT NULL) AS priority
         FROM crawl.pages p LEFT JOIN crawl.priority_pages pp ON pp.page_id = p.id
        WHERE p.tier IS NOT NULL
          AND (p.next_check_at <= $1
               OR (pp.page_id IS NOT NULL AND p.last_fetched_at <= $1::timestamptz - interval '7 days'
                   AND NOT EXISTS (SELECT 1 FROM crawl.hosts h WHERE h.host = p.host AND h.blocked_until > $1))
               OR (EXISTS (SELECT 1 FROM crawl.page_opportunities po WHERE po.page_id = p.id AND po.opportunity_id = ANY ($3::uuid[]))
                   AND coalesce(p.last_fetched_at, '-infinity') <= $1::timestamptz - interval '1 day'
                   AND NOT EXISTS (SELECT 1 FROM crawl.hosts h WHERE h.host = p.host AND h.blocked_until > $1)))
        ORDER BY EXISTS (SELECT 1 FROM crawl.page_opportunities po WHERE po.page_id = p.id AND po.opportunity_id = ANY ($3::uuid[])) DESC,
                 (pp.page_id IS NOT NULL) DESC, p.tier, p.next_check_at, p.id LIMIT $2`, [now, limit, requestedOpportunityIds]);
  }

  async membersOfPage(pageId: number): Promise<Member[]> {
    return this.db.query<Member>(
      `SELECT po.opportunity_id::text AS id, po.scope, s.name, s.city, s.state_code::text AS state_code, s.website_host, s.system_key
         FROM crawl.page_opportunities po JOIN crawl.opportunity_sites s ON s.id = po.opportunity_id
        WHERE po.page_id = $1`, [pageId]);
  }

  async loadHost(host: string): Promise<HostSnapshot | null> {
    const [r] = await this.db.query(`SELECT * FROM crawl.hosts WHERE host = $1`, [host]);
    if (!r) return null;
    return {
      host, robotsTxt: r.robots_txt, robotsFetchedAt: r.robots_fetched_at, crawlDelayS: r.crawl_delay_s,
      disallowAll: r.disallow_all, failures: r.consecutive_failures, blockedUntil: r.blocked_until, blockReason: r.block_reason,
    };
  }

  async saveHost(h: HostSnapshot): Promise<void> {
    await this.db.query(
      `INSERT INTO crawl.hosts (host, robots_txt, robots_fetched_at, crawl_delay_s, disallow_all, consecutive_failures, blocked_until, block_reason)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (host) DO UPDATE SET robots_txt = EXCLUDED.robots_txt, robots_fetched_at = EXCLUDED.robots_fetched_at,
         crawl_delay_s = EXCLUDED.crawl_delay_s, disallow_all = EXCLUDED.disallow_all,
         consecutive_failures = EXCLUDED.consecutive_failures, blocked_until = EXCLUDED.blocked_until,
         block_reason = EXCLUDED.block_reason`,
      [h.host, h.robotsTxt, h.robotsFetchedAt, h.crawlDelayS, h.disallowAll, h.failures, h.blockedUntil, h.blockReason]);
  }

  /** One transaction per page: kill the process at any point and the next run sees a consistent row. */
  async savePage(pageId: number, patch: PagePatch, check: PageCheck | null, review: string | null, coverage?: CoverageRow[]): Promise<void> {
    const cols = PATCH_COLS.filter((c) => c in patch);
    await this.db.tx(async (q) => {
      if (cols.length) {
        const hasStatus = STATUS_COLS.some((c) => cols.includes(c));
        await q(`UPDATE crawl.pages SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")}
                  WHERE id = $1${hasStatus ? " AND manual_lock IS NOT TRUE" : ""}`,
          [pageId, ...cols.map((c) => (patch as any)[c])]);
      }
      if (check) {
        await q(`INSERT INTO crawl.page_checks (page_id, http_status, content_hash, prev_status, new_status, opens_on, closes_on,
                                                evidence, confidence, error, duration_ms)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [pageId, check.http_status, check.content_hash, check.prev_status, check.new_status, check.opens_on,
           check.closes_on, check.evidence, check.confidence, check.error, check.duration_ms]);
      }
      // Which facilities this page speaks for. One statement per value (ids passed as one comma list so the CLI store can inline it).
      const byValue = new Map<string, string[]>();
      for (const c of coverage ?? []) byValue.set(c.coverage, [...(byValue.get(c.coverage) ?? []), c.opportunity_id]);
      for (const [value, ids] of byValue) {
        await q(`UPDATE crawl.page_opportunities SET coverage = $3, covered_at = now()
                  WHERE page_id = $1 AND opportunity_id = ANY (string_to_array($2, ',')::uuid[])
                    AND (coverage IS DISTINCT FROM $3)`, [pageId, ids.join(","), value]);
      }
      if (review) {
        await q(`INSERT INTO crawl.review_queue (page_id, reason) VALUES ($1,$2)
                 ON CONFLICT (page_id) DO UPDATE SET reason = EXCLUDED.reason, created_at = now(), resolved_at = NULL
                  WHERE crawl.review_queue.resolved_at IS NOT NULL OR crawl.review_queue.reason <> EXCLUDED.reason`,
          [pageId, review]);
      }
    });
  }

  async requestRediscovery(systemKey: string): Promise<void> {
    await this.db.query(
      `UPDATE crawl.systems SET discovery_state = 'pending', next_discovery_at = now() WHERE system_key = $1`, [systemKey]);
  }

  async startRun(gitSha: string | null): Promise<number | null> {
    await this.db.query(STALE_RUNS_SQL);
    const [r] = await this.db.query<{ id: number }>(`INSERT INTO crawl.runs (git_sha) VALUES ($1) RETURNING id`, [gitSha]);
    return r.id;
  }

  async finishRun(id: number | null, s: RunStats): Promise<void> {
    if (id === null) return;
    await this.db.query(
      `UPDATE crawl.runs SET finished_at = now(), pages_due=$2, fetched=$3, not_modified=$4, unchanged_hash=$5, changed=$6,
         status_changes=$7, errors=$8, blocked_hosts=$9, systems_discovered=$10, pages_discovered=$11 WHERE id = $1`,
      [id, s.pages_due, s.fetched, s.not_modified, s.unchanged_hash, s.changed, s.status_changes, s.errors,
       s.blocked_hosts, s.systems_discovered, s.pages_discovered]);
  }
}

/**
 * Runs that started over 6 h ago and never finished (killed runner, timeout) are closed at the start of the next run
 * so dashboards show no ghosts. crawl.runs has no note column, so `errors` is bumped by one to mark the run as failed.
 */
export const STALE_RUNS_SQL = `UPDATE crawl.runs SET finished_at = now(), errors = errors + 1
  WHERE finished_at IS NULL AND started_at < now() - interval '6 hours'`;

/** Status-bearing columns: manual_lock pages never get these written by the crawler. */
const STATUS_COLS: (keyof PagePatch)[] = [
  "raw_status", "closed_reason", "opens_on", "closes_on", "apply_url", "platform", "min_age", "evidence", "confidence",
];

// ---------------------------------------------------------------- Dry run (writes nothing)
function readEnvLocal(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const here = new URL("../../.env.local", import.meta.url).pathname;
    for (const line of readFileSync(here, "utf8").split("\n")) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch { /* no .env.local */ }
  return out;
}

export class DryStore implements Store {
  readonly dryRun = true;
  private systems: SystemRow[] = [];
  private pages: PageRow[] = [];
  private nextId = 1;
  constructor(private systemsOverride?: SystemRow[]) {}

  async prepare(): Promise<void> {
    if (this.systemsOverride) { this.systems = this.systemsOverride; return; }
    const env = { ...readEnvLocal(), ...process.env } as Record<string, string | undefined>;
    const base = env.CRAWLER_SUPABASE_URL ?? env.VITE_SUPABASE_URL;
    const key = env.CRAWLER_SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!base || !key) throw new Error("dry-run needs CRAWLER_DATABASE_URL or the public anon URL/key (.env.local)");
    const counts = new Map<string, Map<string, number>>();
    for (let from = 0; ; from += 1000) {
      const r = await fetch(
        `${base}/rest/v1/opportunities?select=system_key,website_host&website_host=not.is.null&system_key=not.is.null&order=id`,
        { headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${from}-${from + 999}` } });
      if (!r.ok) throw new Error(`rest ${r.status}`);
      const rows = (await r.json()) as { system_key: string; website_host: string }[];
      for (const row of rows) {
        const m = counts.get(row.system_key) ?? new Map<string, number>();
        m.set(row.website_host, (m.get(row.website_host) ?? 0) + 1);
        counts.set(row.system_key, m);
      }
      if (rows.length < 1000) break;
    }
    this.systems = [...counts].map(([system_key, hosts]) => {
      const host = [...hosts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
      return { system_key, home_url: `https://${host}`, member_count: [...hosts.values()].reduce((a, b) => a + b, 0) };
    }).sort((a, b) => b.member_count - a.member_count || a.system_key.localeCompare(b.system_key));
  }

  async systemsToDiscover(limit: number, offset: number): Promise<SystemRow[]> { return this.systems.slice(offset, offset + limit); }

  async saveDiscovery(system: SystemRow, pages: NewPage[], _state: string, now: Date): Promise<number[]> {
    return pages.map((p) => {
      const id = this.nextId++;
      this.pages.push({
        id, url: p.url, host: p.host, system_key: p.system_key, page_kind: p.page_kind, etag: null, last_modified: null,
        content_hash: null, raw_status: "unknown", opens_on: null, closes_on: null, apply_url: null, platform: null,
        min_age: null, evidence: null, confidence: null, classifier_version: null, manual_lock: false, tier: 3,
        source: "facility_website", last_changed_at: null, created_at: now, http_status: null,
      });
      return id;
    });
  }

  async duePages(limit: number): Promise<PageRow[]> { return this.pages.splice(0, limit); }
  async loadHost(): Promise<HostSnapshot | null> { return null; }
  async saveHost(): Promise<void> {}
  async savePage(): Promise<void> {}
  async requestRediscovery(): Promise<void> {}
  async startRun(): Promise<number | null> { return null; }
  async finishRun(): Promise<void> {}
}

export { nextCheckAt };
export type { ClassifyResult, Scope };
