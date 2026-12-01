import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { INDEXNOW_KEY, locsFromSitemap } from "./indexnow";

describe("indexnow", () => {
  it("extracts <loc> URLs from a sitemap", () => {
    const xml = `<urlset><url><loc>https://www.clinicalhours.org/</loc></url><url><loc> https://www.clinicalhours.org/guides </loc></url></urlset>`;
    expect(locsFromSitemap(xml)).toEqual(["https://www.clinicalhours.org/", "https://www.clinicalhours.org/guides"]);
  });
  it("key file in public/ matches the key", () => {
    expect(readFileSync(`public/${INDEXNOW_KEY}.txt`, "utf8")).toBe(INDEXNOW_KEY);
  });
});
