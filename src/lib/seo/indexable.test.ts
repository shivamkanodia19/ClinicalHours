import { describe, expect, it } from "vitest";
import { isIndexableListing } from "./indexable";

describe("isIndexableListing", () => {
  it("indexes listings with a confirmed status, a review, or requirements", () => {
    expect(isIndexableListing({ confirmedStatus: true })).toBe(true);
    expect(isIndexableListing({ confirmedStatus: false, reviewCount: 1 })).toBe(true);
    expect(isIndexableListing({ confirmedStatus: false, requirements: ["Age 16+"] })).toBe(true);
  });
  it("noindexes template-only listings", () => {
    expect(isIndexableListing({ confirmedStatus: false, reviewCount: 0, requirements: [] })).toBe(false);
    expect(isIndexableListing({ confirmedStatus: false, reviewCount: null, requirements: [null, ""] })).toBe(false);
  });
});
