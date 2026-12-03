#!/usr/bin/env node
// Copies the crawler's portable modules into supabase/functions/_shared/crawler/ so the check-listing edge function runs the SAME
// extraction, classification, coverage and fetch rules as the crawler (no LLM, no second implementation).
//   node scripts/sync-check-listing.mjs          write the copies
//   node scripts/sync-check-listing.mjs --check  exit 1 if a copy differs from what the crawler source would produce
// crawler/test/check-listing-parity.test.ts runs the same comparison, so editing crawler/src without re-running this fails CI.
// Only two mechanical edits are applied (see TRANSFORMS): the edge runtime has no guaranteed `process` or `Buffer` global.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const FILES = [
  "types.ts", "extract.ts", "coverage.ts", "fanout.ts", "robots.ts", "fetch.ts", "scheduler.ts",
  "classify/age.ts", "classify/contact.ts", "classify/dates.ts", "classify/guards.ts", "classify/index.ts", "classify/platforms.ts",
  "classify/requirements.ts", "classify/rules.ts",
];
const HEADER = (f) => `// GENERATED COPY of crawler/src/${f} by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.\n`;
const TRANSFORMS = {
  "types.ts": (s) => s.replace("process.env.CRAWLER_CONTACT",
    "(globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.CRAWLER_CONTACT"),
  "fetch.ts": (s) => `import { Buffer } from "node:buffer";\n${s}`,
};

export function expected(file) {
  const src = readFileSync(join(ROOT, "crawler/src", file), "utf8");
  const t = TRANSFORMS[file];
  return HEADER(file) + (t ? t(src) : src);
}
export const target = (file) => join(ROOT, "supabase/functions/_shared/crawler", file);

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes("--check");
  let drift = 0;
  for (const f of FILES) {
    const want = expected(f);
    const have = existsSync(target(f)) ? readFileSync(target(f), "utf8") : null;
    if (have === want) continue;
    drift++;
    if (check) console.error(`drift: ${f}`);
    else {
      mkdirSync(dirname(target(f)), { recursive: true });
      writeFileSync(target(f), want);
      console.log(`wrote ${f}`);
    }
  }
  if (check && drift) {
    console.error("Run: node scripts/sync-check-listing.mjs");
    process.exit(1);
  }
}
