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
  clientIp, denialFor, fetchablePages, planSuccess, requesterKey, resultChanged,
  type CoverageRow, type LiveResult, type StoredPage,
} from "./logic.ts";

/**
 * "Ask us to check", live. Public (verify_jwt = false in supabase/config.toml); works signed out. No AI tokens.
 *
 *   POST { opportunity_id: <uuid> }  ->  { ok, outcome, result?, changed?, queue?, message?, duration_ms }
 *
 * The client sends a listing id and nothing else. Everything that can be fetched comes from the database
 * (claim_listing_check returns the listing's stored https pages), runs through the crawler's own Fetcher (robots.txt, ClinicalHoursBot
 * user agent, SSRF guard on every hop, 2 MB cap), the crawler's own extract / classify / computeCoverage (copied by
 * scripts/sync-check-listing.mjs), and is written by check_listing_save() in one small transaction.
 * Limits, the kill switch and per-host spacing are enforced by claim_listing_check() in the database; any error there is a deny.
 * Nothing refreshes directory.entries_mv: the fresh result is returned to the page and the scheduled refresh agrees later.
 *
 * Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (platform), CRAWLER_CONTACT (same value the crawler uses; goes in the user agent),
 * optional CHECK_LISTING_PEPPER (salt for visitor hashes; defaults to a slice of the service key).
 */

const cors = (req: Request) => getCorsHeaders(req.headers.get("origin"));
const reply = (req: Request, body: unknown, status = 200) => json(body, status, { ...cors(req), "Cache-Control": "no-store" });

function userAgent(): string {
  const contact = (Deno.env.get("CRAWLER_CONTACT") ?? "").trim();
  return `${BOT_NAME}/1.0 (+https://www.clinicalhours.org/bot${contact ? `; ${contact}` : ""})`;
}

async function whoIs(req: Request, admin: ReturnType<typeof adminClient>): Promise<string> {
  const auth = req.headers.get("authorization") ?? "";
  let userId: string | null = null;
  if (auth.startsWith("Bearer ")) {
    const { data } = await admin.auth.getUser(auth.slice(7));
    userId = data?.user?.id ?? null;     // the anon key is not a user: falls through to the visitor hash
  }
  const pepper = Deno.env.get("CHECK_LISTING_PEPPER") ?? (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").slice(-24);
  return requesterKey(userId, clientIp(req.headers), pepper);
}

type Outcome = "ok" | "unchanged" | "unreachable" | "robots" | "error" | "timeout";

async function runCheck(admin: ReturnType<typeof adminClient>, pages: StoredPage[], deadline: { expired: boolean }): Promise<Outcome> {
  const fetcher = new Fetcher({ userAgent: userAgent(), timeoutMs: FETCH_TIMEOUT_MS, maxBytes: MAX_BODY_BYTES, maxRedirects: MAX_REDIRECTS });
  let saved = 0, reclassified = 0, robots = 0, failed = 0;
  for (const page of fetchablePages(pages)) {
    if (deadline.expired) return "timeout";
    const hs = page.host_state;
    const seededAt = hs?.robots_fetched_at ?? null;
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
    const sameVersion = page.classifier_version !== null;   // the planner decides; conditional GET only helps when the rules are current
    const r = await fetcher.get(page.url, sameVersion ? { etag: page.etag, lastModified: page.last_modified } : {});
    // Persist the robots snapshot / failure counters the same way a crawl does (only when they changed).
    const snap = fetcher.snapshot(page.host);
    if (!deadline.expired && (snap.robotsFetchedAt?.toISOString() ?? null) !== (seededAt ? new Date(seededAt).toISOString() : null) || snap.failures !== (hs?.failures ?? 0)) {
      await admin.rpc("check_listing_save_host", {
        p_host: page.host, p_robots_txt: snap.robotsTxt, p_robots_fetched_at: snap.robotsFetchedAt?.toISOString() ?? null,
        p_crawl_delay_s: snap.crawlDelayS, p_disallow_all: snap.disallowAll, p_failures: snap.failures,
        p_blocked_until: snap.blockedUntil?.toISOString() ?? null, p_block_reason: snap.blockReason,
      });
    }
    if (r.outcome === "robots" || r.outcome === "blocked") { robots++; continue; }
    if (r.outcome !== "ok" && r.outcome !== "not_modified") { failed++; continue; }   // error, http_error, not_html: write nothing
    if (deadline.expired) return "timeout";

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
    // Which of the facilities this page was fanned out to does it actually speak for? Same rule as a crawl.
    const members = page.members ?? [];
    const coverage: CoverageRow[] = members.length
      ? [...computeCoverage(members, ex.text, ex.title, page.system_key, page.host)].map(([opportunity_id, coverage]) => ({ opportunity_id, coverage }))
      : [];
    const { error } = await admin.rpc("check_listing_save", {
      p_page_id: page.id, p_patch: plan.patch, p_check: plan.check, p_coverage: coverage.length ? coverage : null, p_review: plan.review,
    });
    if (error) { failed++; console.error("[check-listing] save failed", error.message); continue; }
    saved++;
    if (plan.classified) reclassified++;
  }
  if (saved === 0) return robots > 0 && failed === 0 ? "robots" : failed > 0 ? "unreachable" : "error";
  return reclassified > 0 ? "ok" : "unchanged";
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
  const requester = await whoIs(req, admin);

  // One database call decides everything. An error is a deny (fail closed): nothing is fetched.
  const { data: claim, error: claimErr } = await admin.rpc("claim_listing_check", { p_opportunity_id: id, p_requester: requester });
  if (claimErr || !claim || typeof claim !== "object") {
    console.error("[check-listing] claim failed", claimErr?.message);
    const d = denialFor("error");
    return reply(req, { ok: true, outcome: "denied", reason: "error", message: d.message, queue: d.queue, duration_ms: Date.now() - started });
  }
  const c = claim as { allow: boolean; reason: string; retry_after?: number; result?: LiveResult; log_id?: number; before?: LiveResult; pages?: StoredPage[] };
  if (!c.allow) {
    const d = denialFor(c.reason, c.retry_after);
    return reply(req, {
      ok: true, outcome: "denied", reason: c.reason, message: d.message, queue: d.queue, checked_today: d.checkedToday,
      result: c.result ?? null, duration_ms: Date.now() - started,
    });
  }

  const deadline = { expired: false };
  let outcome: Outcome = "error";
  try {
    const timer = new Promise<Outcome>((resolve) => setTimeout(() => { deadline.expired = true; resolve("timeout"); }, TOTAL_TIMEOUT_MS));
    outcome = await Promise.race([runCheck(admin, c.pages ?? [], deadline), timer]);
  } catch (e) {
    console.error("[check-listing] failed", e instanceof Error ? e.message : e);
    outcome = "error";
  }
  const ms = Date.now() - started;
  await admin.rpc("finish_listing_check", { p_log_id: c.log_id, p_outcome: outcome, p_ms: ms });

  if (outcome === "ok" || outcome === "unchanged") {
    const { data: after } = await admin.rpc("check_listing_result", { p_opportunity_id: id });
    return reply(req, { ok: true, outcome, result: after ?? null, changed: resultChanged(c.before, after as LiveResult), duration_ms: ms });
  }
  return reply(req, { ok: true, outcome, result: c.before ?? null, changed: false, duration_ms: ms });
});
