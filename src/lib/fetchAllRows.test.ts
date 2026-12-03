import { describe, expect, it } from "vitest";
import { fetchAllRows } from "./fetchAllRows";

function fake(total: number, failAtFrom?: number) {
  const calls: Array<[number, number]> = [];
  const build = () => ({
    range: async (from: number, to: number) => {
      calls.push([from, to]);
      if (failAtFrom === from) return { data: null, error: new Error("boom") };
      const n = Math.max(0, Math.min(to + 1, total) - from);
      return { data: Array.from({ length: n }, (_, i) => from + i), error: null };
    },
  });
  return { build, calls };
}

describe("fetchAllRows", () => {
  it("returns one short page without asking for more", async () => {
    const { build, calls } = fake(3);
    const res = await fetchAllRows<number>(build, 5);
    expect(res.data).toEqual([0, 1, 2]);
    expect(calls).toEqual([[0, 4]]);
  });

  it("pages until a short page", async () => {
    const { build, calls } = fake(12);
    const res = await fetchAllRows<number>(build, 5);
    expect(res.data).toHaveLength(12);
    expect(calls).toEqual([[0, 4], [5, 9], [10, 14]]);
  });

  it("reads one more page when the total is an exact multiple", async () => {
    const { build, calls } = fake(10);
    const res = await fetchAllRows<number>(build, 5);
    expect(res.data).toHaveLength(10);
    expect(calls).toHaveLength(3);
  });

  it("returns the error from any page", async () => {
    const { build } = fake(12, 5);
    const res = await fetchAllRows<number>(build, 5);
    expect(res.data).toBeNull();
    expect(res.error).toBeInstanceOf(Error);
  });

  it("errors past the page cap instead of cutting the list", async () => {
    const { build, calls } = fake(1000);
    const res = await fetchAllRows<number>(build, 5, 3);
    expect(res.data).toBeNull();
    expect(res.error).toBeTruthy();
    expect(calls).toHaveLength(3);
  });
});
