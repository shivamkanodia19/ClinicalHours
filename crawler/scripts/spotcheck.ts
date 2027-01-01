/**
 * Accuracy spot-check (reads the database, fetches a few public pages, writes nothing):
 *   npx tsx crawler/scripts/spotcheck.ts [--sample 25]
 * Takes a random sample of pages that currently back a positive status for at least one listing, re-fetches each one politely
 * (robots.txt, one request in flight per host, same bot User-Agent), re-runs the classifier and the coverage check, and reports
 *   - status flips (stored vs fresh)
 *   - "source page no longer about this facility" (stored covered, fresh unverified)
 * Fails (exit 1) above the limits in crawler/src/health.ts. No LLM. Facility names are public data; no user data is read.
 */
import "../src/env.ts";
import { appendFileSync } from "node:fs";
import { classify } from "../src/classify/index.ts";
import { computeCoverage, type Member } from "../src/coverage.ts";
import { PgStore, pgDb, waitForDb } from "../src/db.ts";
import { extract } from "../src/extract.ts";
import { Fetcher } from "../src/fetch.ts";
import { POSITIVE_STATUSES, summarizeSpotcheck, type SpotResult } from "../src/health.ts";
import { parseRobots } from "../src/robots.ts";
import { CONTACT, type AppStatus } from "../src/types.ts";

interface Sample { page_id: number; url: string; host: string; system_key: string | null; raw_status: AppStatus; opportunity_id: string; coverage: SpotResult["storedCoverage"]; name: string }

async function main(): Promise<void> {
  const i = process.argv.indexOf("--sample");
  const n = Math.min(60, Math.max(1, i > 0 ? Number(process.argv[i + 1]) || 25 : 25));
  const url = process.env.CRAWLER_DATABASE_URL;
  if (!url) { console.error("error: CRAWLER_DATABASE_URL is empty"); process.exit(1); }
  if (!CONTACT) { console.error("error: CRAWLER_CONTACT is not set: the bot User-Agent must carry a contact address"); process.exit(1); }
  const db = pgDb(url);
  const store = new PgStore(db);
  try {
    await waitForDb(db);
    const sample = await db.query<Sample>(
      `SELECT * FROM (
         SELECT DISTINCT ON (po.page_id) po.page_id, p.url, p.host, p.system_key, p.raw_status::text AS raw_status,
                po.opportunity_id::text AS opportunity_id, po.coverage, s.name
           FROM crawl.page_opportunities po
           JOIN crawl.pages p ON p.id = po.page_id
           JOIN crawl.opportunity_sites s ON s.id = po.opportunity_id
          WHERE p.raw_status = ANY ($2::public.application_status[]) AND p.checked_at IS NOT NULL AND po.coverage <> 'unverified'
          ORDER BY po.page_id, random()) t
       ORDER BY random() LIMIT $1`, [n, POSITIVE_STATUSES]);
    const fetcher = new Fetcher();
    const today = new Date().toISOString().slice(0, 10);
    const results: SpotResult[] = [];
    for (const s of sample) {
      const base: SpotResult = { label: s.name, url: s.url, fetched: false, storedStatus: s.raw_status, storedCoverage: s.coverage };
      try {
        const h = await store.loadHost(s.host);
        if (h) fetcher.seedHost(h, h.robotsTxt !== null && h.robotsFetchedAt !== null ? parseRobots(`https://${s.host}/robots.txt`, h.robotsTxt) : null);
        const r = await fetcher.get(s.url);
        if (r.outcome !== "ok" && r.outcome !== "not_modified") { results.push({ ...base, error: r.error ?? r.outcome }); continue; }
        const ex = extract(r.body ?? "", r.finalUrl);
        const res = classify(ex.text, r.finalUrl, ex.mainLinks, today, ex.title, ex.mailtos);
        const members = (await store.membersOfPage(s.page_id)) as Member[];
        const cov = computeCoverage(members, ex.text, ex.title, s.system_key, s.host).get(s.opportunity_id);
        results.push({ ...base, fetched: true, freshStatus: res.status, freshCoverage: cov });
      } catch (e) { results.push({ ...base, error: (e as Error).message.slice(0, 120) }); }
    }
    const sum = summarizeSpotcheck(results);
    const md = [
      `## Accuracy spot-check: ${sum.ok ? "ok" : "PROBLEM"}`,
      `- sampled ${results.length} pages that back a positive status; fetched ${sum.checked}, not fetched ${sum.fetchErrors}`,
      `- status flips: ${sum.flips.length}; sources no longer about the facility: ${sum.lostCoverage.length}`,
      ...sum.problems.map((p) => `- PROBLEM: ${p}`),
      "",
      "| facility | stored | now | source coverage | page |", "|---|---|---|---|---|",
      ...results.map((r) => `| ${r.label.replace(/\|/g, " ")} | ${r.storedStatus} | ${r.fetched ? r.freshStatus : `not fetched (${r.error})`} | ${r.storedCoverage} -> ${r.fetched ? r.freshCoverage : "?"} | ${r.url.replace(/\|/g, "%7C")} |`),
    ].join("\n");
    console.log(md);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`);
    if (!sum.ok) process.exitCode = 1;
  } finally {
    await db.end();
  }
}

main().catch((e) => { console.error(`error: ${String((e as Error)?.message ?? e)}`); process.exit(1); });
