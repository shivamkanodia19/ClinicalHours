// The check-listing edge function runs generated COPIES of the crawler modules. These tests fail when the copies drift from
// crawler/src, and prove the copy and the original produce identical classify / extract / coverage output.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs without types
import { FILES, expected, target } from "../../scripts/sync-check-listing.mjs";
import * as srcClassify from "../src/classify/index.ts";
import * as srcExtract from "../src/extract.ts";
import * as srcCoverage from "../src/coverage.ts";
import * as cpClassify from "../../supabase/functions/_shared/crawler/classify/index.ts";
import * as cpExtract from "../../supabase/functions/_shared/crawler/extract.ts";
import * as cpCoverage from "../../supabase/functions/_shared/crawler/coverage.ts";

describe("generated copies match crawler/src", () => {
  for (const f of FILES as string[]) {
    it(`${f} is in sync (run: node scripts/sync-check-listing.mjs)`, () => {
      expect(existsSync(target(f))).toBe(true);
      expect(readFileSync(target(f), "utf8")).toBe(expected(f));
    });
  }
});

const D = "2026-12-02";
const PAGES: Array<{ name: string; url: string; html: string }> = [
  { name: "open", url: "https://hospital.org/volunteer", html: "<html><head><title>Volunteer</title></head><body><main><h1>Volunteer</h1><p>We are currently accepting volunteer applications. Apply online at <a href='https://hospital.org/apply'>our form</a>.</p></main></body></html>" },
  { name: "closed", url: "https://clinic.org/volunteers", html: "<html><body><main><p>Our volunteer program is closed at this time. Applications reopen March 1.</p></main></body></html>" },
  { name: "unknown", url: "https://example.org/about", html: "<html><body><main><p>We are a community hospital serving the region.</p></main></body></html>" },
  { name: "rolling", url: "https://health.org/vol", html: "<html><body><main><h2>Teen volunteers ages 16-18</h2><p>Applications are accepted on a rolling basis. Email volunteer@health.org.</p></main></body></html>" },
];

describe("copy and original agree on the same fixtures", () => {
  for (const p of PAGES) {
    it(`extract + classify: ${p.name}`, () => {
      const a = srcExtract.extract(p.html, p.url);
      const b = cpExtract.extract(p.html, p.url);
      expect(b).toEqual(a);
      expect(cpClassify.classify(b.text, p.url, b.mainLinks, D, b.title)).toEqual(srcClassify.classify(a.text, p.url, a.mainLinks, D, a.title));
    });
  }
  it("computeCoverage", () => {
    const members = [
      { id: "1", scope: "facility" as const, name: "Mercy General Hospital", city: "Springfield", state_code: "IL", website_host: "mercy.org", system_key: "mercy" },
      { id: "2", scope: "facility" as const, name: "Mercy North", city: "Peoria", state_code: "IL", website_host: "mercy.org", system_key: "mercy" },
    ];
    const text = "Volunteer at Mercy General Hospital in Springfield, IL. Apply today.";
    const a = srcCoverage.computeCoverage(members, text, "Volunteer", "mercy", "mercy.org");
    const b = cpCoverage.computeCoverage(members, text, "Volunteer", "mercy", "mercy.org");
    expect([...b]).toEqual([...a]);
    expect(a.size).toBe(2);
  });
});
