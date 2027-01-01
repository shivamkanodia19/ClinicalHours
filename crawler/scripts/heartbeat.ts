/**
 * Crawl heartbeat (read only):  npx tsx crawler/scripts/heartbeat.ts
 * Reads crawl.runs / crawl.pages / crawl.page_checks / directory.meta through CRAWLER_DATABASE_URL (the crawler_writer role, SELECT only here),
 * applies the limits in crawler/src/health.ts, prints a markdown report (also to $GITHUB_STEP_SUMMARY) and exits 1 on a problem.
 * No LLM, no web requests. Prints counters only, never the connection string.
 */
import "../src/env.ts";
import { appendFileSync } from "node:fs";
import { pgDb, waitForDb } from "../src/db.ts";
import { evaluateHeartbeat, POSITIVE_STATUSES, type CronJob, type RunRow } from "../src/health.ts";

async function main(): Promise<void> {
  const url = process.env.CRAWLER_DATABASE_URL;
  if (!url) { console.error("error: CRAWLER_DATABASE_URL is empty, so the heartbeat cannot check anything"); process.exit(1); }
  const db = pgDb(url);
  try {
    await waitForDb(db);
    const runs = await db.query<RunRow>(
      `SELECT id, started_at, finished_at, pages_due, fetched, not_modified, errors, git_sha
         FROM crawl.runs WHERE finished_at IS NOT NULL ORDER BY id DESC LIMIT 6`);
    const [due] = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM crawl.pages WHERE tier IS NOT NULL AND next_check_at <= now()`);
    const [pos] = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM crawl.pages WHERE raw_status = ANY ($1::public.application_status[])`, [POSITIVE_STATUSES]);
    // Movement into / out of the positive set during the latest run (page_checks rows exist for changed pages only).
    const since = runs[0]?.started_at ?? new Date(0);
    const [mv] = await db.query<{ gained: number; lost: number }>(
      `SELECT count(*) FILTER (WHERE new_status = ANY ($2::public.application_status[]) AND NOT (prev_status = ANY ($2::public.application_status[])))::int AS gained,
              count(*) FILTER (WHERE prev_status = ANY ($2::public.application_status[]) AND NOT (new_status = ANY ($2::public.application_status[])))::int AS lost
         FROM crawl.page_checks WHERE error IS NULL AND new_status IS NOT NULL AND prev_status IS NOT NULL AND checked_at >= $1`, [since, POSITIVE_STATUSES]);
    const [meta] = await db.query<{ refreshed_at: Date | null }>(`SELECT refreshed_at FROM directory.meta WHERE id = 1`);
    // cron_health() needs migration 20261220000400; until it is applied, say so instead of failing the whole check.
    let cronJobs: CronJob[] | undefined;
    let cronNote: string | null = null;
    try { cronJobs = await db.query<CronJob>(`SELECT jobname, active, last_status, failed_24h FROM public.cron_health()`); }
    catch (e) { cronNote = `cron job check skipped: ${String((e as Error)?.message ?? e).slice(0, 120)}`; }
    const v = evaluateHeartbeat({ now: new Date(), runs: runs.slice(0, 2), dueNow: due?.n ?? 0, positiveNow: pos?.n ?? 0, gained: mv?.gained ?? 0, lost: mv?.lost ?? 0,
      directoryRefreshedAt: meta?.refreshed_at ?? null, cronJobs });
    if (cronNote) v.notes.push(cronNote);
    else if (cronJobs && !cronJobs.length) v.notes.push("cron_health() returned no jobs");
    const lines = [
      `## Crawl heartbeat: ${v.ok ? "healthy" : "PROBLEM"}`,
      ...v.problems.map((p) => `- PROBLEM: ${p}`),
      ...v.notes.map((n) => `- ${n}`),
      `- pages due now: ${due?.n ?? 0}`,
    ];
    const out = lines.join("\n");
    console.log(out);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${out}\n`);
    if (!v.ok) process.exitCode = 1;
  } finally {
    await db.end();
  }
}

main().catch((e) => { console.error(`error: ${String((e as Error)?.message ?? e)}`); process.exit(1); });
