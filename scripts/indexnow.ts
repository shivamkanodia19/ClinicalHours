/**
 * Submit URLs to IndexNow (Bing, Copilot/ChatGPT search, Yandex and others) after a deploy.
 *
 *   npm run indexnow                  every <loc> in dist/sitemap*.xml
 *   npm run indexnow -- --changed     only hubs and listings whose status was checked today (dist/seo-data/openings.json)
 *   npm run indexnow -- --dry-run     print counts and a sample, send nothing
 *
 * Run it only after the deploy is live: the engine fetches the key file at keyLocation to verify ownership.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { slugify } from "../src/lib/seo/location";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const HOST = "www.clinicalhours.org";
const SITE = `https://${HOST}`;
const KEY = "6389222ee6be817cf090a092c3030083"; // must match public/<key>.txt
const KEY_LOCATION = `${SITE}/${KEY}.txt`;
const ENDPOINT = "https://api.indexnow.org/indexnow";
const BATCH = 10_000;

const args = new Set(process.argv.slice(2));
const DRY = args.has("--dry-run");
const CHANGED = args.has("--changed");

const log = (...m: unknown[]) => console.log("[indexnow]", ...m);

function sitemapLocs(): string[] {
  if (!existsSync(DIST)) throw new Error("dist/ not found. Run the build first.");
  const files = readdirSync(DIST).filter((f) => /^sitemap.*\.xml$/.test(f));
  if (!files.length) throw new Error("No dist/sitemap*.xml found.");
  const out: string[] = [];
  for (const f of files) {
    const xml = readFileSync(join(DIST, f), "utf8");
    for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
      const u = m[1].replace(/&amp;/g, "&");
      if (u.endsWith(".xml")) continue; // sitemap index entries
      out.push(u);
    }
  }
  return out;
}

interface OpeningRow {
  slug: string;
  place?: string;
  stateSlug?: string | null;
  checked_on?: string;
}

function changedUrls(): string[] {
  const file = join(DIST, "seo-data", "openings.json");
  if (!existsSync(file)) throw new Error("dist/seo-data/openings.json not found. Run the build first.");
  const snap = JSON.parse(readFileSync(file, "utf8")) as { items?: OpeningRow[] };
  const today = new Date().toISOString().slice(0, 10);
  const rows = (snap.items ?? []).filter((i) => i.checked_on?.slice(0, 10) === today);
  const urls = new Set<string>([`${SITE}/`, `${SITE}/volunteer-openings`, `${SITE}/data`]);
  for (const r of rows) {
    urls.add(`${SITE}/opportunities/${r.slug}`);
    if (!r.stateSlug) continue;
    urls.add(`${SITE}/clinical-volunteering/${r.stateSlug}`);
    const city = r.place?.split(",")[0]?.trim();
    const citySlug = city && r.place?.includes(",") ? slugify(city) : null;
    if (citySlug && existsSync(join(DIST, "clinical-volunteering", r.stateSlug, `${citySlug}.html`))) {
      urls.add(`${SITE}/clinical-volunteering/${r.stateSlug}/${citySlug}`);
    }
  }
  log(`${rows.length} listings checked today`);
  return [...urls];
}

async function submit(urlList: string[]): Promise<boolean> {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList }),
  });
  const body = (await res.text()).slice(0, 300);
  if (res.status === 200) log(`200 OK: ${urlList.length} URLs accepted`);
  else if (res.status === 202) log(`202 Accepted: ${urlList.length} URLs received, key validation pending`);
  else if (res.status === 429) log(`429 Too many requests: slow down and retry later. ${body}`);
  else if (res.status === 400) log(`400 Bad request: check the payload. ${body}`);
  else if (res.status === 403) log(`403 Forbidden: the key file at ${KEY_LOCATION} is not live or does not match. ${body}`);
  else if (res.status === 422) log(`422 Unprocessable: a URL does not belong to ${HOST}, or the key is wrong. ${body}`);
  else log(`${res.status} unexpected response. ${body}`);
  return res.status === 200 || res.status === 202;
}

async function main(): Promise<void> {
  const all = CHANGED ? changedUrls() : sitemapLocs();
  const urls = [...new Set(all)].filter((u) => u.startsWith(`${SITE}/`) || u === SITE);
  log(`${urls.length} URLs (${CHANGED ? "changed mode" : "full sitemap"})`);
  const batches = Math.ceil(urls.length / BATCH);
  if (DRY) {
    log(`dry run: ${batches} batch(es) of up to ${BATCH}; nothing sent`);
    for (const u of urls.slice(0, 5)) log("  ", u);
    return;
  }
  let failed = 0;
  for (let i = 0; i < urls.length; i += BATCH) {
    const ok = await submit(urls.slice(i, i + BATCH));
    if (!ok) failed++;
  }
  if (failed) {
    log(`${failed} of ${batches} batch(es) failed`);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error("[indexnow] failed:", (e as Error).message);
  process.exit(1);
});
