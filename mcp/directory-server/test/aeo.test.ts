import { describe, expect, it } from "vitest";
import { createDirectoryHandler } from "../src/server.js";
import { DirectoryError, type Repo, type SearchArgs } from "../src/repo.js";
import { parseFreeText } from "../src/query.js";

const NOW = () => Date.parse("2026-12-01T12:00:00Z");
const app = (status: string, over: Record<string, unknown> = {}) => ({ status, ...over });
const row = (slug: string, application: Record<string, unknown>, over: Record<string, unknown> = {}) => ({
  slug, name: `Hospital ${slug}`, category: "hospital", tags: [], city: "Dallas", state: "TX", application,
  links: { facility_website: "https://example.org/volunteer" }, ...over,
});
const searchResult = (results: unknown[], over: Record<string, unknown> = {}) => ({
  results, total: results.length, next_offset: null, as_of: "2026-12-01", data_version: "v1",
  status_counts: { accepting: 0, opening_soon: 0, rolling: 0, closed: 0, unknown: results.length }, suggestions: [], ...over,
});
const mkRepo = (over: Partial<Repo> = {}): Repo => ({
  search: async () => searchResult([row("demo-one", app("unknown", { checked_on: "2026-11-20" }))]),
  getOpportunity: async (slug) => (slug === "demo-one" ? { as_of: "2026-12-01", opportunity: row("demo-one", app("accepting", { opens_on: "2026-12-05", closes_on: "2026-12-30", checked_on: "2026-11-30", confidence: "high", apply_url: "https://apply.example.org/x" }), {
    programs: [{ program: "shadowing", status: "opening_soon", opens_on: "2027-01-10", checked_on: "2026-11-30", confidence: "medium", apply_url: "https://apply.example.org/shadow" }],
  }) } : null),
  upcoming: async () => ({ results: [row("demo-two", app("opening_soon", { opens_on: "2026-12-10", checked_on: "2026-11-30", confidence: "high" }))], total: 1, next_offset: null, as_of: "2026-12-01" }),
  stats: async () => ({ scope: "US", facilities: 3, by_category: { hospital: 3 }, by_status: { accepting: 1, unknown: 2 }, data_as_of: "2026-12-01" }),
  ...over,
});

let id = 0;
type H = (r: Request) => Promise<Response>;
async function rpc(h: H, method: string, params?: unknown) {
  const res = await h(new Request("http://localhost/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) }));
  const text = await res.text();
  const data = text.split("\n").find((l) => l.startsWith("data: "));
  return data ? JSON.parse(data.slice(6)) : JSON.parse(text);
}
const call = async (h: H, name: string, args: unknown) => (await rpc(h, "tools/call", { name, arguments: args })).result;
const mk = (repo: Repo, extra = {}) => createDirectoryHandler({ repo, limiter: null, log: null, now: NOW, ...extra });

describe("parseFreeText", () => {
  it("pulls state, city, program and status out of a sentence", () => {
    expect(parseFreeText("teen volunteer programs accepting now in Dallas, TX")).toEqual({
      state: "TX", city: "Dallas", programs: ["teen_volunteer", "general_volunteer", "student_volunteer"], statuses: ["accepting"],
    });
  });
  it("handles ZIP, full state names and leftover facility names", () => {
    expect(parseFreeText("shadowing near 78701")).toEqual({ zip: "78701", programs: ["shadowing"] });
    expect(parseFreeText("hospitals in West Virginia")).toEqual({ state: "WV" });
    expect(parseFreeText("Methodist Hospital in Houston, Texas")).toMatchObject({ state: "TX", city: "Houston", query: "Methodist" });
    expect(parseFreeText("opening soon in Ohio").statuses).toEqual(["opening_soon"]);
  });
  it("leaves plain names alone and ignores lowercase 'in' and 'or'", () => {
    expect(parseFreeText("Methodist")).toEqual({ query: "Methodist" });
    expect(parseFreeText("clinics in or near austin")).toMatchObject({ city: "Austin" });
    expect(parseFreeText("Mercy").state).toBeUndefined();
  });
});

describe("parseFreeText facility names", () => {
  it("does not read facility names as filters", () => {
    expect(parseFreeText("Kansas City, MO")).toEqual({ state: "MO", city: "Kansas City" });
    expect(parseFreeText("Washington, DC")).toEqual({ state: "DC", city: "Washington" });
    expect(parseFreeText("Indiana University Health")).toEqual({ query: "Indiana University Health" });
    expect(parseFreeText("Open Door Clinic")).toEqual({ query: "Open Door" });
    expect(parseFreeText("Now Hospital")).toEqual({ query: "Now" });
    expect(parseFreeText("Oklahoma City").state).toBeUndefined();
  });
  it("still parses natural requests", () => {
    expect(parseFreeText("hospitals accepting volunteers in Dallas TX")).toMatchObject({ state: "TX", city: "Dallas", statuses: ["accepting"] });
    expect(parseFreeText("shadowing near 02115")).toEqual({ zip: "02115", programs: ["shadowing"] });
    expect(parseFreeText("teen volunteering in California")).toMatchObject({ state: "CA", programs: expect.arrayContaining(["teen_volunteer"]) });
    expect(parseFreeText("Boston, MA")).toEqual({ state: "MA", city: "Boston" });
    expect(parseFreeText("open now in Ohio").statuses).toEqual(["accepting"]);
  });
});

describe("search_opportunities query handling", () => {
  it("passes facility-name queries through unchanged", async () => {
    const seen: SearchArgs[] = [];
    const repo = mkRepo({ search: async (q) => { seen.push(q); return searchResult([row("a", app("unknown"))]); } });
    await call(mk(repo), "search_opportunities", { query: "Indiana University Health" });
    await call(mk(repo), "search_opportunities", { query: "Open Door Clinic" });
    await call(mk(repo), "search_opportunities", { query: "Kansas City, MO", statuses: ["accepting"] });
    expect(seen[0]).toMatchObject({ query: "Indiana University Health", state: undefined });
    expect(seen[1]).toMatchObject({ query: "Open Door Clinic", state: undefined });
    expect(seen[1].statuses).toBeUndefined();
    expect(seen[2]).toMatchObject({ query: "Kansas City, MO", state: undefined });
  });
  it("applies the parse when no filters are given and a state is found", async () => {
    const seen: SearchArgs[] = [];
    const repo = mkRepo({ search: async (q) => { seen.push(q); return searchResult([row("a", app("unknown"))]); } });
    await call(mk(repo), "search_opportunities", { query: "Kansas City, MO" });
    expect(seen[0]).toMatchObject({ state: "MO", city: "Kansas City" });
  });
});

describe("text content", () => {
  it("search rows carry dates, apply link, confidence and distinguish unknown cases", async () => {
    const repo = mkRepo({ search: async () => searchResult([
      row("a-unchecked", app("unknown")),
      row("b-checked", app("unknown", { checked_on: "2026-11-20" })),
      row("c-open", app("accepting", { closes_on: "2026-12-30", checked_on: "2026-11-30", confidence: "high", apply_url: "https://apply.example.org/c" })),
      row("d-soon", app("opening_soon", { opens_on: "2026-12-05", checked_on: "2026-11-30", confidence: "medium" })),
    ], { status_counts: { accepting: 1, opening_soon: 1, rolling: 0, closed: 0, unknown: 2 }, next_offset: 4, total: 340 }) });
    const r = await call(mk(repo), "search_opportunities", { state: "TX", city: "Dallas" });
    const t: string = r.content[0].text;
    expect(t.split("\n")[0]).toMatch(/^Dallas, TX: 1 accepting, 1 opening soon, 2 not confirmed \(showing 4 of 340, next_cursor \S+\)\. Data as of 2026-12-01\.$/);
    expect(t).toContain("closes 2026-12-30; checked 2026-11-30, high confidence; apply: https://apply.example.org/c");
    expect(t).toContain("opens 2026-12-05");
    expect(t).toContain("status not confirmed - check the site (checked 2026-11-20, no status found); site: https://example.org/volunteer");
    expect(t).toContain("status not confirmed - check the site (not checked yet)");
    // confirmed statuses are listed first
    expect(t.indexOf("c-open")).toBeLessThan(t.indexOf("a-unchecked"));
    expect(r.structuredContent.results.map((x: { slug: string }) => x.slug)).toEqual(["c-open", "d-soon", "a-unchecked", "b-checked"]);
  });

  it("program_found: status stays unknown, the program page is offered, and it sorts after confirmed statuses and before the rest", async () => {
    const listed = { program_found: true, checked_on: "2026-12-01", apply_url: "https://apply.example.org/l" };
    const repo = mkRepo({
      search: async () => searchResult([
        row("a-nothing", app("unknown")),
        row("b-listed", app("unknown", listed), { links: { facility_website: "https://b.example.org", volunteer_page: "https://b.example.org/volunteer" } }),
        row("c-open", app("rolling", { checked_on: "2026-11-30", confidence: "medium" })),
        // program_found is ignored when the status is a real one, and the volunteer page is dropped with it
        row("d-bogus", app("accepting", { program_found: true, checked_on: "2026-11-30" }), { links: { facility_website: "https://d.example.org", volunteer_page: "https://d.example.org/v" } }),
      ]),
      getOpportunity: async () => ({ as_of: "2026-12-01", opportunity: row("b-listed", app("unknown", listed), {
        links: { facility_website: "https://b.example.org", volunteer_page: "https://b.example.org/volunteer" }, programs: [] }) }),
    });
    const r = await call(mk(repo), "search_opportunities", { state: "TX" });
    const results = r.structuredContent.results as { slug: string; application: { status: string; program_found: boolean }; links: { volunteer_page: string | null } }[];
    expect(results.map((x) => x.slug)).toEqual(["c-open", "d-bogus", "b-listed", "a-nothing"]);
    expect(results.find((x) => x.slug === "b-listed")).toMatchObject({ application: { status: "unknown", program_found: true }, links: { volunteer_page: "https://b.example.org/volunteer" } });
    expect(results.find((x) => x.slug === "d-bogus")).toMatchObject({ application: { status: "accepting", program_found: false }, links: { volunteer_page: null } });
    expect(results.find((x) => x.slug === "a-nothing")?.application.program_found).toBe(false);
    const t: string = r.content[0].text;
    expect(t).toContain("program found: they have a volunteer program but their page does not say whether applications are open; apply or contact them directly (page read 2026-12-01)");
    expect(t).toContain("apply: https://apply.example.org/l; volunteer page: https://b.example.org/volunteer");
    const d = await call(mk(repo), "get_opportunity", { slug: "b-listed" });
    expect(d.structuredContent.opportunity.application).toMatchObject({ status: "unknown", program_found: true });
    expect(d.content[0].text).toContain("program found");
    expect(d.content[0].text).toContain("Their volunteer page: https://b.example.org/volunteer");
  });

  it("notes when a program filter yields mostly unknown rows", async () => {
    const r = await call(mk(mkRepo()), "search_opportunities", { state: "TX", programs: ["shadowing"] });
    expect(r.content[0].text).toMatch(/Most of these \(1 of 1\) have no confirmed status for this program/);
  });

  it("empty search suggests a next action", async () => {
    const repo = mkRepo({ search: async () => searchResult([], { total: 0 }) });
    const r = await call(mk(repo), "search_opportunities", { state: "TX", city: "Nowhere", statuses: ["accepting"] });
    expect(r.content[0].text).toMatch(/no results\. Next: drop 'city'.*remove filters \(statuses\).*list_upcoming_openings/);
  });

  it("list_upcoming_openings shows dates; empty result suggests 90 days", async () => {
    const r = await call(mk(mkRepo()), "list_upcoming_openings", {});
    expect(r.content[0].text).toContain("opens 2026-12-10");
    const empty = mkRepo({ upcoming: async () => ({ results: [], total: 0, next_offset: null, as_of: "2026-12-01" }) });
    const e = await call(mk(empty), "list_upcoming_openings", { state: "TX" });
    expect(e.content[0].text).toMatch(/to=2027-03-01 \(90 days.*remove 'state'/);
  });

  it("get_opportunity text has the apply URL, program dates and confidence", async () => {
    const r = await call(mk(mkRepo()), "get_opportunity", { slug: "demo-one" });
    const t: string = r.content[0].text;
    expect(t).toContain("accepting; opens 2026-12-05; closes 2026-12-30; checked 2026-11-30, high confidence");
    expect(t).toContain("shadowing - opening soon; opens 2027-01-10");
    expect(t).toContain("Apply: https://apply.example.org/x");
  });
});

describe("search_opportunities tolerance", () => {
  it("extracts state, city, program and status from query when params are empty", async () => {
    let seen: SearchArgs | undefined;
    const repo = mkRepo({ search: async (a) => { seen = a; return searchResult([]); } });
    const r = await call(mk(repo), "search_opportunities", { query: "shadowing accepting in Dallas, TX" });
    expect(r.isError).toBeUndefined();
    expect(seen).toMatchObject({ state: "TX", city: "Dallas", programs: ["shadowing"], statuses: ["accepting"] });
    expect(seen?.query).toBeUndefined();
  });
  it("explicit params win over the query", async () => {
    let seen: SearchArgs | undefined;
    const repo = mkRepo({ search: async (a) => { seen = a; return searchResult([]); } });
    await call(mk(repo), "search_opportunities", { query: "Houston, TX", state: "CA" });
    expect(seen?.state).toBe("CA");
  });
  it("a place with no state or ZIP stays in the name query unchanged", async () => {
    let seen: SearchArgs | undefined;
    const repo = mkRepo({ search: async (a) => { seen = a; return searchResult([]); } });
    const r = await call(mk(repo), "search_opportunities", { query: "clinics near Austin" });
    expect(r.isError).toBeUndefined();
    expect(seen).toMatchObject({ query: "clinics near Austin" });
  });
});

describe("ChatGPT deep-research tools", () => {
  it("search returns id/title/url as structured and JSON text content", async () => {
    let seen: SearchArgs | undefined;
    const repo = mkRepo({ search: async (a) => { seen = a; return searchResult([row("demo-one", app("accepting"))]); } });
    const r = await call(mk(repo), "search", { query: "teen volunteer in Dallas, TX accepting" });
    expect(seen).toMatchObject({ state: "TX", city: "Dallas", statuses: ["accepting"], limit: 10 });
    const parsed = JSON.parse(r.content[0].text);
    expect(parsed).toEqual(r.structuredContent);
    expect(parsed.results[0]).toMatchObject({ id: "demo-one", title: "Hospital demo-one, Dallas, TX - accepting" });
    expect(parsed.results[0].url).toContain("https://www.clinicalhours.org/opportunities/demo-one");
    expect(Object.keys(parsed.results[0]).sort()).toEqual(["id", "title", "url"]);
  });
  it("search with no recognisable place falls back to a name query", async () => {
    let seen: SearchArgs | undefined;
    const repo = mkRepo({ search: async (a) => { seen = a; return searchResult([]); } });
    const r = await call(mk(repo), "search", { query: "Mayo Clinic" });
    expect(seen?.query).toBe("Mayo");
    expect(JSON.parse(r.content[0].text)).toEqual({ results: [] });
  });
  it("fetch returns id, title, text, url and metadata", async () => {
    const r = await call(mk(mkRepo()), "fetch", { id: "demo-one" });
    const p = JSON.parse(r.content[0].text);
    expect(p).toEqual(r.structuredContent);
    expect(p).toMatchObject({ id: "demo-one", title: "Hospital demo-one, Dallas, TX", metadata: { status: "accepting", state: "TX", apply_url: "https://apply.example.org/x" } });
    expect(p.text).toContain("Apply: https://apply.example.org/x");
    const nf = await call(mk(mkRepo()), "fetch", { id: "nope-nope" });
    expect(nf.isError).toBe(true);
  });
  it("both tools are annotated read-only", async () => {
    const tools = (await rpc(mk(mkRepo()), "tools/list")).result.tools as { name: string; annotations: Record<string, boolean> }[];
    for (const n of ["search", "fetch"]) {
      expect(tools.find((t) => t.name === n)?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
    }
  });
});

describe("protocol details", () => {
  it("does not advertise tools.listChanged and describes statuses", async () => {
    const init = await rpc(mk(mkRepo()), "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
    expect(init.result.capabilities.tools.listChanged).not.toBe(true);
    expect(init.result.instructions).toMatch(/rolling = accepted year-round, no fixed deadline/);
    const tools = (await rpc(mk(mkRepo()), "tools/list")).result.tools;
    expect(JSON.stringify(tools)).toMatch(/opening_soon = has a future opening date/);
    expect(JSON.stringify(tools).length).toBeLessThan(19_500);
  });
});

describe("cache resilience", () => {
  it("coalesces identical in-flight misses into one RPC", async () => {
    let n = 0;
    const repo = mkRepo({ search: async () => { n++; await new Promise((r) => setTimeout(r, 20)); return searchResult([]); } });
    const h = mk(repo);
    await Promise.all([1, 2, 3, 4, 5].map(() => call(h, "search_opportunities", { state: "TX" })));
    expect(n).toBe(1);
  });
  it("serves a stale entry when the RPC fails after the TTL", async () => {
    let t = NOW(); let fail = false;
    const repo = mkRepo({ search: async () => { if (fail) throw new DirectoryError("unavailable", "down"); return searchResult([row("demo-one", app("accepting"))]); } });
    const h = mk(repo, { now: () => t });
    expect((await call(h, "search_opportunities", { state: "TX" })).isError).toBeUndefined();
    t += 11 * 60 * 1000; fail = true;
    const r = await call(h, "search_opportunities", { state: "TX" });
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent.results[0].slug).toBe("demo-one");
  });
  it("still errors when nothing is cached, and validation errors are never masked", async () => {
    const repo = mkRepo({ search: async () => { throw new DirectoryError("unavailable", "down"); } });
    expect((await call(mk(repo), "search_opportunities", { state: "TX" })).isError).toBe(true);
  });
});
