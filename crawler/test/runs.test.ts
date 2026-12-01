import { describe, expect, it } from "vitest";
import { PgStore, STALE_RUNS_SQL, type Db } from "../src/db.ts";
import { parseArgs } from "../src/run.ts";

describe("stale runs", () => {
  it("startRun closes unfinished runs older than 6 hours before inserting the new one", async () => {
    const sqls: string[] = [];
    const db: Db = {
      async query(sql) { sqls.push(sql); return (/INSERT/.test(sql) ? [{ id: 7 }] : []) as never; },
      async tx(fn) { return fn(db.query); },
      async end() {},
    };
    const id = await new PgStore(db).startRun("abc");
    expect(id).toBe(7);
    expect(sqls[0]).toBe(STALE_RUNS_SQL);
    expect(STALE_RUNS_SQL).toMatch(/finished_at IS NULL/);
    expect(STALE_RUNS_SQL).toMatch(/interval '6 hours'/);
    expect(STALE_RUNS_SQL).toMatch(/errors = errors \+ 1/);
    expect(sqls[1]).toMatch(/INSERT INTO crawl\.runs/);
  });
});

describe("parseArgs --discover-limit", () => {
  it("defaults to --limit and can be set separately", () => {
    expect(parseArgs(["--limit", "700"]).discoverLimit).toBe(700);
    expect(parseArgs(["--limit", "700", "--discover-limit", "100"]).discoverLimit).toBe(100);
    expect(parseArgs(["--limit=700", "--discover-limit=50"]).discoverLimit).toBe(50);
  });
  it("throws on a malformed value", () => {
    expect(() => parseArgs(["--discover-limit", "abc"])).toThrow();
    expect(() => parseArgs(["--discover-limit=abc"])).toThrow();
    expect(() => parseArgs(["--discover-limit"])).toThrow();
  });
});
