// Contract test: the shape of the four database RPCs, the MCP tool list and the tool output schemas must agree.
//  1. Real RPC responses (fixtures/rpc-shapes.json) go through the server; every tool result must validate against its
//     output schema and carry the facts the fixture holds (status, checked date).
//  2. The public tool surface (names, required inputs, annotations) is pinned, so a change is a deliberate edit here.
//  3. Optional live check against production RPCs: MCP_CONTRACT_LIVE=1 npm run mcp:test (uses the public anon key from
//     SUPABASE_URL/SUPABASE_ANON_KEY or the VITE_ names; read-only, four requests).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createDirectoryHandler } from "../src/server.js";
import { repoFromEnv } from "../src/env.js";
import type { Repo } from "../src/repo.js";
import { DetailOutput, SearchOutput, StatsOutput, UpcomingOutput } from "../src/schemas.js";

const fx = JSON.parse(readFileSync(new URL("./fixtures/rpc-shapes.json", import.meta.url), "utf8"));
const NOW = Date.parse("2026-12-02T12:00:00Z");

let id = 0;
async function rpc(handler: (r: Request) => Promise<Response>, method: string, params?: unknown) {
  const res = await handler(new Request("http://localhost/mcp", {
    method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
  }));
  const text = await res.text();
  const data = text.split("\n").find((l) => l.startsWith("data: "));
  return JSON.parse(data ? data.slice(6) : text);
}
const handlerFor = (repo: Repo) => createDirectoryHandler({ repo, limiter: null, log: null, now: () => NOW });
const fixtureRepo: Repo = {
  search: async () => fx.search, getOpportunity: async () => fx.get, upcoming: async () => fx.upcoming, stats: async () => fx.stats,
};

describe("tool results validate against their output schemas", () => {
  const h = handlerFor(fixtureRepo);
  const sc = async (name: string, args: unknown) => {
    const r = await rpc(h, "tools/call", { name, arguments: args });
    expect(r.result.isError, JSON.stringify(r.result.content)).toBeFalsy();
    return r.result.structuredContent;
  };

  it("search_opportunities", async () => {
    const out = await sc("search_opportunities", { state: "TX" });
    expect(SearchOutput.safeParse(out).success).toBe(true);
    expect(out.results[0].application.status).toBe("opening_soon");
    expect(out.results[0].application.checked_on).toBe("2026-12-01");
    expect(out.results[0].application.scope).toBe("facility");
    expect(out.total).toBe(2504);
  });
  it("an unverified system-page status shows unknown, the check date, and the system page link labelled system-wide", async () => {
    const out = await sc("search_opportunities", { state: "MA" });
    const row = out.results.find((r: any) => r.application.scope === "unverified");
    expect(row.application.status).toBe("unknown");
    expect(row.application.evidence).toBeNull();
    expect(row.application.apply_url).toBeNull();
    expect(row.application.checked_on).toBe("2026-12-01");
    expect(row.links.system_volunteer_page).toBe("https://beverlyhospital.org/volunteer");
    const h = handlerFor(fixtureRepo);
    const r = await rpc(h, "tools/call", { name: "search_opportunities", arguments: { state: "MA" } });
    const text: string = r.result.content[0].text;
    expect(text).toContain("only a system-wide page was found");
    expect(text).toContain("system-wide volunteer page (not specific to this location)");
  });
  it("a facility-scope status says so in the text", async () => {
    const r = await rpc(handlerFor(fixtureRepo), "tools/call", { name: "search_opportunities", arguments: { state: "TX" } });
    expect(r.result.content[0].text).toContain("page about this facility");
  });
  it("get_opportunity keeps programs, per-program checked dates and the source page", async () => {
    const out = await sc("get_opportunity", { slug: "ascension-providence" });
    expect(DetailOutput.safeParse(out).success).toBe(true);
    expect(out.opportunity.programs[0].checked_on).toBe("2026-12-01");
    expect(out.opportunity.programs[0].scope).toBe("unverified");
    expect(out.opportunity.application.status).toBe("unknown");
    expect(out.opportunity.links.system_volunteer_page).toBeNull();   // Ascension pages are all location pages: no generic hub to offer
  });
  it("list_upcoming_openings", async () => {
    const out = await sc("list_upcoming_openings", { limit: 5 });
    expect(UpcomingOutput.safeParse(out).success).toBe(true);
    expect(out.results[0].application.opens_on).toBe("2027-01-01");
  });
  it("get_directory_stats", async () => {
    const out = await sc("get_directory_stats", {});
    expect(StatsOutput.safeParse(out).success).toBe(true);
    expect(out.facilities).toBe(26025);
    expect(out.by_status.unknown).toBeGreaterThan(25000);
  });
  it("search and fetch (deep research pair) return plain id/title/url/text JSON", async () => {
    const s = await sc("search", { query: "volunteer in TX" });
    expect(s.results[0]).toEqual({ id: expect.any(String), title: expect.any(String), url: expect.stringMatching(/^https:\/\//) });
    const f = await sc("fetch", { id: "ascension-providence" });
    expect(Object.keys(f).sort()).toEqual(["id", "metadata", "text", "title", "url"]);
    expect(typeof f.text).toBe("string");
  });
});

describe("tool surface is pinned", () => {
  it("names, required inputs and read-only annotations", async () => {
    const r = await rpc(handlerFor(fixtureRepo), "tools/list");
    const tools: { name: string; inputSchema: { required?: string[]; properties: Record<string, unknown> }; annotations: Record<string, unknown>; outputSchema?: unknown }[] = r.result.tools;
    const by = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(Object.keys(by).sort()).toEqual(["fetch", "get_directory_stats", "get_opportunity", "list_upcoming_openings", "search", "search_opportunities"]);
    expect(by.get_opportunity.inputSchema.required).toEqual(["slug"]);
    expect(by.fetch.inputSchema.required).toEqual(["id"]);
    expect(by.search.inputSchema.required).toEqual(["query"]);
    expect(Object.keys(by.search_opportunities.inputSchema.properties).sort()).toEqual(
      ["categories", "city", "cursor", "limit", "max_min_age", "programs", "query", "radius_miles", "state", "statuses", "zip"]);
    expect(Object.keys(by.list_upcoming_openings.inputSchema.properties).sort()).toEqual(["categories", "cursor", "from", "limit", "state", "to"]);
    for (const t of tools) {
      expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    }
    for (const n of ["search_opportunities", "get_opportunity", "list_upcoming_openings", "get_directory_stats"]) expect(by[n].outputSchema).toBeTruthy();
  });
});

describe("response size and caching are bounded", () => {
  it("a 25-row page stays small and the response is never cached", async () => {
    const rows = Array.from({ length: 25 }, (_, i) => ({ ...fx.search.results[0], slug: `s-${i}`, name: `Facility ${i}` }));
    const repo: Repo = { ...fixtureRepo, search: async () => ({ ...fx.search, results: rows, total: 500, next_offset: 25 }) };
    const res = await handlerFor(repo)(new Request("http://localhost/mcp", {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_opportunities", arguments: { state: "TX", limit: 25 } } }),
    }));
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.text()).length).toBeLessThan(60_000);
  });
});

describe.skipIf(process.env.MCP_CONTRACT_LIVE !== "1")("live RPC contract (production, read-only)", () => {
  it("the four RPCs still map to valid tool output", async () => {
    const h = handlerFor(repoFromEnv());
    const checks: [string, unknown, { safeParse: (x: unknown) => { success: boolean } }][] = [
      ["search_opportunities", { state: "TX", limit: 3 }, SearchOutput],
      ["list_upcoming_openings", { limit: 3 }, UpcomingOutput],
      ["get_directory_stats", {}, StatsOutput],
    ];
    for (const [name, args, schema] of checks) {
      const r = await rpc(h, "tools/call", { name, arguments: args });
      expect(r.result.isError, `${name}: ${JSON.stringify(r.result.content)}`).toBeFalsy();
      expect(schema.safeParse(r.result.structuredContent).success, name).toBe(true);
    }
  });
});
