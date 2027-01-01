// Crawl orchestrator + CLI:  npm run crawl -- --limit 20 --dry-run
//   (--discover-limit N caps systems discovered; default = --limit)
//   A. discovery for systems that have no pages yet   B. fetch + classify pages that are due
// --dry-run reads (public anon REST) but never writes: no DB, no files.
import "./env.ts";                       // must stay first: loads .env.local before types.ts reads CRAWLER_CONTACT
import { pathToFileURL } from "node:url";
import { CLASSIFIER_VERSION, classify } from "./classify/index.ts";
import { computeCoverage } from "./coverage.ts";
import { DryStore, emptyStats, type CoverageRow, pgDb, PgStore, type PageCheck, type PagePatch, type PageRow, type Db, type RunStats, type Store, type SystemRow, waitForDb } from "./db.ts";
import { discoverSystem } from "./discover.ts";
import { extract } from "./extract.ts";
import { hostChanged } from "./fanout.ts";
import { Fetcher } from "./fetch.ts";
import { parseRobots } from "./robots.ts";
import { CliDb, CliStore } from "./store-cli.ts";
import { computeTier, errorBackoff, nextCheckAt } from "./scheduler.ts";
import { CONTACT, MAX_CONCURRENCY, type AppStatus } from "./types.ts";

export interface RunOpts {
  limit: number;
  /** Cap on systems discovered this run; defaults to `limit`. */
  discoverLimit?: number;
  offset?: number;
  verbose?: boolean;
  now?: () => Date;
  log?: (line: string) => void;
  /** Soft deadline: after this many minutes no new page or system is started (work in flight finishes), the run is
   *  closed normally and the rest stays due for the next run. Keeps a slow run inside the Actions job timeout. */
  maxMinutes?: number;
}

/** Health of a finished run, for the process exit code. A run that fetched nothing although many pages were due means the
 *  network, the runner's IP or the user agent is being refused: that must fail the job, not look like a quiet success. */
export function runProblem(s: RunStats): string | null {
  if (s.pages_due >= 20 && s.fetched + s.not_modified === 0) {
    return `all ${s.pages_due} due pages failed (0 fetched, ${s.errors} errors): the runner may be blocked or offline`;
  }
  if (s.pages_due >= 50 && s.errors / s.pages_due > 0.6) {
    return `${s.errors} errors for ${s.pages_due} due pages (over 60%)`;
  }
  return null;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

const INTO_OR_OUT_OF: AppStatus[] = ["accepting", "closed"];
const POSITIVE: AppStatus[] = ["accepting", "opening_soon", "rolling"];

export async function runCrawl(store: Store, fetcher: Fetcher, opts: RunOpts): Promise<RunStats> {
  const log = opts.log ?? (() => {});
  const nowFn = opts.now ?? (() => new Date());
  const stats = emptyStats();
  const deadline = opts.maxMinutes ? nowFn().getTime() + opts.maxMinutes * 60_000 : Infinity;
  let deadlineHit = false;
  const outOfTime = () => {
    if (nowFn().getTime() < deadline) return false;
    deadlineHit = true;
    return true;
  };
  await store.prepare();
  const runId = await store.startRun(process.env.GITHUB_SHA ?? null);
  let finished = false;
  try {
    await crawlPhases(store, fetcher, opts, stats, log, nowFn, outOfTime);
    finished = true;
  } finally {
    // A crash in a phase still closes the run row (errors + 1) so it never lingers as a ghost; per-page writes are
    // already committed one transaction at a time, so nothing is left half-written.
    const final = finished ? stats : { ...stats, errors: stats.errors + 1 };
    await store.finishRun(runId, final).catch((e) => log(`warning: could not close run ${runId}: ${(e as Error).message}`));
  }
  if (deadlineHit) log(`warning: time limit of ${opts.maxMinutes} min reached; ${Math.max(0, stats.pages_due - stats.fetched - stats.not_modified)} due pages left for the next run`);
  return stats;
}

async function crawlPhases(
  store: Store, fetcher: Fetcher, opts: RunOpts, stats: RunStats, log: (s: string) => void, nowFn: () => Date, outOfTime: () => boolean,
): Promise<void> {
  // ------------------------------------------------------------ A. discovery
  const systems = await store.systemsToDiscover(opts.discoverLimit ?? opts.limit, opts.offset ?? 0, nowFn());
  await pool(systems, MAX_CONCURRENCY, async (system) => {
    if (outOfTime()) return;
    const now = nowFn();
    try {
      const d = await discoverSystem(fetcher, system.system_key, system.home_url);
      const pages = d.pages.map((p) => ({
        url: p.url, host: new URL(p.url).hostname.toLowerCase(), system_key: system.system_key, page_kind: p.kind, via: p.via,
      }));
      const state = d.blocked || !d.homeOk ? "blocked" : pages.length ? "found" : "none";
      await store.saveDiscovery(system, pages, state, now);
      stats.systems_discovered++;
      stats.pages_discovered += pages.length;
      log(`discover ${system.system_key} (${system.member_count}): ${state} ${pages.map((p) => `${p.page_kind}:${p.url}`).join(" | ")} ${d.notes.join(",")}`);
    } catch (e) {
      stats.errors++;
      log(`discover ${system.system_key}: ERROR ${(e as Error).message}`);
    }
  });

  // ------------------------------------------------------------ B. due pages
  // Listings students asked about go first. A failed lookup (grant missing, database hiccup) must not stop the crawl.
  let requested: string[] = [];
  try { requested = (await store.requestedOpportunityIds?.()) ?? []; }
  catch (e) { log(`warning: could not read the student request queue: ${(e as Error).message}`); }
  const due = outOfTime() ? [] : await store.duePages(opts.limit, nowFn(), requested);
  stats.pages_due = due.length;
  const byHost = new Map<string, PageRow[]>();
  for (const p of due) byHost.set(p.host, [...(byHost.get(p.host) ?? []), p]);

  await pool([...byHost], MAX_CONCURRENCY, async ([host, pages]) => {
    if (outOfTime()) return;
    const h = await store.loadHost(host);
    if (h) {
      const fresh = h.robotsTxt !== null && h.robotsFetchedAt !== null;
      fetcher.seedHost(h, fresh ? parseRobots(`https://${host}/robots.txt`, h.robotsTxt!) : null);
    }
    for (const page of pages) {
      if (outOfTime()) break;
      try { await processPage(store, fetcher, page, stats, nowFn(), log); }
      catch (e) { stats.errors++; log(`page ${page.url}: ERROR ${(e as Error).message}`); }
    }
    const snap = fetcher.snapshot(host);
    if (fetcher.isBlocked(host)) stats.blocked_hosts++;
    await store.saveHost(snap);
  });
}

async function coverageOf(store: Store, page: PageRow, text: string, title: string): Promise<CoverageRow[] | undefined> {
  if (!store.membersOfPage) return undefined;
  const members = await store.membersOfPage(page.id);
  if (!members.length) return undefined;
  return [...computeCoverage(members, text, title, page.system_key, page.host)].map(([opportunity_id, coverage]) => ({ opportunity_id, coverage }));
}

async function processPage(store: Store, fetcher: Fetcher, page: PageRow, stats: RunStats, now: Date, log: (s: string) => void): Promise<void> {
  const sameVersion = page.classifier_version === CLASSIFIER_VERSION;
  const r = await fetcher.get(page.url, sameVersion ? { etag: page.etag, lastModified: page.last_modified } : {});
  const partner = page.source === "hospital_partner";
  const tierOf = (p: Partial<PageRow>, extra: { blocked?: boolean; not_found?: boolean } = {}) =>
    computeTier({
      page_kind: p.page_kind ?? page.page_kind, raw_status: p.raw_status ?? page.raw_status,
      opens_on: p.opens_on ?? page.opens_on, closes_on: p.closes_on ?? page.closes_on, partner_linked: partner,
      last_changed_at: p.last_changed_at ?? page.last_changed_at, created_at: page.created_at,
      priority: !!page.priority || POSITIVE.includes((p.raw_status ?? page.raw_status) as AppStatus),
      blocked: !!extra.blocked, not_found: !!extra.not_found,
    }, now);
  const errCheck = (error: string): PageCheck => ({
    http_status: r.status, content_hash: page.content_hash, prev_status: page.raw_status, new_status: null,
    opens_on: null, closes_on: null, evidence: null, confidence: null, error, duration_ms: r.durationMs,
  });

  // ---- failures
  if (r.outcome === "blocked" || r.outcome === "robots") {
    stats.errors++;
    const snap = fetcher.snapshot(page.host);
    const until = snap.blockedUntil ?? new Date(now.getTime() + 30 * 86_400_000);
    await store.savePage(page.id, { tier: 4, next_check_at: until, last_fetched_at: now }, errCheck(r.error ?? r.outcome), null);
    log(`  ${page.url} -> ${r.outcome} (${r.error})`);
    return;
  }
  if (r.outcome === "error" || (r.outcome === "http_error" && r.status !== 404 && r.status !== 410)) {
    stats.errors++;
    const fails = Math.max(1, fetcher.snapshot(page.host).failures);
    await store.savePage(page.id, { next_check_at: errorBackoff(fails, now), last_fetched_at: now, http_status: r.status }, errCheck(r.error ?? "error"), null);
    log(`  ${page.url} -> ${r.outcome} ${r.error ?? r.status}`);
    return;
  }
  if (r.outcome === "http_error") {                       // 404 / 410: gone. Rediscover the system, park the page.
    stats.errors++;
    // One 404 can be a CDN or deploy glitch. A page that holds a real status keeps it until a second consecutive
    // 404/410 (checked again tomorrow); only then is the status dropped.
    if (page.raw_status !== "unknown" && page.http_status !== 404 && page.http_status !== 410) {
      await store.savePage(page.id, { next_check_at: errorBackoff(1, now), last_fetched_at: now, http_status: r.status }, errCheck(`http_${r.status}_first`), null);
      log(`  ${page.url} -> gone? (${r.status}), keeping status until the next check`);
      return;
    }
    if (page.system_key) await store.requestRediscovery(page.system_key);
    await store.savePage(page.id, {
      tier: 4, next_check_at: nextCheckAt(4, page.id, now), last_fetched_at: now, http_status: r.status,
      raw_status: "unknown", confidence: null, evidence: null, opens_on: null, closes_on: null, closed_reason: null,
    }, errCheck(`http_${r.status}`), null);
    log(`  ${page.url} -> gone (${r.status})`);
    return;
  }
  if (r.outcome === "not_html") {
    await store.savePage(page.id, { tier: 4, next_check_at: nextCheckAt(4, page.id, now), last_fetched_at: now, http_status: r.status }, errCheck("not_html"), null);
    return;
  }

  // ---- 304
  if (r.outcome === "not_modified") {
    stats.not_modified++;
    const tier = tierOf({});
    await store.savePage(page.id, {
      last_fetched_at: now, checked_at: now, http_status: 304, tier, next_check_at: nextCheckAt(tier, page.id, now),
    }, null, null);
    return;
  }

  // ---- 200
  stats.fetched++;
  if (hostChanged(page.host, r.finalUrl) && page.system_key) await store.requestRediscovery(page.system_key);
  const ex = extract(r.body ?? "", r.finalUrl);
  // Which of the facilities this page was fanned out to does it actually speak for? (see coverage.ts)
  const coverage = await coverageOf(store, page, ex.text, ex.title);
  const hashChanged = ex.hash !== page.content_hash;
  const base: PagePatch = {
    etag: r.etag, last_modified: r.lastModified, final_url: r.finalUrl, http_status: r.status, last_fetched_at: now,
    content_hash: ex.hash,
  };

  if (!hashChanged && sameVersion) {
    stats.unchanged_hash++;
    const tier = tierOf({});
    await store.savePage(page.id, { ...base, checked_at: now, tier, next_check_at: nextCheckAt(tier, page.id, now) }, null, null, coverage);
    return;
  }

  const res = classify(ex.text, r.finalUrl, ex.mainLinks, isoDay(now), ex.title, ex.mailtos);
  if (hashChanged) stats.changed++;
  const statusChanged = res.status !== page.raw_status;
  if (statusChanged && !page.manual_lock) stats.status_changes++;
  const kind = res.program !== "general_volunteer" ? res.program : (page.page_kind ?? res.program);
  const next: Partial<PageRow> = {
    page_kind: kind, raw_status: res.status, opens_on: res.opens_on, closes_on: res.closes_on,
    last_changed_at: hashChanged ? now : page.last_changed_at ?? undefined,
  };
  const tier = tierOf(next);
  const patch: PagePatch = {
    ...base, page_kind: kind, tier, next_check_at: nextCheckAt(tier, page.id, now), checked_at: now,
    last_changed_at: hashChanged ? now : undefined,
    classifier_version: CLASSIFIER_VERSION,
    // not a status column: written under manual_lock too, since it only describes the page
    requirements: res.requirements ? JSON.stringify(res.requirements) : null,
    volunteer_email: res.volunteer_email, volunteer_email_source: res.volunteer_email_source,
  };
  if (!hashChanged) delete patch.last_changed_at;
  if (!page.manual_lock) {
    Object.assign(patch, {
      raw_status: res.status, closed_reason: res.closed_reason, opens_on: res.opens_on, closes_on: res.closes_on,
      apply_url: res.apply_url, platform: res.platform, min_age: res.min_age, evidence: res.evidence, confidence: res.confidence,
    } satisfies PagePatch);
  }
  // Under manual_lock the classifier output is not applied, so the history row records the (unchanged) locked status.
  const applied = page.manual_lock ? null : res;
  const check: PageCheck | null = hashChanged || (statusChanged && !page.manual_lock) ? {
    http_status: r.status, content_hash: ex.hash, prev_status: page.raw_status, new_status: applied ? res.status : page.raw_status,
    opens_on: applied ? res.opens_on : page.opens_on, closes_on: applied ? res.closes_on : page.closes_on,
    evidence: applied ? res.evidence : page.evidence, confidence: applied ? res.confidence : page.confidence,
    error: page.manual_lock ? "manual_lock" : null, duration_ms: r.durationMs,
  } : null;
  let review: string | null = null;
  if (!page.manual_lock) {
    if (res.conflict) review = "conflict";
    else if ((tier === 1 || page.tier === 1) && statusChanged && page.raw_status !== "unknown"
      && (INTO_OR_OUT_OF.includes(page.raw_status) || INTO_OR_OUT_OF.includes(res.status))) review = "tier1_status_change";
  }
  await store.savePage(page.id, patch, check, review, coverage);
  log(`  ${page.url} -> ${res.status}/${res.confidence} kind=${kind}${res.opens_on ? ` opens=${res.opens_on}` : ""}${res.closes_on ? ` closes=${res.closes_on}` : ""}${res.min_age ? ` age=${res.min_age}` : ""}${res.platform ? ` platform=${res.platform}` : ""} | ${res.evidence ?? ""} [${res.reasons.join(",")}]`);
}

// ---------------------------------------------------------------- CLI
export function parseArgs(argv: string[]): { limit: number; discoverLimit: number; offset: number; dryRun: boolean; verbose: boolean; viaCli: boolean; maxMinutes?: number } {
  const out = { limit: 2500, discoverLimit: undefined as number | undefined, offset: 0, dryRun: false, verbose: false, viaCli: false, maxMinutes: undefined as number | undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") out.dryRun = true;
    else if (a === "--verbose") out.verbose = true;
    else if (a === "--via-cli") out.viaCli = true;
    else if (a === "--limit") out.limit = Math.max(1, Number(argv[++i]));
    else if (a === "--discover-limit") out.discoverLimit = Math.max(1, Number(argv[++i]));
    else if (a.startsWith("--discover-limit=")) out.discoverLimit = Math.max(1, Number(a.slice(17)));
    else if (a === "--max-minutes") out.maxMinutes = Number(argv[++i]);
    else if (a.startsWith("--max-minutes=")) out.maxMinutes = Number(a.slice(14));
    else if (a === "--offset") out.offset = Math.max(0, Number(argv[++i]));
    else if (a.startsWith("--limit=")) out.limit = Math.max(1, Number(a.slice(8)));
    else if (a.startsWith("--offset=")) out.offset = Math.max(0, Number(a.slice(9)));
  }
  if (out.discoverLimit === undefined) out.discoverLimit = out.limit;
  if (!Number.isFinite(out.limit) || !Number.isFinite(out.offset) || !Number.isFinite(out.discoverLimit)) throw new Error("bad --limit/--offset/--discover-limit");
  if (out.maxMinutes !== undefined && !(Number.isFinite(out.maxMinutes) && out.maxMinutes > 0)) throw new Error("bad --max-minutes");
  return out as { limit: number; discoverLimit: number; offset: number; dryRun: boolean; verbose: boolean; viaCli: boolean; maxMinutes?: number };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const log = (s: string) => console.log(s);
  if (!CONTACT) {
    if (!args.dryRun) throw new Error("CRAWLER_CONTACT is not set: the bot User-Agent must carry a contact address. Set it in the environment.");
    log("warning: CRAWLER_CONTACT not set; the User-Agent has no contact address (dry-run only)");
  }
  const fetcher = new Fetcher();
  log(`User-Agent: ${CONTACT ? fetcher.userAgent.split(CONTACT).join("<contact>") : fetcher.userAgent}`);   // logs may be public
  let store: Store;
  let db: Db | null = null;
  const url = process.env.CRAWLER_DATABASE_URL;
  const cliRef = process.env.CRAWLER_SUPABASE_PROJECT_REF ?? process.env.VITE_SUPABASE_PROJECT_ID;
  const useCli = args.viaCli && !url;
  if (args.viaCli && url) log("note: CRAWLER_DATABASE_URL is set, ignoring --via-cli");
  if (useCli && !cliRef) throw new Error("--via-cli needs CRAWLER_SUPABASE_PROJECT_REF (or VITE_SUPABASE_PROJECT_ID) and a logged-in supabase CLI");
  if (args.dryRun) {
    // --via-cli --dry-run: read the system list through the CLI (read-only), still write nothing anywhere.
    let systems: SystemRow[] | undefined;
    if (useCli) {
      const cli = new CliDb({ projectRef: cliRef!, log });
      systems = await cli.query<SystemRow>(`
        SELECT system_key, 'https://' || mode() WITHIN GROUP (ORDER BY website_host) AS home_url, count(*)::int AS member_count
          FROM crawl.opportunity_sites GROUP BY system_key ORDER BY member_count DESC, system_key`);
    }
    store = new DryStore(systems);
  } else if (url) {
    db = pgDb(url);
    await waitForDb(db, { log });
    store = new PgStore(db);
  } else if (useCli) {
    const cli = new CliDb({ projectRef: cliRef!, log });
    db = cli;
    store = new CliStore(cli);
  } else throw new Error("CRAWLER_DATABASE_URL is required (the crawler_writer role, not service_role); or pass --via-cli with a logged-in supabase CLI");
  const started = Date.now();
  const stats = await runCrawl(store, fetcher, { limit: args.limit, discoverLimit: args.discoverLimit, offset: args.offset, verbose: args.verbose, maxMinutes: args.maxMinutes, log });
  log(`${args.dryRun ? "[dry-run, nothing written] " : ""}done in ${((Date.now() - started) / 1000).toFixed(0)}s, ${fetcher.requestCount} requests: ${JSON.stringify(stats)}`);
  await db?.end();
  const problem = runProblem(stats);
  if (problem) { console.error(`error: ${problem}`); process.exit(1); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(String(e?.message ?? e)); process.exit(1); });
}
