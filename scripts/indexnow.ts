/**
 * IndexNow: tell Bing (and Yandex, Seznam, Naver) which URLs exist so they recrawl fast.
 * Bing's index also feeds ChatGPT search and Copilot answers.
 *
 * Runs at the end of `npm run build`, but only submits on Vercel production builds
 * (VERCEL_ENV=production) so preview deploys never announce URLs. Never fails the build.
 *
 * Submits every URL in the built sitemaps: pages, locations and the indexable listings (sitemap-opportunities-N.xml,
 * about 1k since only listings with their own data are indexable; see docs/seo/listing-indexing-plan.md). --all is kept
 * as a no-op alias for old instructions.
 * --dry prints the count without submitting.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { SITE_URL } from "../src/lib/site";
import { fetchWithRetry } from "./lib/http";

// Public by design: IndexNow verifies ownership by fetching /<key>.txt from the site.
export const INDEXNOW_KEY = "ec778c2694438d7ad64d76f0e76abf57";
const BATCH = 10_000; // IndexNow max URLs per request

export function locsFromSitemap(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
}

async function main() {
  const argv = process.argv.slice(2);
  const dry = argv.includes("--dry");
  if (!dry && process.env.VERCEL_ENV !== "production" && !argv.includes("--force")) {
    console.log("[indexnow] skipped (not a Vercel production build)");
    return;
  }

  const dist = resolve(dirname(fileURLToPath(import.meta.url)), "..", "dist");
  const files = ["sitemap-pages.xml", "sitemap-locations.xml"];
  if (existsSync(dist)) files.push(...readdirSync(dist).filter((f) => /^sitemap-opportunities-\d+\.xml$/.test(f)));

  const host = new URL(SITE_URL).host;
  const urls = [
    ...new Set(
      files
        .filter((f) => existsSync(join(dist, f)))
        .flatMap((f) => locsFromSitemap(readFileSync(join(dist, f), "utf8")))
        .filter((u) => new URL(u).host === host),
    ),
  ];
  console.log(`[indexnow] ${urls.length} URLs from ${files.join(", ")}`);
  if (dry || !urls.length) return;

  for (let i = 0; i < urls.length; i += BATCH) {
    const res = await fetchWithRetry(
      "https://api.indexnow.org/indexnow",
      {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          host,
          key: INDEXNOW_KEY,
          keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
          urlList: urls.slice(i, i + BATCH),
        }),
      },
      { retries: 2, timeoutMs: 30_000 },
    );
    console.log(`[indexnow] batch ${i / BATCH + 1}: HTTP ${res.status}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => console.warn(`[indexnow] failed (build continues): ${e instanceof Error ? e.message : e}`));
}
