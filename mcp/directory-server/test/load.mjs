#!/usr/bin/env node
// Load test for the directory MCP server. No dependencies: Node fetch + a Promise pool.
//
//   node mcp/directory-server/test/load.mjs                      # spawns `tsx mcp/directory-server/dev.ts` on a free port
//   node mcp/directory-server/test/load.mjs --url http://127.0.0.1:3333/mcp   # target a server you already started (npm run mcp:dev)
//   options: --clients 50 --calls 2000 --seed 1 --no-spoof --limiter-check --out report.json
//
// What it does
//   1. Warm-up (not counted): a few searches to harvest real facility slugs.
//   2. Main run: N concurrent clients share a counter and issue `calls` tools/call requests, mixed across the four tools
//      (search 50%, get_opportunity 25%, list_upcoming_openings 15%, get_directory_stats 10%). Arguments come from a
//      Zipf-like pool so popular queries repeat, like real traffic, which is what the in-process cache sees.
//   3. Reports p50/p95/p99 latency (overall and per tool), error rate by class, throughput and, when it spawned the
//      server, the cache hit rate parsed from the server's own `mcp_tool_call` log lines.
//   4. --limiter-check: fires 200 requests from ONE client IP and reports where the 429s start and their Retry-After.
//
// The server's per-IP limiter (120/min) keys on x-vercel-forwarded-for / x-real-ip / x-forwarded-for. The dev server
// has no proxy in front, so by default every call carries a distinct x-forwarded-for (like many different real
// users behind Vercel). Use --no-spoof to see what happens when everything looks like one IP.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
const CLIENTS = Number(opt("clients", 50));
const CALLS = Number(opt("calls", 2000));
const SEED = Number(opt("seed", 1));
const SPOOF = !flag("no-spoof");
const OUT = opt("out", "");
const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");

// ---------------------------------------------------------------- deterministic PRNG
let s = SEED >>> 0 || 1;
const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2 ** 32; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const zipf = (n) => Math.min(n - 1, Math.floor(n * rnd() ** 2.2));   // skewed toward index 0

// ---------------------------------------------------------------- server (spawn unless --url)
async function freePort() {
  return new Promise((res, rej) => { const srv = createServer(); srv.listen(0, "127.0.0.1", () => { const p = srv.address().port; srv.close(() => res(p)); }); srv.on("error", rej); });
}
const serverLog = [];
let child = null;
let URL_ = opt("url", "");
if (!URL_) {
  const port = await freePort();
  child = spawn(process.execPath, [resolve(repoRoot, "node_modules/tsx/dist/cli.mjs"), "mcp/directory-server/dev.ts"], {
    cwd: repoRoot, env: { ...process.env, PORT: String(port), MCP_LOG: "" }, stdio: ["ignore", "pipe", "pipe"],
  });
  let buf = "";
  child.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.startsWith("{")) { try { serverLog.push(JSON.parse(line)); } catch { /* ignore */ } } } });
  child.stderr.on("data", () => {});
  URL_ = `http://127.0.0.1:${port}/mcp`;
  for (let i = 0; i < 100; i++) { try { await fetch(URL_, { method: "OPTIONS" }); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
}
const stopChild = () => { try { child?.kill("SIGTERM"); } catch { /* ignore */ } };
process.on("exit", stopChild);

// ---------------------------------------------------------------- client
let rpcId = 0;
async function call(name, args, ip) {
  const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": "load-test/1.0" };
  if (ip) headers["x-forwarded-for"] = ip;
  const t0 = performance.now();
  let status = 0, kind = "ok", bodyErr = null, retryAfter = null;
  try {
    const res = await fetch(URL_, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name, arguments: args } }), signal: AbortSignal.timeout(30000) });
    status = res.status; retryAfter = res.headers.get("retry-after");
    const text = await res.text();
    const line = text.split("\n").find((l) => l.startsWith("data: "));
    const body = line ? JSON.parse(line.slice(6)) : text ? JSON.parse(text) : null;
    if (status === 429) kind = "rate_limited";
    else if (status >= 500) kind = "http_5xx";
    else if (status >= 400) kind = "http_4xx";
    else if (body?.error) { kind = "rpc_error"; bodyErr = body.error.message; }
    else if (body?.result?.isError) { kind = "tool_error"; bodyErr = body.result.content?.[0]?.text?.slice(0, 120); }
  } catch (e) { kind = e.name === "TimeoutError" ? "timeout" : "network"; bodyErr = String(e.message ?? e).slice(0, 120); }
  return { ms: performance.now() - t0, status, kind, bodyErr, retryAfter, name };
}

// ---------------------------------------------------------------- warm-up: harvest slugs
const STATES = ["TX", "CA", "NY", "FL", "IL", "PA", "OH", "GA", "NC", "MI", "WA", "MA", "AZ", "CO", "WI", "MN", "TN", "VA", "NJ", "MO"];
const ZIPS = ["78701", "77030", "10001", "90001", "60601", "02115", "98101", "85004", "30303", "33101", "19104", "44106"];
const CITIES = [["Houston", "TX"], ["Austin", "TX"], ["Chicago", "IL"], ["Boston", "MA"], ["Seattle", "WA"], ["Phoenix", "AZ"], ["Atlanta", "GA"], ["Denver", "CO"]];
const NAMES = ["mayo", "kaiser", "memorial", "children's", "veterans", "st. luke", "hospice", "community health", "methodist", "baptist", "clinic", "banner"];
const CATS = ["hospital", "clinic", "community_health_center", "free_clinic", "hospice", "ems"];
const STAT = ["accepting", "opening_soon", "rolling"];
const PROGS = ["general_volunteer", "student_volunteer", "teen_volunteer", "shadowing"];

const slugs = [];
async function harvest() {
  for (const st of ["TX", "CA", "NY", "FL", "WI", "OH"]) {
    const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-forwarded-for": "10.255.0.1" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name: "search_opportunities", arguments: { state: st, limit: 25, statuses: ["accepting", "opening_soon", "rolling", "closed"] } } }) });
    const text = await r.text();
    const line = text.split("\n").find((l) => l.startsWith("data: "));
    try { for (const x of JSON.parse(line.slice(6)).result.structuredContent.results) slugs.push(x.slug); } catch { /* ignore */ }
  }
}
await harvest();
if (!slugs.length) { console.error("warm-up found no slugs; is the server reachable and configured (SUPABASE_URL/VITE_SUPABASE_URL)?"); stopChild(); process.exit(2); }
serverLog.length = 0;   // warm-up calls do not count

// ---------------------------------------------------------------- workload: a fixed pool of distinct argument sets per tool, sampled with skew
const searchPool = [];
for (const st of STATES) searchPool.push({ state: st });
for (const st of STATES.slice(0, 10)) searchPool.push({ state: st, categories: [pick(CATS)] }, { state: st, statuses: [pick(STAT)] }, { state: st, programs: [pick(PROGS)], limit: 25 });
for (const z of ZIPS) searchPool.push({ zip: z, radius_miles: 25 }, { zip: z, radius_miles: 50, categories: ["hospital"] });
for (const [c, st] of CITIES) searchPool.push({ city: c, state: st }, { city: c, state: st, statuses: ["accepting", "opening_soon"] });
for (const n of NAMES) searchPool.push({ query: n }, { query: n, state: pick(STATES) });
searchPool.push({ state: "TX", cursor: "eyJvIjoxMH0", limit: 10 }, { state: "CA", max_min_age: 16 });
const upcomingPool = [{}, ...STATES.slice(0, 12).map((state) => ({ state })), { categories: ["hospital"] }, { state: "TX", categories: ["hospital", "clinic"], limit: 25 }];
const statsPool = [{}, ...STATES.slice(0, 15).map((state) => ({ state }))];
// A trickle of invalid / hostile input, to see that error paths stay cheap and clean.
const badPool = [
  ["search_opportunities", {}], ["search_opportunities", { zip: "1234" }], ["search_opportunities", { state: "ZZ" }],
  ["search_opportunities", { state: "TX", limit: 9999 }], ["search_opportunities", { query: "x".repeat(500) }],
  ["get_opportunity", { slug: "No Such/../Slug" }],
  ["get_opportunity", { slug: "definitely-not-a-real-facility-slug" }], ["list_upcoming_openings", { from: "2026-01-01", to: "2030-01-01" }],
];

function nextJob() {
  const r = rnd();
  if (r < 0.03) { const [name, args] = pick(badPool); return { name, args, bad: true }; }
  if (r < 0.50) return { name: "search_opportunities", args: searchPool[zipf(searchPool.length)] };
  if (r < 0.75) return { name: "get_opportunity", args: { slug: slugs[zipf(slugs.length)] } };
  if (r < 0.90) return { name: "list_upcoming_openings", args: upcomingPool[zipf(upcomingPool.length)] };
  return { name: "get_directory_stats", args: statsPool[zipf(statsPool.length)] };
}
// Benign-but-odd input that must be handled as an ordinary search (SQL metacharacters are just text): counted as a valid call.
searchPool.push({ query: "'; select 1;--", state: "TX" }, { query: "%_\\ \"quoted\"", state: "CA" });
const jobs = Array.from({ length: CALLS }, nextJob);

// ---------------------------------------------------------------- run
const results = [];
let cursor = 0;
const t0 = performance.now();
await Promise.all(Array.from({ length: CLIENTS }, async (_, w) => {
  for (;;) {
    const i = cursor++;
    if (i >= jobs.length) return;
    const j = jobs[i];
    // one distinct "user" per call, so the per-IP limiter (120/min/IP) does not mask backend behaviour
    const ip = SPOOF ? `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}` : undefined;
    const r = await call(j.name, j.args, ip);
    results.push({ ...r, bad: !!j.bad });
  }
}));
const wallS = (performance.now() - t0) / 1000;

// ---------------------------------------------------------------- stats
const pct = (arr, p) => { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y); return +a[Math.min(a.length - 1, Math.ceil((p / 100) * a.length) - 1)].toFixed(1); };
const lat = (rs) => ({ n: rs.length, p50: pct(rs.map((r) => r.ms), 50), p95: pct(rs.map((r) => r.ms), 95), p99: pct(rs.map((r) => r.ms), 99), max: pct(rs.map((r) => r.ms), 100) });
const good = results.filter((r) => !r.bad);
const byKind = {};
for (const r of results) byKind[r.kind] = (byKind[r.kind] ?? 0) + 1;
const goodErrors = good.filter((r) => r.kind !== "ok" && r.kind !== "tool_error");   // tool_error on a valid call = unexpected
const unexpectedToolErrors = good.filter((r) => r.kind === "tool_error");
const badNotRejected = results.filter((r) => r.bad && r.kind === "ok");
const perTool = {};
for (const name of ["search_opportunities", "get_opportunity", "list_upcoming_openings", "get_directory_stats"]) perTool[name] = lat(good.filter((r) => r.name === name));

let cache = null;
if (serverLog.length) {
  const calls = serverLog.filter((l) => l.event === "mcp_tool_call");
  const hit = calls.filter((l) => l.cache_hit), miss = calls.filter((l) => !l.cache_hit && !l.error_code);
  cache = {
    logged_calls: calls.length,
    cache_hit_rate_pct: calls.length ? +(100 * hit.length / calls.length).toFixed(1) : null,
    hit_rate_of_cacheable_pct: hit.length + miss.length ? +(100 * hit.length / (hit.length + miss.length)).toFixed(1) : null,
    server_latency_hit_ms: { p50: pct(hit.map((l) => l.latency_ms), 50), p95: pct(hit.map((l) => l.latency_ms), 95) },
    server_latency_miss_ms: { p50: pct(miss.map((l) => l.latency_ms), 50), p95: pct(miss.map((l) => l.latency_ms), 95), p99: pct(miss.map((l) => l.latency_ms), 99) },
    per_tool_miss_latency_ms: Object.fromEntries(["search_opportunities", "get_opportunity", "list_upcoming_openings", "get_directory_stats"].map((n) => {
      const m = miss.filter((l) => l.tool === n);
      return [n, { misses: m.length, hits: hit.filter((l) => l.tool === n).length, p50: pct(m.map((l) => l.latency_ms), 50), p95: pct(m.map((l) => l.latency_ms), 95), max: pct(m.map((l) => l.latency_ms), 100) }];
    })),
    zero_results: calls.filter((l) => l.zero_results).length,
    error_codes: calls.reduce((m, l) => (l.error_code ? ((m[l.error_code] = (m[l.error_code] ?? 0) + 1), m) : m), {}),
  };
}

// ---------------------------------------------------------------- optional: single-IP limiter check
let limiter = null;
if (flag("limiter-check")) {
  const rs = [];
  for (let i = 0; i < 200; i++) rs.push(await call("get_directory_stats", {}, "198.51.100.77"));
  const firstBlocked = rs.findIndex((r) => r.status === 429);
  limiter = { sent: rs.length, ok: rs.filter((r) => r.status === 200).length, blocked_429: rs.filter((r) => r.status === 429).length, first_429_at_request: firstBlocked >= 0 ? firstBlocked + 1 : null, retry_after: rs.find((r) => r.status === 429)?.retryAfter ?? null };
}

const report = {
  target: child ? "spawned dev server (tsx mcp/directory-server/dev.ts)" : URL_,
  clients: CLIENTS, calls: CALLS, spoofed_client_ips: SPOOF, seed: SEED,
  wall_seconds: +wallS.toFixed(1), throughput_calls_per_s: +(CALLS / wallS).toFixed(1),
  latency_ms_client_side: lat(good), per_tool: perTool, outcomes: byKind,
  error_rate_valid_calls_pct: +(100 * (goodErrors.length + unexpectedToolErrors.length) / Math.max(1, good.length)).toFixed(2),   // valid calls that did not succeed (429, 5xx, timeout, 'unavailable')
  unexpected_tool_errors: unexpectedToolErrors.length,
  unexpected_tool_error_samples: [...new Set(unexpectedToolErrors.map((r) => r.bodyErr))].slice(0, 5),
  hostile_or_invalid_calls: results.filter((r) => r.bad).length, hostile_not_rejected: badNotRejected.length,
  non_ok_samples: [...new Set(goodErrors.map((r) => `${r.kind} ${r.status} ${r.bodyErr ?? ""}`))].slice(0, 5),
  cache, limiter,
};
console.log(JSON.stringify(report, null, 2));
if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 2));
stopChild();
process.exit(0);
