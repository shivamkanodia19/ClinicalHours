// Pure decision logic for the two scheduled checks (crawl-heartbeat.yml, crawl-spotcheck.yml). No I/O: the scripts gather
// numbers from the database / the web and pass them here, so the thresholds are unit-tested.
import type { Coverage } from "./coverage.ts";
import type { AppStatus } from "./types.ts";

export const POSITIVE_STATUSES: AppStatus[] = ["accepting", "opening_soon", "rolling"];
export const isPositive = (s: string | null | undefined): boolean => POSITIVE_STATUSES.includes(s as AppStatus);

// ---------------------------------------------------------------- heartbeat
export interface RunRow {
  id: number; started_at: Date | string; finished_at: Date | string | null;
  pages_due: number; fetched: number; not_modified: number; errors: number; git_sha: string | null;
}
export interface HeartbeatInput {
  now: Date;
  /** Newest finished runs, newest first (at most 2 needed). */
  runs: RunRow[];
  /** Pages whose next_check_at is already in the past. */
  dueNow: number;
  /** Pages with a positive raw status right now, and how many entered / left that set during the latest run. */
  positiveNow: number;
  gained: number;
  lost: number;
  /** directory.meta.refreshed_at: when the 6-hourly directory refresh last succeeded. Undefined = not checked. */
  directoryRefreshedAt?: Date | string | null;
  /** public.cron_health(): latest result of every pg_cron job. Undefined = not checked. */
  cronJobs?: CronJob[];
}
export interface CronJob { jobname: string; active: boolean; last_status: string | null; failed_24h: number }
export interface HeartbeatLimits {
  /** The directory refresh runs every 6 h: older than this means two runs in a row failed, so statuses stop decaying. */
  maxRefreshAgeHours: number;
  /** A daily crawl is expected: older than this means a run was skipped or died. */
  maxAgeHours: number;
  maxErrorRate: number;
  minDueForRate: number;
  maxBacklog: number;
  swingFraction: number;
  swingMinPages: number;
}
export const HEARTBEAT_LIMITS: HeartbeatLimits = {
  maxAgeHours: 36, maxRefreshAgeHours: 13, maxErrorRate: 0.35, minDueForRate: 20, maxBacklog: 2000, swingFraction: 0.15, swingMinPages: 15,
};
export interface Verdict { ok: boolean; problems: string[]; notes: string[] }

const t = (d: Date | string): number => new Date(d).getTime();
const crawled = (r: RunRow): number => r.fetched + r.not_modified;

export function evaluateHeartbeat(i: HeartbeatInput, lim: HeartbeatLimits = HEARTBEAT_LIMITS): Verdict {
  const problems: string[] = [];
  const notes: string[] = [];
  const last = i.runs[0];
  const lastGood = i.runs.find((r) => crawled(r) > 0);
  // 0. the directory refresh (cron directory_refresh_entries) is independent of the crawl, so check it first
  if (i.directoryRefreshedAt !== undefined) {
    if (!i.directoryRefreshedAt) problems.push("directory.meta has no refreshed_at: the directory refresh has never succeeded");
    else {
      const refreshH = (i.now.getTime() - t(i.directoryRefreshedAt)) / 3_600_000;
      if (refreshH > lim.maxRefreshAgeHours) problems.push(`the directory refresh last succeeded ${refreshH.toFixed(0)} h ago, over the ${lim.maxRefreshAgeHours} h limit: listings show stale statuses (see cron.job_run_details for directory_refresh_entries)`);
      else notes.push(`directory refresh: ${refreshH.toFixed(1)} h ago`);
    }
  }
  // 0b. pg_cron jobs (directory refresh, weekly retention, saved-place alert detection): a job whose latest run failed, or that is switched off
  for (const j of i.cronJobs ?? []) {
    if (!j.active) problems.push(`cron job ${j.jobname} is switched off`);
    else if (j.last_status === "failed") problems.push(`cron job ${j.jobname}: the latest run failed (${j.failed_24h} failed in 24 h; see cron.job_run_details)`);
    else if (j.failed_24h > 0) notes.push(`cron job ${j.jobname}: ${j.failed_24h} failed run(s) in 24 h, the latest succeeded`);
  }
  if (!last) {
    problems.push("no finished crawl run is recorded in crawl.runs");
    return { ok: false, problems, notes };
  }
  // 1. freshness: the newest run that actually crawled something
  if (!lastGood) problems.push("none of the recent runs crawled any page");
  else {
    const ageH = (i.now.getTime() - t(lastGood.finished_at ?? lastGood.started_at)) / 3_600_000;
    if (ageH > lim.maxAgeHours) problems.push(`last successful crawl (run ${lastGood.id}) finished ${ageH.toFixed(0)} h ago, over the ${lim.maxAgeHours} h limit: a scheduled run was skipped or died`);
    else notes.push(`last successful crawl: run ${lastGood.id}, ${ageH.toFixed(1)} h ago`);
  }
  // 2. the latest run crawled nothing although pages were waiting
  if (crawled(last) === 0 && (last.pages_due > 0 || i.dueNow >= 50)) {
    problems.push(`latest run ${last.id} crawled 0 pages (${last.pages_due} due, ${last.errors} errors, ${i.dueNow} due now)`);
  }
  // 3. error rate
  if (last.pages_due >= lim.minDueForRate && last.errors / last.pages_due > lim.maxErrorRate) {
    problems.push(`latest run ${last.id}: ${last.errors} errors for ${last.pages_due} due pages (${Math.round((100 * last.errors) / last.pages_due)}%, limit ${Math.round(lim.maxErrorRate * 100)}%)`);
  }
  // 4. backlog: due pages piling up faster than the crawl clears them
  if (i.dueNow > lim.maxBacklog) problems.push(`${i.dueNow} pages are overdue (limit ${lim.maxBacklog}): the crawl is falling behind`);
  // 5. share of positive statuses in one run: a classifier or site-wide change moves many pages at once
  const net = i.gained - i.lost;
  const before = Math.max(1, i.positiveNow - net);
  const swing = Math.abs(net) / before;
  const codeChanged = i.runs.length > 1 && i.runs[0].git_sha !== i.runs[1].git_sha;
  const line = `positive pages ${before} -> ${i.positiveNow} in the latest run (+${i.gained} / -${i.lost}, ${(swing * 100).toFixed(1)}%)`;
  if (swing > lim.swingFraction && Math.abs(net) >= lim.swingMinPages) {
    if (codeChanged) notes.push(`${line}: over the ${Math.round(lim.swingFraction * 100)}% limit, but the code version changed since the previous run, so a reclassification is expected`);
    else problems.push(`${line}: over the ${Math.round(lim.swingFraction * 100)}% limit with the same code version (possible site-wide breakage or classifier fault)`);
  } else notes.push(line);
  return { ok: problems.length === 0, problems, notes };
}

// ---------------------------------------------------------------- accuracy spot-check
export interface SpotResult {
  label: string;                      // facility name (public data)
  url: string;
  fetched: boolean;
  error?: string;
  storedStatus: AppStatus;
  freshStatus?: AppStatus;
  storedCoverage: Coverage;
  freshCoverage?: Coverage;
}
export interface SpotSummary {
  checked: number; fetchErrors: number; flips: SpotResult[]; lostCoverage: SpotResult[]; ok: boolean; problems: string[];
}
export interface SpotLimits { maxFlipRate: number; maxLostCoverage: number; minChecked: number; maxErrorRate: number }
export const SPOT_LIMITS: SpotLimits = { maxFlipRate: 0.3, maxLostCoverage: 3, minChecked: 10, maxErrorRate: 0.6 };

export function summarizeSpotcheck(rs: SpotResult[], lim: SpotLimits = SPOT_LIMITS): SpotSummary {
  const done = rs.filter((r) => r.fetched);
  const flips = done.filter((r) => r.freshStatus !== undefined && r.freshStatus !== r.storedStatus);
  const lostCoverage = done.filter((r) => r.storedCoverage !== "unverified" && r.freshCoverage === "unverified");
  const fetchErrors = rs.length - done.length;
  const problems: string[] = [];
  if (rs.length && fetchErrors / rs.length > lim.maxErrorRate) problems.push(`${fetchErrors} of ${rs.length} pages could not be fetched: the spot-check proves nothing (runner blocked or sites down)`);
  else if (done.length < Math.min(lim.minChecked, rs.length)) problems.push(`only ${done.length} pages could be checked`);
  if (done.length >= lim.minChecked && flips.length / done.length > lim.maxFlipRate) problems.push(`${flips.length} of ${done.length} statuses changed since the last crawl (over ${Math.round(lim.maxFlipRate * 100)}%)`);
  if (lostCoverage.length > lim.maxLostCoverage) problems.push(`${lostCoverage.length} sources are no longer about the facility they are shown for (limit ${lim.maxLostCoverage})`);
  return { checked: done.length, fetchErrors, flips, lostCoverage, ok: problems.length === 0, problems };
}
