// The crawl waits for a busy free-tier database instead of losing the night. No network, no database.
import { describe, expect, it } from "vitest";
import { type Db, waitForDb } from "../src/db.ts";

const BUSY = "(EAUTHQUERY) authentication query failed: connection to database not available";   // text of five failed runs, 2026-12

function dbFailing(times: number, message: string) {
  const seen = { calls: 0 };
  const db: Db = {
    async query() { if (++seen.calls <= times) throw new Error(message); return []; },
    tx: () => Promise.reject(new Error("not used")),
    end: async () => {},
  };
  return { db, seen };
}

describe("waitForDb", () => {
  it("tries again while the database is busy, and says so", async () => {
    const { db, seen } = dbFailing(2, BUSY);
    const lines: string[] = [];
    await waitForDb(db, { waitsMs: [0, 0, 0], log: (s) => lines.push(s) });
    expect(seen.calls).toBe(3);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^warning: database busy/);
  });

  it("still fails when the database stays busy", async () => {
    const { db, seen } = dbFailing(99, BUSY);
    await expect(waitForDb(db, { waitsMs: [0, 0], log: () => {} })).rejects.toThrow("EAUTHQUERY");
    expect(seen.calls).toBe(3);
  });

  it("does not repeat a wrong password", async () => {
    const { db, seen } = dbFailing(99, "password authentication failed for user");
    await expect(waitForDb(db, { waitsMs: [0, 0], log: () => {} })).rejects.toThrow("password");
    expect(seen.calls).toBe(1);
  });
});
