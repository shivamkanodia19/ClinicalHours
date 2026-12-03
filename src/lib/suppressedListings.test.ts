import { describe, expect, it } from "vitest";
import { withoutSuppressed } from "./suppressedListings";

describe("withoutSuppressed", () => {
  const rows = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("drops hidden listings", () => {
    expect(withoutSuppressed(rows, new Set(["b"])).map((r) => r.id)).toEqual(["a", "c"]);
  });
  it("returns every row when nothing is hidden", () => {
    expect(withoutSuppressed(rows, new Set())).toBe(rows);
  });
});
