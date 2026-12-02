// Pure helpers for the check-listing function (no Deno globals, so vitest imports this file too).
import { isNonPublicHostname } from "../_shared/crawler/fetch.ts";
import { registrableDomain } from "../_shared/crawler/fanout.ts";
import { platformOfUrl } from "../_shared/crawler/classify/platforms.ts";
import { CLASSIFIER_VERSION, type AppStatus, type ClassifyResult } from "../_shared/crawler/types.ts";
import type { Coverage } from "../_shared/crawler/coverage.ts";

export const MAX_PAGES = 2; // page fetches per check
export const TOTAL_TIMEOUT_MS = 10_000; // the whole check
export const FETCH_TIMEOUT_MS = 5_000; // one request
export const MAX_BODY_BYTES = 2 * 1024 * 1024;
export const MAX_REDIRECTS = 3;

export interface StoredPage {
  id: number;
  url: string;
  host: string;
  system_key: string | null;
  page_kind: string | null;
  etag: string | null;
  last_modified: string | null;
  content_hash: string | null;
  raw_status: AppStatus;
  classifier_version: string | null;
  manual_lock: boolean;
  tier: number | null;
  last_changed_at: string | null;
  members: Array<{
    id: string;
    scope: "facility" | "system";
    name: string;
    city: string | null;
    state_code: string | null;
    website_host: string | null;
    system_key: string | null;
  }>;
  host_state: {
    robots_txt: string | null;
    robots_fetched_at: string | null;
    crawl_delay_s: number | null;
    disallow_all: boolean;
    failures: number;
    blocked_until: string | null;
    block_reason: string | null;
  } | null;
}

/**
 * The only URLs this function will ever fetch: pages the database already stores for this listing (the client sends an id,
 * never a URL), https only, on exactly the host stored with the page, never a non-public host (the Fetcher re-checks DNS and
 * every redirect hop), at most MAX_PAGES, no duplicates.
 */
export function fetchablePages(pages: StoredPage[], max = MAX_PAGES): StoredPage[] {
  const seen = new Set<string>();
  const out: StoredPage[] = [];
  for (const p of pages) {
    let u: URL;
    try {
      u = new URL(p.url);
    } catch {
      continue;
    }
    // https only, default port only (the stored URLs are https; the Fetcher enforces the same on every redirect hop).
    if (u.protocol !== "https:" || u.username || u.password || (u.port !== "" && u.port !== "443")) continue;
    const host = u.hostname.toLowerCase();
    if (host !== (p.host ?? "").toLowerCase() || isNonPublicHostname(host)) continue;
    if (seen.has(u.href)) continue;
    seen.add(u.href);
    out.push(p);
    if (out.length >= max) break;
  }
  return out;
}

export interface Denial {
  message: string;
  /** the page should also file the "ask us to check" request */
  queue: boolean;
  checkedToday: boolean;
}

/** What a refused claim means to the student. Reasons come from claim_listing_check(). */
export function denialFor(reason: string, retryAfter?: number): Denial {
  switch (reason) {
    case "cached":
      return { message: "Checked today.", queue: false, checkedToday: true };
    case "signin_required":
      return {
        message: "We'll check this in the next day or so. Create a free account to check instantly and get told when it changes.",
        queue: true,
        checkedToday: false,
      };
    case "recent_attempt":
      return { message: "We couldn't read their site a little while ago. We've queued this one.", queue: true, checkedToday: false };
    case "claim_busy":
      return { message: "A lot of checks are starting at once. Try again in a few seconds.", queue: false, checkedToday: false };
    case "listing_busy":
      return { message: "Someone just asked us to check this place. Give it a few seconds.", queue: false, checkedToday: false };
    case "host_busy":
      return {
        message: `Their site was just checked. Try again in ${Math.max(1, Math.min(60, Math.round(retryAfter ?? 10)))} seconds.`,
        queue: false,
        checkedToday: false,
      };
    case "paused":
      return { message: "Live checks are paused right now. We've queued this one.", queue: true, checkedToday: false };
    case "no_page":
      return { message: "We don't have their volunteer page yet. We've queued a search for it.", queue: true, checkedToday: false };
    case "requester_hour":
    case "requester_day":
      return { message: "You've used your live checks for now. We've queued this one.", queue: true, checkedToday: false };
    case "global_hour":
    case "global_day":
      return { message: "A lot of checks are running right now. We've queued this one.", queue: true, checkedToday: false };
    default:
      return { message: "We couldn't run a live check just now. We've queued this one.", queue: true, checkedToday: false };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Live checks require a signed-in student, so the requester is the verified auth user id and nothing else. No header (forwarded
 * address, user agent, ...) ever identifies a requester: those are client-controlled. Null means "not a verified user".
 */
export function requesterKey(userId: string | null | undefined): string | null {
  return userId && UUID.test(userId) ? `u:${userId.toLowerCase()}` : null;
}

/** A page whose stored rules are newer than this deployed code must not be re-judged by it (it could flip good results). */
export function storedRulesAreNewer(page: Pick<StoredPage, "classifier_version">): boolean {
  return page.classifier_version !== null && page.classifier_version > CLASSIFIER_VERSION;
}

/**
 * An apply link is only kept when it is on the page's own registrable domain or on an application platform the crawler already
 * knows (platforms.ts). Anything else is dropped (the status is still saved, without a link).
 */
export function applyUrlAllowed(applyUrl: string | null, pageHost: string, finalUrl: string): boolean {
  if (!applyUrl) return false;
  let u: URL;
  try {
    u = new URL(applyUrl);
  } catch {
    return false;
  }
  if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  const own = new Set<string>([registrableDomain(pageHost)]);
  try {
    own.add(registrableDomain(new URL(finalUrl).hostname));
  } catch { /* keep the stored host only */ }
  // The platform check looks at the registrable domain only: platformOfUrl() matches anywhere in a URL, so a query string or a
  // look-alike subdomain ("volgistics.com.evil.example") must not pass.
  const reg = registrableDomain(host);
  return own.has(reg) || platformOfUrl(`https://${reg}/`) !== null;
}

export interface HostSnap {
  robotsTxt: string | null;
  robotsFetchedAt: Date | null;
  crawlDelayS: number | null;
  disallowAll: boolean;
}

export interface HostWrite {
  robots: { txt: string; fetchedAt: string; crawlDelayS: number | null; disallowAll: boolean } | null;
  resetFailures: boolean;
}

/**
 * What this function may write to crawl.hosts. NEVER a failure count or blocked_until (an on-demand miss must not be able to
 * pause the scheduled crawler for 30 days). Only: a robots.txt snapshot that was read successfully and is newer than the stored
 * one, and a reset of the failure counter to 0 after a page was read successfully.
 */
export function planHostWrite(before: StoredPage["host_state"], snap: HostSnap, pageOk: boolean): HostWrite | null {
  const newer =
    snap.robotsTxt !== null &&
    snap.robotsFetchedAt !== null &&
    snap.robotsFetchedAt.getTime() !== (before?.robots_fetched_at ? new Date(before.robots_fetched_at).getTime() : NaN);
  const robots = newer
    ? { txt: snap.robotsTxt as string, fetchedAt: (snap.robotsFetchedAt as Date).toISOString(), crawlDelayS: snap.crawlDelayS, disallowAll: snap.disallowAll }
    : null;
  const resetFailures = pageOk && (before?.failures ?? 0) > 0;
  return robots || resetFailures ? { robots, resetFailures } : null;
}

export interface Plan {
  patch: Record<string, unknown>;
  check: Record<string, unknown> | null;
  review: string | null;
  classified: boolean;
  statusChanged: boolean;
}

export interface FetchedPage {
  finalUrl: string;
  status: number | null;
  etag: string | null;
  lastModified: string | null;
  durationMs: number;
}

const INTO_OR_OUT_OF: AppStatus[] = ["accepting", "closed"]; // same list as crawler/src/run.ts

/**
 * What to write after a successful (200) read. Mirrors the 200 branch of processPage() in crawler/src/run.ts: same columns,
 * same manual_lock rule, same page_checks row, same review rules. Deliberately NOT written: tier and next_check_at
 * (a student's tap must never move a page's crawl schedule). `classifyFn` runs only when the text or the rules changed.
 */
export function planSuccess(page: StoredPage, r: FetchedPage, ex: { hash: string }, now: Date, classifyFn: () => ClassifyResult): Plan {
  const hashChanged = ex.hash !== page.content_hash;
  const sameVersion = page.classifier_version === CLASSIFIER_VERSION;
  const base: Record<string, unknown> = {
    etag: r.etag,
    last_modified: r.lastModified,
    final_url: r.finalUrl,
    http_status: r.status,
    last_fetched_at: now.toISOString(),
    content_hash: ex.hash,
  };
  if (!hashChanged && sameVersion) {
    return { patch: { ...base, checked_at: now.toISOString() }, check: null, review: null, classified: false, statusChanged: false };
  }
  const classified = classifyFn();
  // A link that is not on the page's own domain or a known application platform is dropped; the status itself is kept.
  const res: ClassifyResult = applyUrlAllowed(classified.apply_url, page.host, r.finalUrl) ? classified : { ...classified, apply_url: null };
  const statusChanged = res.status !== page.raw_status;
  const patch: Record<string, unknown> = {
    ...base,
    checked_at: now.toISOString(),
    classifier_version: CLASSIFIER_VERSION,
    requirements: res.requirements ?? null,
  };
  if (hashChanged) patch.last_changed_at = now.toISOString();
  if (res.program !== "general_volunteer") patch.page_kind = res.program;
  if (!page.manual_lock) {
    Object.assign(patch, {
      raw_status: res.status,
      closed_reason: res.closed_reason,
      opens_on: res.opens_on,
      closes_on: res.closes_on,
      apply_url: res.apply_url,
      platform: res.platform,
      min_age: res.min_age,
      evidence: res.evidence,
      confidence: res.confidence,
    });
  }
  const applied = page.manual_lock ? null : res;
  const check =
    hashChanged || (statusChanged && !page.manual_lock)
      ? {
          http_status: r.status,
          content_hash: ex.hash,
          prev_status: page.raw_status,
          new_status: applied ? res.status : page.raw_status,
          opens_on: applied ? res.opens_on : null,
          closes_on: applied ? res.closes_on : null,
          evidence: applied ? res.evidence : null,
          confidence: applied ? res.confidence : null,
          error: page.manual_lock ? "manual_lock" : null,
          duration_ms: r.durationMs,
        }
      : null;
  let review: string | null = null;
  if (!page.manual_lock) {
    if (res.conflict) review = "conflict";
    else if (
      page.tier === 1 &&
      statusChanged &&
      page.raw_status !== "unknown" &&
      (INTO_OR_OUT_OF.includes(page.raw_status) || INTO_OR_OUT_OF.includes(res.status))
    )
      review = "tier1_status_change";
  }
  return { patch, check, review, classified: true, statusChanged };
}

export interface LiveResult {
  status: string;
  checked_on: string | null;
  scope: string | null;
  evidence: string | null;
  apply_url: string | null;
  stale?: boolean;
}

/** True when a student would see something different (status or apply link). */
export function resultChanged(before: LiveResult | null | undefined, after: LiveResult | null | undefined): boolean {
  if (!before || !after) return false;
  return before.status !== after.status || (before.apply_url ?? null) !== (after.apply_url ?? null);
}

export type CoverageRow = { opportunity_id: string; coverage: Coverage };
