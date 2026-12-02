import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { adminClient, json } from "../_shared/email/server.ts";
import { getCorsHeaders, validateOrigin } from "../_shared/auth.ts";
import { isUuid } from "../_shared/email/links.ts";
import { Fetcher } from "../_shared/crawler/fetch.ts";
import { parseRobots } from "../_shared/crawler/robots.ts";
import { extract } from "../_shared/crawler/extract.ts";
import { classify } from "../_shared/crawler/classify/index.ts";
import { computeCoverage } from "../_shared/crawler/coverage.ts";
import { BOT_NAME } from "../_shared/crawler/types.ts";
import {
  FETCH_TIMEOUT_MS, MAX_BODY_BYTES, MAX_REDIRECTS, TOTAL_TIMEOUT_MS,
  denialFor, fetchablePages, planHostWrite, planSuccess, requesterKey, resultChanged, storedRulesAreNewer,
  type CoverageRow, type LiveResult, type StoredPage,
} from "./logic.ts";

/**
 * "Ask us to check", live. No AI tokens. Requires a signed-in student (the JWT is verified here); signed-out visitors are told to
 * use the queue ("request_status_check"), which the page does without calling this function.
 *
 *   POST { opportunity_id: <uuid> }  ->  { ok, outcome, result?, changed?, queue?, message?, duration_ms }
 *
 * The client sends a listing id and nothing else. Everything that can be fetched comes from the database
 * (claim_listing_check returns the listing's stored https pages), runs through the crawler's own Fetcher (robots.txt, ClinicalHoursBot
 * user agent, https and port 443 only on every hop, SSRF guard incl. IPv6-embedded IPv4, no compressed bodies, 2 MB cap), the crawler's
 * own extract / classify / computeCoverage (copied by scripts/sync-check-listing.mjs), and is written by check_listing_save() in one
 * small transaction. Limits, the kill switch and per-host spacing are enforced by claim_listing_check() in the database; any error
 * there is a deny. This function never writes failure counters or blocked_until to crawl.hosts. Nothing refreshes directory.entries_mv.
 *
 * Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (platform), CRAWLER_CONTACT (same value the crawler uses; goes in the user agent).
 */

const cors = (req: Request) => getCorsHeaders(req.headers.get("origin"));
const reply = (req: Request, body: unknown, status = 200) => json(body, status, { ...cors(req), "Cache-Control": "no-store" });

function userAgent(): string {
  const contact = (Deno.env.get("CRAWLER_CONTACT") ?? "").trim();
  return `${BOT_NAME}/1.0 (+https://www.clinicalhours.org/bot${contact ? `; ${contact}` : ""})`;
}

/** The verified signed-in user id, from the JWT only. The anon key, an expired token and anonymous sessions are not users. */
async function verifiedUserId(req: Request, admin: ReturnType<typeof adminClient>): Promise<string | null> {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  try {
    const { data, error } = await admin.auth.getUser(auth.slice(7));
    if (error || !data?.user || (data.user as { is_anonymous?: boolean }).is_anonymous === true) return null;
    return data.user.id;
  } catch {
    return null;
  }
}

type Outcome = "ok" | "unchanged" | "unreachable" | "robots" | "error" | "timeout" | "queued";

interface Claim {
  allow: boolean;
  reason: string;
  retry_after?: number;
  result?: LiveResult;
  log_id?: number;
  before?: LiveResult;
  pages?: StoredPage[];
}

async function runCheck(
  admin: ReturnType<typeof adminClient>,
  opportunityId: string,
  userId: string,
  pages: StoredPage[],
  signal: AbortSignal,
  deadlineAt: number,
): Promise<Outcome | "busy"> {
  const fetcher = new Fetcher({
    userAgent: userAgent(), timeoutMs: FETCH_TIMEOUT_MS, maxBytes: MAX_BODY_BYTES, maxRedirects: MAX_REDIRECTS,
    httpsOnly: true, allowedPorts: [443], signal, rebindCheck: true,
    // Never sleep past what is left of the budget (minus a second to save): a longer gap or Crawl-delay is a "busy" refusal.
    maxWaitMs: () => Math.max(0, deadlineAt - Date.now() - 1000),
  });
  let saved = 0, reclassified = 0, robots = 0, failed = 0, busy = 0, newer = 0;
  for (const page of fetchablePages(pages)) {
    if (signal.aborted) return "timeout";
    if (storedRulesAreNewer(page)) { newer++; continue; }   // never re-judge a page with older rules than the crawler used
    const hs = page.host_state;
    if (hs) {
      const fresh = hs.robots_txt !== null && hs.robots_fetched_at !== null;
      fetcher.seedHost(
        {
          host: page.host, robotsTxt: hs.robots_txt, robotsFetchedAt: hs.robots_fetched_at ? new Date(hs.robots_fetched_at) : null,
          crawlDelayS: hs.crawl_delay_s, disallowAll: hs.disallow_all, failures: hs.failures,
          blockedUntil: hs.blocked_until ? new Date(hs.blocked_until) : null, blockReason: hs.block_reason,
        },
        fresh ? parseRobots(`https://${page.host}/robots.txt`, hs.robots_txt!) : null,
      );
    }
    const r = await fetcher.get(page.url, page.classifier_version !== null ? { etag: page.etag, lastModified: page.last_modified } : {});
    if (signal.aborted) return "timeout";   // the deadline passed while fetching: write nothing

    const pageOk = r.outcome === "ok" || r.outcome === "not_modified";
    const hostWrite = planHostWrite(hs, fetcher.snapshot(page.host), pageOk);
    if (hostWrite) {
      await admin.rpc("check_listing_save_host", {
        p_host: page.host,
        p_robots_txt: hostWrite.robots?.txt ?? null,
        p_robots_fetched_at: hostWrite.robots?.fetchedAt ?? null,
        p_crawl_delay_s: hostWrite.robots?.crawlDelayS ?? null,
        p_disallow_all: hostWrite.robots?.disallowAll ?? false,
        p_reset_failures: hostWrite.resetFailures,
      });
    }
    if (r.outcome === "robots") { robots++; continue; }
    if (r.outcome === "blocked") { if (r.error === "host_busy") busy++; else failed++; continue; }
    if (!pageOk) { failed++; continue; }   // error, http_error, not_html: write nothing

    const now = new Date();
    if (r.outcome === "not_modified") {
      const { error } = await admin.rpc("check_listing_save", {
        p_page_id: page.id, p_patch: { last_fetched_at: now.toISOString(), checked_at: now.toISOString(), http_status: 304 },
        p_check: null, p_coverage: null, p_review: null,
      });
      if (error) failed++; else saved++;
      continue;
    }
    const ex = extract(r.body ?? "", r.finalUrl);
    const plan = planSuccess(
      page,
      { finalUrl: r.finalUrl, status: r.status, etag: r.etag, lastModified: r.lastModified, durationMs: r.durationMs },
      ex, now,
      () => classify(ex.text, r.finalUrl, ex.mainLinks, now.toISOString().slice(0, 10), ex.title),
    );
    const members = page.members ?? [];
    const coverage: CoverageRow[] = members.length
      ? [...computeCoverage(members, ex.text, ex.title, page.system_key, page.host)].map(([opportunity_id, coverage]) => ({ opportunity_id, coverage }))
      : [];
    if (signal.aborted) return "timeout";
    const { error } = await admin.rpc("check_listing_save", {
      p_page_id: page.id, p_patch: plan.patch, p_check: plan.check, p_coverage: coverage.length ? coverage : null, p_review: plan.review,
    });
    if (error) { failed++; console.error("[check-listing] save failed", error.message); continue; }
    saved++;
    if (plan.classified) reclassified++;
  }
  if (saved > 0) return reclassified > 0 ? "ok" : "unchanged";
  if (newer > 0 && failed + robots === 0) {
    // The stored rules are newer than this deployed code: leave the result alone and hand it to the scheduled crawl.
    await admin.rpc("check_listing_queue", { p_opportunity_id: opportunityId, p_user_id: userId });
    return "queued";
  }
  if (busy > 0 && failed + robots === 0) return "busy";
  if (robots > 0 && failed === 0) return "robots";
  return failed > 0 ? "unreachable" : "error";
}

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(req) });
  if (req.method !== "POST") return reply(req, { ok: false, error: "POST only" }, 405);
  if (!validateOrigin(req).valid) return reply(req, { ok: false, error: "Invalid origin" }, 403);

  let id = "";
  try {
    const body = await req.json();
    id = typeof body?.opportunity_id === "string" ? body.opportunity_id : "";
  } catch { /* falls through */ }
  if (!isUuid(id)) return reply(req, { ok: false, error: "opportunity_id must be a listing id" }, 400);

  const started = Date.now();
  const admin = adminClient();
  const userId = await verifiedUserId(req, admin);
  const requester = requesterKey(userId);
  if (!userId || !requester) {
    const d = denialFor("signin_required");
    return reply(req, { ok: true, outcome: "denied", reason: "signin_required", message: d.message, queue: d.queue, duration_ms: Date.now() - started });
  }

  // One database call decides everything. An error is a deny (fail closed): nothing is fetched.
  const { data: claim, error: claimErr } = await admin.rpc("claim_listing_check", { p_opportunity_id: id, p_requester: requester });
  if (claimErr || !claim || typeof claim !== "object") {
    console.error("[check-listing] claim failed", claimErr?.message);
    const d = denialFor("error");
    return reply(req, { ok: true, outcome: "denied", reason: "error", message: d.message, queue: d.queue, duration_ms: Date.now() - started });
  }
  const c = claim as Claim;
  if (!c.allow) {
    const d = denialFor(c.reason, c.retry_after);
    return reply(req, {
      ok: true, outcome: "denied", reason: c.reason, message: d.message, queue: d.queue, checked_today: d.checkedToday,
      result: c.result ?? null, duration_ms: Date.now() - started,
    });
  }

  // The deadline stops work, not just the wait: aborting cancels the fetch and the body read, and nothing is saved after it.
  const controller = new AbortController();
  const deadlineAt = started + TOTAL_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), TOTAL_TIMEOUT_MS);
  let outcome: Outcome | "busy" = "error";
  try {
    const safety = new Promise<"timeout">((resolve) => controller.signal.addEventListener("abort", () => setTimeout(() => resolve("timeout"), 500), { once: true }));
    outcome = await Promise.race([runCheck(admin, id, userId, c.pages ?? [], controller.signal, deadlineAt), safety]);
  } catch (e) {
    console.error("[check-listing] failed", e instanceof Error ? e.message : e);
    outcome = controller.signal.aborted ? "timeout" : "error";
  } finally {
    clearTimeout(timer);
    controller.abort();   // anything still running past this point is cancelled
  }
  const ms = Date.now() - started;
  await admin.rpc("finish_listing_check", { p_log_id: c.log_id, p_outcome: outcome === "busy" ? "timeout" : outcome, p_ms: ms });

  if (outcome === "ok" || outcome === "unchanged") {
    const { data: after } = await admin.rpc("check_listing_result", { p_opportunity_id: id });
    return reply(req, { ok: true, outcome, result: after ?? null, changed: resultChanged(c.before, after as LiveResult), duration_ms: ms });
  }
  if (outcome === "busy") {
    const d = denialFor("host_busy", 10);
    return reply(req, { ok: true, outcome: "denied", reason: "host_busy", message: d.message, queue: false, result: c.before ?? null, duration_ms: ms });
  }
  return reply(req, { ok: true, outcome, result: c.before ?? null, changed: false, duration_ms: ms });
});
