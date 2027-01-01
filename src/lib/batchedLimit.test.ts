import { describe, expect, it } from "vitest";
import { BatchedLimit } from "../../supabase/functions/_shared/batchedLimit";

const T = 1_800_000_000_000;

describe("BatchedLimit", () => {
  it("costs the database nothing for an ordinary visitor", () => {
    const limit = new BatchedLimit(60, 120, 30);
    for (let i = 0; i < 9; i++) expect(limit.add("a", 3, T)).toEqual({ allowed: true, report: 0 });
  });

  it("reports everything gathered since the last report", () => {
    const limit = new BatchedLimit(60, 120, 30);
    limit.add("a", 25, T);
    expect(limit.add("a", 10, T)).toEqual({ allowed: true, report: 35 });
    expect(limit.add("a", 10, T)).toEqual({ allowed: true, report: 0 });
  });

  it("refuses a key above its limit without asking the database, and leaves other keys alone", () => {
    const limit = new BatchedLimit(60, 50, 30);
    limit.add("a", 25, T);
    limit.add("a", 25, T);
    expect(limit.add("a", 1, T)).toEqual({ allowed: false, report: 0 });
    expect(limit.add("b", 1, T).allowed).toBe(true);
  });

  it("remembers a refusal of the database until the window ends", () => {
    const limit = new BatchedLimit(60, 120, 30);
    limit.add("a", 30, T);
    limit.block("a");
    expect(limit.add("a", 1, T).allowed).toBe(false);
    expect(limit.add("a", 1, T + 60_000).allowed).toBe(true);
  });

  it("does not grow without bound when session ids are rotated", () => {
    const limit = new BatchedLimit(60, 120, 30);
    for (let i = 0; i < 12_000; i++) limit.add(`s${i}`, 1, T);
    expect((limit as unknown as { entries: Map<string, unknown> }).entries.size).toBeLessThanOrEqual(5000);
  });
});
