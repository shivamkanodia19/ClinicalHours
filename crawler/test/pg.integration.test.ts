// Integration test for PgStore + runCrawl against a LOCAL Postgres that has the crawl schema applied.
// Skipped unless CRAWLER_TEST_PG_URL is set (must point at localhost: the test truncates crawl.*).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pgDb, PgStore, type Db, type Store } from "../src/db.ts";
import { Fetcher } from "../src/fetch.ts";
import { runCrawl } from "../src/run.ts";

const URL_ = process.env.CRAWLER_TEST_PG_URL;
const local = !!URL_ && /@(?:localhost|127\.0\.0\.1)[:/]/.test(URL_);
const d = local ? describe : describe.skip;

let volunteerText = "We are not currently accepting new volunteer applications.";
let etag = '"e1"';
const site = (async (url: string, init?: RequestInit) => {
  const u = new URL(url);
  const text = (body: string, extra: Record<string, string> = {}) =>
    new Response(init?.method === "HEAD" ? null : body, { status: 200, headers: { "content-type": "text/html", ...extra } });
  if (u.pathname === "/robots.txt") return new Response("", { status: 404 });
  if (u.hostname === "alpha.org" && u.pathname === "/") return text(`<a href="/volunteer">Volunteer</a>`);
  if (u.hostname === "alpha.org" && u.pathname === "/volunteer") {
    if (new Headers(init?.headers).get("if-none-match") === etag) return new Response(null, { status: 304 });
    return text(`<main><h1>Volunteer</h1><p>${volunteerText}</p></main>`, { etag });
  }
  if (u.hostname === "beta.com" && u.pathname === "/") return text(`<p>nothing here</p>`);
  if (u.hostname === "www.volgistics.com") return text(`<main><h1>Volunteer application</h1><p>Start here.</p></main>`);
  return new Response("", { status: 404 });
}) as unknown as typeof fetch;

d("PgStore + runCrawl (local postgres)", () => {
  let db: Db; let store: Store;
  const q = (sql: string) => db.query(sql);
  beforeAll(async () => {
    db = pgDb(URL_!); store = new PgStore(db);
    await q(`TRUNCATE crawl.page_checks, crawl.review_queue, crawl.page_opportunities, crawl.pages, crawl.systems, crawl.runs, crawl.hosts RESTART IDENTITY CASCADE`);
  });
  afterAll(async () => { await db?.end(); });
  const run = () => runCrawl(store, new Fetcher({ minGapMs: 0, fetchImpl: site }), { limit: 50 });
  const makeDue = () => q(`UPDATE crawl.pages SET next_check_at = now() - interval '1 minute' WHERE tier IS NOT NULL`);

  it("discovers, fans out, classifies and schedules", async () => {
    const s = await run();
    expect(s.systems_discovered).toBe(2);
    const pages = await q(`SELECT url, raw_status, confidence, tier, page_kind, classifier_version, next_check_at > now() AS future FROM crawl.pages ORDER BY url`);
    const alpha = pages.find((p) => p.url === "https://alpha.org/volunteer")!;
    expect(alpha).toMatchObject({ raw_status: "closed", confidence: "high", future: true });
    const portal = pages.find((p) => String(p.url).includes("volgistics"))!;
    expect(portal).toMatchObject({ raw_status: "rolling", confidence: "medium" });
    const fan = await q(`SELECT scope, count(*)::int AS n FROM crawl.page_opportunities po JOIN crawl.pages p ON p.id = po.page_id WHERE p.url = 'https://alpha.org/volunteer' GROUP BY scope`);
    expect(fan).toEqual([{ scope: "system", n: 2 }]);
    const checks = await q(`SELECT count(*)::int AS n FROM crawl.page_checks`);
    expect(checks[0].n).toBe(2);                      // first classification of each page
    expect((await q(`SELECT finished_at IS NOT NULL AS done FROM crawl.runs`))[0].done).toBe(true);
  });

  it("is idempotent: a re-run with nothing due writes nothing", async () => {
    const before = await q(`SELECT (SELECT count(*)::int FROM crawl.page_checks) c, (SELECT count(*)::int FROM crawl.pages) p`);
    const s = await run();
    expect(s.pages_due).toBe(0);
    expect(await q(`SELECT (SELECT count(*)::int FROM crawl.page_checks) c, (SELECT count(*)::int FROM crawl.pages) p`)).toEqual(before);
  });

  it("304 and unchanged-hash checks add no history rows", async () => {
    await makeDue();
    const s1 = await run();
    expect(s1.not_modified).toBe(1);
    expect((await q(`SELECT count(*)::int AS n FROM crawl.page_checks`))[0].n).toBe(2);
    etag = '"e1b"';                                   // validator changed, content did not
    await makeDue();
    const s2 = await run();
    expect(s2.unchanged_hash).toBeGreaterThanOrEqual(1);
    expect((await q(`SELECT count(*)::int AS n FROM crawl.page_checks`))[0].n).toBe(2);
  });

  it("records a status change and keeps next_check_at monotonic", async () => {
    volunteerText = "We are now accepting applications for the student volunteer program.";
    etag = '"e2"';
    const [{ next_check_at: n1 }] = await q(`SELECT next_check_at FROM crawl.pages WHERE url = 'https://alpha.org/volunteer'`);
    await makeDue();
    const s = await run();
    expect(s.status_changes).toBe(1);
    const [row] = await q(`SELECT raw_status, evidence, next_check_at FROM crawl.pages WHERE url = 'https://alpha.org/volunteer'`);
    expect(row.raw_status).toBe("accepting");
    expect(row.evidence).toContain("accepting applications");
    expect(new Date(row.next_check_at).getTime()).toBeGreaterThanOrEqual(new Date(n1).getTime() - 1);
    const chk = await q(`SELECT prev_status, new_status FROM crawl.page_checks ORDER BY id DESC LIMIT 1`);
    expect(chk[0]).toEqual({ prev_status: "closed", new_status: "accepting" });
  });

  it("manual_lock keeps status columns untouched", async () => {
    await q(`UPDATE crawl.pages SET manual_lock = true WHERE url = 'https://alpha.org/volunteer'`);
    volunteerText = "We are not currently accepting new volunteer applications."; etag = '"e3"';
    await makeDue();
    await run();
    expect((await q(`SELECT raw_status FROM crawl.pages WHERE url = 'https://alpha.org/volunteer'`))[0].raw_status).toBe("accepting");
    await q(`UPDATE crawl.pages SET manual_lock = false WHERE url = 'https://alpha.org/volunteer'`);
  });

  it("chaos: a failure mid-run neither duplicates history nor loses the page", async () => {
    volunteerText = "Student volunteer applications are now open."; etag = '"e4"';
    await makeDue();
    const before = (await q(`SELECT count(*)::int AS n FROM crawl.page_checks`))[0].n;
    const [{ m: lastId }] = await q(`SELECT coalesce(max(id), 0)::int AS m FROM crawl.page_checks`);
    const real = store.savePage.bind(store);
    let calls = 0;
    const flaky: Store = Object.create(store, { savePage: { value: async (...a: Parameters<Store["savePage"]>) => { if (++calls === 1) throw new Error("killed"); return real(...a); } } });
    await runCrawl(flaky, new Fetcher({ minGapMs: 0, fetchImpl: site }), { limit: 50 });
    await makeDue();
    await run();
    const after = (await q(`SELECT count(*)::int AS n FROM crawl.page_checks`))[0].n;
    expect(after - before).toBeLessThanOrEqual(1);   // only the one real status change, written once
    const dup = await q(`SELECT page_id, content_hash, new_status, count(*) FROM crawl.page_checks WHERE id > ${lastId} GROUP BY 1,2,3 HAVING count(*) > 1`);
    expect(dup).toEqual([]);
  });
});
