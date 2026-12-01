import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createDirectoryHandler } from "../src/server.js";
import { callLogLine } from "../src/log.js";
import { repoFromEnv } from "../src/env.js";
import type { Repo } from "../src/repo.js";

const fakeRepo = (total = 1): Repo => ({
  search: async () => ({ results: total ? [{ slug: "demo-hospital", name: "Demo Hospital", category: "hospital", tags: [], city: "Houston", state: "TX", application: { status: "unknown" }, links: {} }] : [], total, next_offset: null, as_of: "2026-12-01", data_version: "v1", status_counts: {} }),
  getOpportunity: async () => null,
  upcoming: async () => ({ results: [], total: 0, next_offset: null, as_of: "2026-12-01" }),
  stats: async () => ({ scope: "US", facilities: 1, by_category: { hospital: 1 }, by_status: { unknown: 1 }, data_as_of: "2026-12-01" }),
});

let id = 0;
async function call(h: (r: Request) => Promise<Response>, name: string, args: unknown, headers: Record<string, string> = {}) {
  const res = await h(new Request("http://localhost/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } }),
  }));
  await res.text();
}

describe("usage logging", () => {
  const run = async (repo: Repo, name: string, args: unknown, extra: Record<string, string> = {}) => {
    const lines: string[] = [];
    const h = createDirectoryHandler({ repo, limiter: null, log: (l) => lines.push(l), now: () => Date.parse("2026-12-01T12:00:00Z") });
    await call(h, name, args, extra);
    return lines.map((l) => JSON.parse(l));
  };

  it("emits one JSON line per call with the documented fields", async () => {
    const [e, ...rest] = await run(fakeRepo(), "search_opportunities", { state: "tx", city: "Houston", query: "x".repeat(80), categories: ["hospital", "clinic"] });
    expect(rest).toHaveLength(0);
    expect(e).toMatchObject({ event: "mcp_tool_call", tool: "search_opportunities", result_count: 1, zero_results: false, cache_hit: false, error_code: null });
    expect(e.query).toHaveLength(80);
    expect(e.filters).toMatchObject({ state: "TX", city: "houston", categories: ["clinic", "hospital"] });
    expect(e.filters.query).toBeUndefined();
    expect(typeof e.latency_ms).toBe("number");
  });

  it("flags zero results and error codes", async () => {
    const [zero] = await run(fakeRepo(0), "search_opportunities", { state: "TX" });
    expect(zero.zero_results).toBe(true);
    const [bad] = await run(fakeRepo(), "search_opportunities", { state: "TX", city: "Austin", cursor: "!!!!" });
    expect(bad.error_code).toBe("validation");
    const [nf] = await run(fakeRepo(), "get_opportunity", { slug: "nope-nope" });
    expect(nf.error_code).toBe("not_found");
  });

  it("never logs IPs, headers or user identifiers", async () => {
    const [e] = await run(fakeRepo(), "get_directory_stats", {}, { "x-forwarded-for": "203.0.113.7", authorization: "Bearer secret", cookie: "sid=1", "user-agent": "claude-user/9" });
    const line = JSON.stringify(e);
    expect(line).not.toMatch(/203\.0\.113|secret|sid=1|x-forwarded/i);
  });

  it("a failing sink never breaks the tool call", async () => {
    const h = createDirectoryHandler({ repo: fakeRepo(), limiter: null, log: () => { throw new Error("boom"); } });
    const res = await h(new Request("http://localhost/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name: "get_directory_stats", arguments: {} } }) }));
    expect(res.status).toBe(200);
  });

  it("callLogLine drops empty filters and carries client info", () => {
    const o = JSON.parse(callLogLine({ tool: "t", ok: true, duration_ms: 12.6, cache_hit: true, medium: "chatgpt" as never, client_name: "claude-ai", client_version: "1.2", result_count: 3, filters: { a: undefined, b: null, c: 1 } }));
    expect(JSON.parse(callLogLine({ tool: "t", ok: true, duration_ms: 1, cache_hit: false, medium: "other" as never, client_name: null, result_count: 0, query: "y".repeat(300) })).query).toHaveLength(80);
    expect(o).toMatchObject({ filters: { c: 1 }, latency_ms: 13, client_name: "claude-ai", client_version: "1.2", zero_results: false });
  });
});

describe("search ranking migration", () => {
  const sql = readFileSync(new URL("../../../supabase/migrations/20261203000020_directory_ranking.sql", import.meta.url), "utf8");
  const order = sql.slice(sql.indexOf("row_number() OVER (ORDER BY"), sql.indexOf("AS rn"));

  it("orders by city, distance, type, status, name in that sequence", () => {
    const idx = ["norm_place((h).city)", "distance_miles", "_category_priority", "_status_priority", "(h).name"].map((k) => order.indexOf(k));
    expect(idx.every((i) => i >= 0)).toBe(true);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });
  it("puts hospitals first, other last, and unknown ahead of closed", () => {
    expect(sql).toMatch(/'hospital' THEN 1 WHEN 'community_health_center' THEN 2 WHEN 'clinic' THEN 3\s+WHEN 'free_clinic' THEN 4 WHEN 'hospice' THEN 5 WHEN 'ems' THEN 6 ELSE 7/);
    expect(sql).toMatch(/'accepting' THEN 1 WHEN 'opening_soon' THEN 2 WHEN 'rolling' THEN 3\s+WHEN 'unknown' THEN 4 ELSE 5/);
  });
  it("keeps the RPC grants and records the migration in one transaction", () => {
    expect(sql.trim().startsWith("--")).toBe(true);
    expect(sql).toMatch(/\nBEGIN;/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION\s+public\.mcp_search_opportunities[\s\S]*TO anon, authenticated/);
    expect(sql).toMatch(/schema_migrations[\s\S]*ON CONFLICT DO NOTHING;\s*COMMIT;/);
  });
});

// Live check against the real directory; opt in with MCP_LIVE_TEST=1 (needs SUPABASE_URL + anon key in the environment).
describe.skipIf(!process.env.MCP_LIVE_TEST)("live ranking", () => {
  it("plain Houston, TX returns hospitals, not a med spa, first", async () => {
    const repo = repoFromEnv();
    for (const args of [{ query: "Houston", state: "TX" }, { city: "Houston", state: "TX" }]) {
      const res = (await repo.search({ ...args, radius_miles: 25, limit: 10, offset: 0 })) as { results: { category: string; name: string }[] };
      expect(res.results.length).toBeGreaterThan(0);
      expect(res.results[0].category).toBe("hospital");
      expect(res.results[0].name).not.toMatch(/spa/i);
    }
  });
});

describe("server identity", () => {
  it("initialize advertises the connector title and icon", async () => {
    const h = createDirectoryHandler({ repo: fakeRepo(), limiter: null, log: null });
    const res = await h(new Request("http://localhost/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } }) }));
    const text = await res.text();
    expect(text).toContain("clinicalhours-512.png");
  });
});
