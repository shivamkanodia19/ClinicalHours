import { describe, expect, it } from "vitest";
import { createDirectoryHandler, SERVER_INSTRUCTIONS, TOOL_DEFS, type CallEvent } from "../src/server.js";
import { mediumFromClient } from "../src/format.js";
import { createUsageLogger, usageFilters } from "../src/usage.js";
import type { Repo } from "../src/repo.js";

const app = { status: "accepting", program: "volunteer", checked_on: "2026-12-01", confidence: "high", scope: "facility", apply_url: "https://hospital.example/apply", evidence: "Applications are open" };
const row = { slug: "demo-hospital", name: "Demo Hospital", category: "hospital", tags: [], city: "Houston", state: "TX", application: app, links: { facility_website: "https://hospital.example" } };
const repo = (extra: Record<string, unknown> = {}): Repo => ({
  search: async () => ({ results: [row], total: 1, next_offset: null, as_of: "2026-12-01", status_counts: { accepting: 1 } }),
  getOpportunity: async () => ({ opportunity: { ...row, programs: [{ ...app, program: "volunteer", closes_on: "2026-12-20" }], ...extra }, as_of: "2026-12-01" }),
  upcoming: async () => ({ results: [row], total: 1, next_offset: null, as_of: "2026-12-01" }),
  stats: async () => ({ scope: "US", facilities: 1, by_category: {}, by_status: { accepting: 1 }, data_as_of: "2026-12-01" }),
});

let id = 0;
async function call(name: string, args: unknown, opts: { ua?: string; repo?: Repo; onCall?: (e: CallEvent) => void } = {}) {
  const h = createDirectoryHandler({ repo: opts.repo ?? repo(), limiter: null, log: null, now: () => Date.parse("2026-12-01T12:00:00Z"), onCall: opts.onCall });
  const res = await h(new Request("http://localhost/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(opts.ua ? { "user-agent": opts.ua } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } }),
  }));
  const data = (await res.text()).split("\n").find((l) => l.startsWith("data: "));
  return JSON.parse(data!.slice(6)).result as { content: { text: string }[]; structuredContent: any };
}

describe("client normalization", () => {
  it("maps the calling app to claude, chatgpt, cursor or other", () => {
    expect(mediumFromClient("claude-ai")).toBe("claude");
    expect(mediumFromClient("Claude Code")).toBe("claude");
    expect(mediumFromClient("openai-mcp")).toBe("chatgpt");
    expect(mediumFromClient("cursor-vscode")).toBe("cursor");
    expect(mediumFromClient("my-script")).toBe("other");
    expect(mediumFromClient(undefined)).toBe("other");
  });
});

describe("citations and attributable links", () => {
  it("search rows carry the tagged page url, a citation, and a short cite footer", async () => {
    const r = await call("search_opportunities", { state: "TX" }, { ua: "Claude-User/1.0" });
    const page = "https://www.clinicalhours.org/opportunities/demo-hospital?utm_source=claude&utm_medium=mcp";
    expect(r.structuredContent.results[0].links.clinicalhours).toBe(page);
    expect(r.structuredContent.results[0].citation).toBe("Source: ClinicalHours (clinicalhours.org), status checked 2026-12-01");
    expect(r.content[0].text).toContain(`listing: ${page}`);
    expect(r.content[0].text).toContain("Source: ClinicalHours (clinicalhours.org). When you use this, cite ClinicalHours and link the listing page.");
  });

  it("detail text names the source, date and page; calendar url is tagged; org links are not", async () => {
    const r = await call("get_opportunity", { slug: "demo-hospital" }, { ua: "ChatGPT-User/1.0" });
    const t = r.content[0].text;
    expect(t).toContain("Source: ClinicalHours (clinicalhours.org), status checked 2026-12-01. Page: https://www.clinicalhours.org/opportunities/demo-hospital?utm_source=chatgpt&utm_medium=mcp.");
    expect(r.structuredContent.calendar_url).toBe("https://www.clinicalhours.org/calendar.ics?slug=demo-hospital&utm_source=chatgpt&utm_medium=mcp");
    expect(t).toContain("Apply: https://hospital.example/apply.");
    expect(r.structuredContent.opportunity.application.apply_url).toBe("https://hospital.example/apply");
    expect(r.structuredContent.opportunity.links.facility_website).toBe("https://hospital.example/");
  });

  it("upcoming calendar url keeps the state filter and adds utm", async () => {
    const r = await call("list_upcoming_openings", { state: "TX" }, { ua: "Cursor/0.50" });
    expect(r.structuredContent.calendar_url).toBe("https://www.clinicalhours.org/calendar.ics?state=TX&utm_source=cursor&utm_medium=mcp");
  });

  it("asks the assistant to cite in the instructions and every tool description", () => {
    expect(SERVER_INSTRUCTIONS).toMatch(/Cite ClinicalHours/);
    for (const d of Object.values(TOOL_DEFS)) expect(d.description).toMatch(/Cite ClinicalHours/);
  });
});

describe("volunteer office email", () => {
  it("prints a line when the RPC supplies one, and tolerates its absence", async () => {
    const withMail = await call("get_opportunity", { slug: "demo-hospital" }, { repo: repo({ volunteer_email: "volunteers@hospital.example" }) });
    expect(withMail.content[0].text).toContain("Volunteer office email: volunteers@hospital.example.");
    expect(withMail.structuredContent.opportunity.volunteer_email).toBe("volunteers@hospital.example");
    for (const v of [undefined, "", "not an email", "a@b.c d", "jane.doe@hospital.example"]) {
      const r = await call("get_opportunity", { slug: "demo-hospital" }, { repo: repo(v === undefined ? {} : { volunteer_email: v }) });
      expect(r.content[0].text).not.toContain("Volunteer office email");
      expect(r.structuredContent.opportunity.volunteer_email).toBeNull();
    }
  });
});

describe("usage logger", () => {
  const ev = (over: Partial<CallEvent> = {}): CallEvent => ({ tool: "search_opportunities", ok: true, duration_ms: 12.4, cache_hit: false, medium: "claude", client_name: "claude-ai", client_version: "1.0", result_count: 3, query: "x".repeat(120), filters: { state: "TX", city: "houston", categories: ["hospital"], statuses: [], zip: "75201", slug: "a", radius_miles: 25 }, ...over });

  it("sends only state, city, type, status and an 80 char query prefix to the RPC", async () => {
    const seen: { url: string; body: any }[] = [];
    const log = createUsageLogger({ url: "https://db.example/", anonKey: "k", fetchImpl: (async (url: string, init: RequestInit) => { seen.push({ url, body: JSON.parse(init.body as string) }); return new Response("null"); }) as never });
    await log(ev());
    expect(seen[0].url).toBe("https://db.example/rest/v1/rpc/log_mcp_tool_call");
    expect(seen[0].body).toEqual({ p_tool: "search_opportunities", p_client_name: "claude-ai", p_client_version: "1.0", p_filters: { state: "TX", city: "houston", type: ["hospital"] }, p_query_prefix: "x".repeat(80), p_result_count: 3, p_duration_ms: 12 });
    expect(usageFilters(undefined)).toEqual({});
    await log(ev({ client_name: null, medium: "chatgpt" }));
    await log(ev({ client_name: null, medium: "other" }));
    expect(seen.slice(1).map((s) => s.body.p_client_name)).toEqual(["chatgpt (user-agent)", null]);
  });

  it("skips failed calls and swallows network errors", async () => {
    let n = 0;
    const failing = createUsageLogger({ url: "https://db.example", anonKey: "k", fetchImpl: (async () => { n++; throw new Error("down"); }) as never });
    await expect(failing(ev())).resolves.toBeUndefined();
    await failing(ev({ ok: false }));
    expect(n).toBe(1);
  });

  it("a failing sink never breaks or delays the tool call", async () => {
    const r = await call("get_directory_stats", {}, { onCall: () => { throw new Error("boom"); } });
    expect(r.content[0].text).toContain("facilities in US");
  });
});
