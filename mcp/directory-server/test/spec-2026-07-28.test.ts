// Protocol conformance for the 2026-07-28 MCP revision (per-request _meta envelope, server/discover, cache hints, header
// validation) and for the 2025-era clients that must keep working on the same endpoint. See docs/mcp/spec-2026-07-28-review.md.
import { describe, expect, it } from "vitest";
import { createDirectoryHandler, CACHE_HINT_TTL_MS, RATE_LIMIT_ERROR_CODE } from "../src/server.js";
import { RateLimiter } from "../src/ratelimit.js";
import type { Repo } from "../src/repo.js";

const repo: Repo = {
  search: async () => ({ results: [], total: 0, next_offset: null, as_of: "2026-12-02" }),
  getOpportunity: async () => null,
  upcoming: async () => ({ results: [], total: 0, next_offset: null, as_of: "2026-12-02" }),
  stats: async () => ({ scope: "US", facilities: 1, by_category: { hospital: 1 }, by_status: { unknown: 1 }, data_as_of: "2026-12-02" }),
};
const mk = (limiter: RateLimiter | null = null) => createDirectoryHandler({ repo, limiter, log: null, now: () => Date.parse("2026-12-02T12:00:00Z") });

const V = "2026-07-28";
const envelope = (version = V) => ({
  "io.modelcontextprotocol/protocolVersion": version,
  "io.modelcontextprotocol/clientInfo": { name: "spec-test", version: "1" },
  "io.modelcontextprotocol/clientCapabilities": {},
});

async function modern(method: string, params: Record<string, unknown> = {}, headers: Record<string, string> = {}, version = V) {
  const res = await mk()(new Request("http://localhost/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": version, "mcp-method": method, ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: envelope(version) } }),
  }));
  const text = await res.text();
  const data = text.split("\n").find((l) => l.startsWith("data: "));
  return { status: res.status, headers: res.headers, body: JSON.parse(data ? data.slice(6) : text) };
}

describe("2026-07-28 request path", () => {
  it("server/discover lists supported versions, capabilities, serverInfo and public cache hints", async () => {
    const r = await modern("server/discover");
    expect(r.status).toBe(200);
    const res = r.body.result;
    expect(res.resultType).toBe("complete");
    expect(res.supportedVersions).toContain(V);
    expect(res.capabilities.tools).toBeTruthy();
    expect(res.instructions).toMatch(/directory/i);
    expect(res._meta["io.modelcontextprotocol/serverInfo"].name).toBe("clinicalhours-directory");
    expect(res.ttlMs).toBe(CACHE_HINT_TTL_MS);
    expect(res.cacheScope).toBe("public");
  });

  it("tools/list carries resultType, a stable order, and public cache hints", async () => {
    const a = await modern("tools/list");
    const b = await modern("tools/list");
    expect(a.body.result.resultType).toBe("complete");
    expect(a.body.result.ttlMs).toBe(CACHE_HINT_TTL_MS);
    expect(a.body.result.cacheScope).toBe("public");
    const names = (r: typeof a) => r.body.result.tools.map((t: { name: string }) => t.name);
    expect(names(a)).toEqual(names(b));
    for (const t of a.body.result.tools) {
      expect(t.title, t.name).toBeTruthy();
      expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
    }
  });

  it("tools/call returns resultType complete with structuredContent and a text block", async () => {
    const r = await modern("tools/call", { name: "get_directory_stats", arguments: {} }, { "mcp-name": "get_directory_stats" });
    expect(r.status).toBe(200);
    expect(r.body.result.resultType).toBe("complete");
    expect(r.body.result.structuredContent.facilities).toBe(1);
    expect(r.body.result.content[0].type).toBe("text");
    expect(r.body.result._meta["io.modelcontextprotocol/serverInfo"]).toBeTruthy();
  });

  it("an unsupported version gets 400 and -32022 listing supported versions", async () => {
    const r = await modern("tools/list", {}, {}, "1900-01-01");
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe(-32022);
    expect(r.body.error.data.supported).toContain(V);
    expect(r.body.error.data.requested).toBe("1900-01-01");
  });

  it("an Mcp-Name header that disagrees with the body gets 400 and -32020", async () => {
    const r = await modern("tools/call", { name: "get_directory_stats", arguments: {} }, { "mcp-name": "search" });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe(-32020);
  });

  it("a request without the _meta envelope is rejected with 400 / -32602", async () => {
    const res = await mk()(new Request("http://localhost/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": V, "mcp-method": "tools/list" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe(-32602);
  });

  it("GET and DELETE are 405 (no standalone stream, no sessions) and no session id is minted", async () => {
    for (const method of ["GET", "DELETE"]) {
      const res = await mk()(new Request("http://localhost/mcp", { method, headers: { accept: "text/event-stream", "mcp-session-id": "abc" } }));
      expect(res.status, method).toBe(405);
    }
    const r = await modern("server/discover", {}, { "mcp-session-id": "abc" });
    expect(r.headers.get("mcp-session-id")).toBeNull();
  });
});

describe("2025-era clients on the same endpoint", () => {
  const legacy = async (method: string, params: unknown, headers: Record<string, string> = {}) => {
    const res = await mk()(new Request("http://localhost/mcp", {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }));
    const text = await res.text();
    const data = text.split("\n").find((l) => l.startsWith("data: "));
    return { status: res.status, headers: res.headers, body: JSON.parse(data ? data.slice(6) : text) };
  };

  it.each(["2025-11-25", "2025-06-18", "2025-03-26"])("initialize with %s negotiates that version and mints no session", async (v) => {
    const r = await legacy("initialize", { protocolVersion: v, capabilities: {}, clientInfo: { name: "old", version: "1" } }, { "mcp-protocol-version": v });
    expect(r.status).toBe(200);
    expect(r.body.result.protocolVersion).toBe(v);
    expect(r.body.result.serverInfo.name).toBe("clinicalhours-directory");
    expect(r.headers.get("mcp-session-id")).toBeNull();
  });

  it("an unknown initialize version falls back to a version the server speaks", async () => {
    const r = await legacy("initialize", { protocolVersion: "1900-01-01", capabilities: {}, clientInfo: { name: "old", version: "1" } });
    expect(["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]).toContain(r.body.result.protocolVersion);
  });

  it("tools/list without any version header still works and has no 2026-only fields", async () => {
    const r = await legacy("tools/list", {});
    expect(r.status).toBe(200);
    expect(r.body.result.tools).toHaveLength(6);
    expect(r.body.result.resultType).toBeUndefined();
    expect(r.body.result.ttlMs).toBeUndefined();
  });
});

describe("rate limit error", () => {
  it("answers 429 with Retry-After and a code outside the range the MCP spec reserves", async () => {
    const h = mk(new RateLimiter(1, 60_000));
    const send = () => h(new Request("http://localhost/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }));
    await send();
    const res = await send();
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
    const code = (await res.json()).error.code;
    expect(code).toBe(RATE_LIMIT_ERROR_CODE);
    expect(code <= -32768 || code > -32000 || code === 429).toBe(true);
    expect(code >= -32099 && code <= -32020).toBe(false);
  });
});
