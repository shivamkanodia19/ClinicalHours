import { describe, expect, it } from "vitest";
import { parseEnvFile } from "../src/env.ts";
import { CliDb, CliStore, inlineParams, sqlLiteral } from "../src/store-cli.ts";

const evil = "x'; DROP TABLE crawl.pages; -- $$ $q1$ \\ \u0000 end$";

describe("sqlLiteral / inlineParams", () => {
  it("dollar-quotes strings with a tag absent from the value, strips NUL", () => {
    const lit = sqlLiteral(evil);
    const tag = lit.match(/^(\$q[0-9a-f]{8}\$)/)![1];
    expect(lit.startsWith(tag) && lit.endsWith(tag)).toBe(true);
    const body = lit.slice(tag.length, -tag.length);
    expect(body).toBe(evil.replace(/\u0000/g, ""));
    expect(body.includes(tag)).toBe(false);
  });
  it("renders null, numbers, booleans and dates; rejects NaN", () => {
    expect(sqlLiteral(null)).toBe("NULL");
    expect(sqlLiteral(7)).toBe("7");
    expect(sqlLiteral(true)).toBe("TRUE");
    expect(sqlLiteral(new Date("2026-12-03T01:02:03Z"))).toBe("'2026-12-03T01:02:03.000Z'::timestamptz");
    expect(() => sqlLiteral(NaN)).toThrow();
    expect(() => sqlLiteral(new Date("nope"))).toThrow();
  });
  it("substitutes in a single pass (a value containing $2 is not re-substituted) and flags missing params", () => {
    const out = inlineParams("SELECT $1, $2", ["$2", "b"]);
    expect(out).toMatch(/^SELECT \$q[0-9a-f]{8}\$\$2\$q[0-9a-f]{8}\$, \$q[0-9a-f]{8}\$b\$q[0-9a-f]{8}\$$/);
    expect(() => inlineParams("SELECT $3", [1])).toThrow(/missing/);
  });
});

describe("CliDb batching", () => {
  it("buffers tx writes, flushes them as one transaction before the next read", async () => {
    const scripts: string[] = [];
    const db = new CliDb({ projectRef: "x", batchSize: 100 }, async (s) => { scripts.push(s); return [{ ok: 1 }]; });
    await db.tx(async (q) => { await q("UPDATE t SET a = $1", ["one"]); });
    await db.tx(async (q) => { await q("UPDATE t SET a = $1", ["two"]); });
    expect(scripts).toHaveLength(0);
    const rows = await db.query("SELECT 1");
    expect(rows).toEqual([{ ok: 1 }]);
    expect(scripts).toHaveLength(2);
    expect(scripts[0].startsWith("BEGIN;")).toBe(true);
    expect(scripts[0].trimEnd().endsWith("COMMIT;")).toBe(true);
    expect(scripts[0]).toContain("one");
    expect(scripts[0]).toContain("two");
    expect(scripts[1]).toBe("SELECT 1");
  });
  it("retries a failed batch item by item and counts the failures", async () => {
    let calls = 0;
    const db = new CliDb({ projectRef: "x" }, async (s) => {
      calls++;
      if (s.includes("bad")) throw new Error("boom");
      return [];
    });
    await db.tx(async (q) => { await q("UPDATE t SET a = $1", ["good"]); });
    await db.tx(async (q) => { await q("UPDATE t SET a = $1", ["bad"]); });
    await db.flush();
    expect(calls).toBe(3);          // batch + 2 singles
    expect(db.failures).toBe(1);
  });
});

describe("CliStore.saveDiscovery", () => {
  it("emits quoted, subselect-based SQL (no RETURNING) for untrusted URLs", async () => {
    const scripts: string[] = [];
    const db = new CliDb({ projectRef: "x" }, async (s) => { scripts.push(s); return []; });
    const store = new CliStore(db);
    const now = new Date("2026-12-03T00:00:00Z");
    await store.saveDiscovery({ system_key: "ex.org", home_url: "https://ex.org", member_count: 1 }, [
      { url: `https://ex.org/v?a=${evil}`, host: "ex.org", system_key: "ex.org", page_kind: "general_volunteer", via: "homepage_anchor" },
    ], "found", now);
    await db.flush();
    expect(scripts).toHaveLength(1);
    const s = scripts[0];
    expect(s).toContain("INSERT INTO crawl.pages");
    expect(s).toContain("SELECT (SELECT id FROM crawl.pages WHERE url =");
    expect(s).not.toMatch(/RETURNING/);
    expect(s).not.toContain("'; DROP TABLE crawl.pages; --'");   // the payload only ever appears inside a dollar-quoted literal
  });
});

describe("parseEnvFile", () => {
  it("parses KEY=VALUE, quotes, export, comments", () => {
    expect(parseEnvFile(`# c\nA=1\nexport B="two words"\nC='x'\n  D = y \nbad line\n#E=no`)).toEqual({ A: "1", B: "two words", C: "x", D: "y" });
  });
});
