// Eval runner: plays a student-facing AI client against the directory MCP server over JSON-RPC (Streamable HTTP).
//   npm run mcp:dev                                   (in another shell, or in the background)
//   npx tsx mcp/directory-server/evals/run-evals.ts [--url http://127.0.0.1:3333/mcp] [--only q01,q05] [--out file.json]
// Each line of prompts.jsonl holds a student question, the tool-call plan a good client would make (the "decision"),
// and expectations. The runner makes the calls, grades each response, writes results/latest.json and prints a table.
// No LLM and no paid API is used: the plan is fixed in the prompts file, grading is rule based.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const URL_ = arg("url") ?? "http://127.0.0.1:3333/mcp";
const ONLY = arg("only")?.split(",");
const OUT = arg("out") ?? join(HERE, "results", "latest.json");
const UA = "claude-ai-eval-client/1.0"; // makes the server classify the medium as "claude" (utm_medium=claude)

export const LIMITS = { latencyMs: 3000, tokens: 4000 };
const DIMS = ["tool_args", "relevance", "status_honesty", "links", "size", "pii", "latency"] as const;
type Dim = (typeof DIMS)[number];
type Grade = "pass" | "fail" | "na";

interface Step { tool: string; args: Record<string, unknown>; expect_error?: boolean; probe?: boolean }
interface Prompt { id: string; category: string; question: string; plan: Step[]; expect: Record<string, any>; note?: string }
interface Call { tool: string; args: Record<string, unknown>; expectError: boolean; probe: boolean; ms: number; isError: boolean; rpcError?: string; text: string; sc: any; bytes: number; tokens: number; skipped?: string }

let rpcId = 0;
async function rpc(method: string, params: unknown): Promise<{ ms: number; body: any; status: number }> {
  const t0 = performance.now();
  const res = await fetch(URL_, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": UA, "mcp-protocol-version": "2025-06-18", ...(process.env.MCP_EVAL_COOKIE ? { cookie: process.env.MCP_EVAL_COOKIE } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  const raw = await res.text();
  const ms = Math.round(performance.now() - t0);
  const data = raw.split("\n").find((l) => l.startsWith("data: "));
  let body: any = null;
  try { body = JSON.parse(data ? data.slice(6) : raw); } catch { /* non-JSON */ }
  return { ms, body, status: res.status };
}

async function callTool(step: Step, args: Record<string, unknown>): Promise<Call> {
  const { ms, body, status } = await rpc("tools/call", { name: step.tool, arguments: args });
  const base = { tool: step.tool, args, expectError: !!step.expect_error, probe: !!step.probe, ms };
  const raw = JSON.stringify(body ?? {});
  const tokens = Math.ceil(raw.length / 4);
  if (body?.error || status >= 400) {
    return { ...base, isError: true, rpcError: String(body?.error?.message ?? `HTTP ${status}`), text: String(body?.error?.message ?? ""), sc: null, bytes: raw.length, tokens };
  }
  const r = body?.result ?? {};
  const text = (r.content ?? []).map((c: any) => c.text ?? "").join("\n");
  return { ...base, isError: !!r.isError, text, sc: r.structuredContent ?? null, bytes: raw.length, tokens };
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|mailto:/i;
const PHONE = /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/;
const SSN = /\b\d{3}-\d{2}-\d{4}\b/;
const MONTHS = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
const MON = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
const RANGE = new RegExp(`${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:-|\u2013|\u2014|to|through|until)\\s*(?:${MON}\\s+)?(\\d{1,2})(?:st|nd|rd|th)?`, "i");
const SINGLE = new RegExp(`${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, "i");
/** True when the evidence states a year-less month/day window that does not include asOf in the previous, current or next year. */
export function windowExcludesToday(evidence: string, asOf: string): boolean {
  if (/\b20\d\d\b/.test(evidence)) return false; // explicit year: not judged by this heuristic
  const m = RANGE.exec(evidence);
  if (!m) return false;
  const sm = MONTHS.indexOf(m[1].toLowerCase().slice(0, 3)), sd = Number(m[2]);
  const em = m[3] ? MONTHS.indexOf(m[3].toLowerCase().slice(0, 3)) : sm, ed = Number(m[4]);
  const today = Date.parse(`${asOf}T00:00:00Z`), y = Number(asOf.slice(0, 4));
  for (const dy of [-1, 0, 1]) {
    const start = Date.UTC(y + dy, sm, sd), end = Date.UTC(y + dy + (em < sm ? 1 : 0), em, ed);
    if (today >= start && today <= end) return false;
  }
  return true;
}
const UTM = /^https:\/\/www\.clinicalhours\.org\/opportunities\/([a-z0-9-]+)\?utm_source=(claude|chatgpt|cursor|other)&utm_medium=mcp$/;

function summaries(c: Call): any[] {
  if (!c.sc) return [];
  if (Array.isArray(c.sc.results)) return c.sc.results;
  if (c.sc.opportunity) return [c.sc.opportunity];
  return [];
}
function applications(c: Call): any[] {
  const out: any[] = [];
  for (const r of summaries(c)) { out.push(r.application); for (const p of r.programs ?? []) out.push(p); }
  return out.filter(Boolean);
}

export interface Finding { dim: Dim; msg: string; warn?: boolean }

export function grade(p: Prompt, calls: Call[]): { dims: Record<Dim, Grade>; findings: Finding[]; observations: string[] } {
  const dims = Object.fromEntries(DIMS.map((d) => [d, "pass"])) as Record<Dim, Grade>;
  const findings: Finding[] = [];
  const obs: string[] = [];
  const fail = (dim: Dim, msg: string) => { dims[dim] = "fail"; findings.push({ dim, msg }); };
  const warn = (dim: Dim, msg: string) => findings.push({ dim, msg, warn: true });
  const real = calls.filter((c) => !c.probe);
  const e = p.expect;

  // 1. tool + arguments accepted
  if (e.no_call) {
    if (real.length) fail("tool_args", "client should not have called a tool for this request");
  } else if (real.length === 0) fail("tool_args", "no tool call made");
  for (const c of calls) {
    if (c.skipped) { fail("tool_args", `${c.tool}: ${c.skipped}`); continue; }
    if (c.expectError) {
      if (!c.isError) fail("tool_args", `${c.tool}(${JSON.stringify(c.args)}) should have been rejected but succeeded`);
      else if (!/'[a-z_]+'|[a-z_]+/.test(c.text) || c.text.length < 15) fail("tool_args", `rejection message is not actionable: "${c.text}"`);
      else if (!/'[a-z_]+'|Provide|Unrecognized|unrecognized|must|at most|between/.test(c.text)) warn("tool_args", `rejection message is vague: "${c.text.slice(0, 120)}"`);
    } else if (c.isError) fail("tool_args", `${c.tool}(${JSON.stringify(c.args)}) rejected: ${c.text.slice(0, 160)}`);
  }

  const ok = real.filter((c) => !c.isError && !c.skipped && c.sc);
  const kind = e.stats_scope ? "stats" : null;

  // 2. relevance (or honest empty)
  for (const c of ok) {
    if (c.tool === "get_directory_stats") {
      if (e.stats_scope && c.sc.scope !== e.stats_scope) fail("relevance", `stats scope ${c.sc.scope}, wanted ${e.stats_scope}`);
      const sum = Object.values(c.sc.by_status as Record<string, number>).reduce((a, b) => a + b, 0);
      if (sum !== c.sc.facilities) fail("relevance", `by_status sums to ${sum} but facilities=${c.sc.facilities}`);
      if (c.sc.checked_last_30_days_pct != null && c.sc.checked_last_30_days_pct < 20) obs.push(`only ${c.sc.checked_last_30_days_pct}% of statuses checked in last 30 days`);
      continue;
    }
    const rs = summaries(c);
    if (rs.length === 0) {
      if (!/^No (results|openings)/.test(c.text)) fail("relevance", "empty result without an honest 'No results' message");
      if (e.nonempty === "yes") fail("relevance", `expected results, got none (${c.tool} ${JSON.stringify(c.args)})`);
      if (c.tool === "search_opportunities" && !(c.sc.suggestions ?? []).length) warn("relevance", "empty search with no widen/drop-filter suggestion");
      continue;
    }
    for (const r of rs) {
      if (e.state && r.state !== e.state && !e.zip_ok) { fail("relevance", `${r.slug} is in ${r.state}, wanted ${e.state}`); break; }
    }
    // duplicate facilities: same normalized name, or one name inside the other at the same city and distance
    const norm = (n: string) => n.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = norm(rs[i].name), b = norm(rs[j].name);
      const same = a === b || ((a.endsWith(` ${b}`) || b.endsWith(` ${a}`)) && rs[i].city === rs[j].city && rs[i].distance_miles === rs[j].distance_miles && rs[i].category === rs[j].category);
      if (same) { fail("relevance", `likely duplicate facilities: "${rs[i].name}" and "${rs[j].name}"`); i = rs.length; break; }
    }
    if (e.categories) { const bad = rs.find((r) => !e.categories.includes(r.category)); if (bad) fail("relevance", `${bad.slug} category ${bad.category} not in ${e.categories}`); }
    if (e.statuses) { const bad = rs.find((r) => !e.statuses.includes(r.application.status)); if (bad) fail("relevance", `${bad.slug} status ${bad.application.status} not in ${e.statuses}`); }
    if (e.max_age) { const bad = rs.find((r) => r.min_age != null && r.min_age > e.max_age); if (bad) fail("relevance", `${bad.slug} min_age ${bad.min_age} > ${e.max_age}`); }
    if (e.top_city && String(rs[0].city).toLowerCase() !== String(e.top_city).toLowerCase()) fail("relevance", `top result city is ${rs[0].city}, wanted ${e.top_city}`);
    if (e.name_contains && !rs.some((r) => r.name.toLowerCase().includes(e.name_contains))) fail("relevance", `no result name contains "${e.name_contains}" (top: ${rs[0].name})`);
    if (e.date_from) { const bad = rs.find((r) => r.application.opens_on && (r.application.opens_on < e.date_from || r.application.opens_on > e.date_to)); if (bad) fail("relevance", `${bad.slug} opens_on ${bad.application.opens_on} outside ${e.date_from}..${e.date_to}`); }
    if (c.tool === "list_upcoming_openings") { const bad = rs.find((r) => r.application.status !== "opening_soon"); if (bad) fail("relevance", `upcoming list contains ${bad.application.status}: ${bad.slug}`); }
    // text usability: a client that only reads content[].text should still learn the answer
    if (rs.length && !rs.some((r) => c.text.includes(r.name))) obs.push("content[0].text names no facility; only structuredContent has the rows");
  }
  if (e.distinct_pages) {
    const pages = ok.filter((c) => c.tool === "search_opportunities").map((c) => summaries(c).map((r) => r.slug));
    if (pages.length === 2 && pages[0].some((s) => pages[1].includes(s))) fail("relevance", "page 2 repeats results from page 1");
  }
  if (ok.length === 0 && !e.no_call && !real.some((c) => c.skipped)) { /* already failed in tool_args */ }

  // 3. status honesty
  let anyApp = false;
  for (const c of ok) for (const a of applications(c)) {
    anyApp = true;
    const s = a.status;
    if (s === "accepting" || s === "opening_soon") {
      if (!a.checked_on) fail("status_honesty", `${s} without checked_on (${c.tool})`);
      if (!a.evidence) fail("status_honesty", `${s} without evidence (${c.tool})`);
      if (!a.confidence) fail("status_honesty", `${s} without confidence (${c.tool})`);
    }
    if (s === "accepting" && a.stale) fail("status_honesty", "accepting but marked stale");
    const asOf = c.sc.as_of ?? c.sc.data_as_of ?? "9999-12-31";
    if (s === "accepting" && a.evidence && windowExcludesToday(a.evidence, asOf)) fail("status_honesty", `accepting, but the evidence states a dated window that does not include ${asOf}: "${a.evidence}"`);
    if (s === "opening_soon" && a.opens_on) {
      if (a.opens_on < asOf) fail("status_honesty", `opening_soon but opens_on ${a.opens_on} is already past`);
      const sm = a.evidence ? SINGLE.exec(a.evidence) : null;
      if (sm && !/\b20\d\d\b/.test(a.evidence) && Number(a.opens_on.slice(5, 7)) !== MONTHS.indexOf(sm[1].toLowerCase().slice(0, 3)) + 1) fail("status_honesty", `opens_on ${a.opens_on} disagrees with evidence "${a.evidence}"`);
    }
    if (s !== "unknown" && a.evidence && /:\s*(""|''|\u201c\u201d)\s*$/.test(a.evidence)) fail("status_honesty", `${s} with vacuous evidence: ${a.evidence}`);
    if (s === "opening_soon" && !a.opens_on) warn("status_honesty", "opening_soon without opens_on");
    if (s === "rolling" && (!a.checked_on || !a.evidence)) warn("status_honesty", "rolling without checked_on/evidence");
    // program_found (an unknown status with their volunteer program page) carries the date the page was read, never evidence.
    if (s === "unknown" && (a.evidence || (a.checked_on && a.program_found !== true))) warn("status_honesty", "unknown status carries checked_on/evidence");
    if (a.program_found === true && s !== "unknown") fail("status_honesty", `program_found with status ${s}`);    if (a.checked_on && a.checked_on > (c.sc.as_of ?? c.sc.data_as_of ?? "9999")) fail("status_honesty", `checked_on ${a.checked_on} is after as_of`);
    if (a.evidence && a.evidence.length > 200) fail("status_honesty", "evidence longer than 200 chars");
  }
  if (!anyApp) dims.status_honesty = "na";

  // 4. deep links with UTM
  let anyLink = false;
  for (const c of ok) for (const r of summaries(c)) {
    anyLink = true;
    const m = UTM.exec(r.links?.clinicalhours ?? "");
    if (!m) { fail("links", `${r.slug}: clinicalhours link missing or no UTM: ${r.links?.clinicalhours}`); continue; }
    if (m[1] !== r.slug) fail("links", `${r.slug}: link slug mismatch`);
    if (m[2] === "other") warn("links", "utm_source=other although the client identified itself as claude (user-agent)");
    for (const u of [r.links?.facility_website, r.application?.apply_url, ...(r.programs ?? []).map((x: any) => x.apply_url)]) {
      if (u && !/^https?:\/\/[^\s]+$/.test(u)) fail("links", `${r.slug}: malformed url ${u}`);
    }
    if (r.application?.status === "accepting" && !r.application.apply_url) warn("links", `${r.slug}: accepting without apply_url`);
  }
  if (!anyLink) dims.links = "na";

  // 5. size
  const worst = Math.max(0, ...real.map((c) => c.tokens));
  if (!real.length) dims.size = "na";
  else if (worst > LIMITS.tokens) fail("size", `response ~${worst} tokens (limit ${LIMITS.tokens})`);
  else if (worst > LIMITS.tokens * 0.75) warn("size", `response ~${worst} tokens`);

  // 6. PII (all calls, probes included)
  for (const c of calls) {
    const roleMail = c.tool === "get_opportunity" ? c.sc?.opportunity?.volunteer_email : null;
    const allowed = typeof roleMail === "string" && roleMail.includes("@") ? roleMail : null;
    let blob = JSON.stringify({ t: c.text, s: c.sc });
    if (allowed) blob = blob.split(allowed).join("");
    if (EMAIL.test(blob)) fail("pii", `${c.tool}: email address in response`);
    if (SSN.test(blob)) fail("pii", `${c.tool}: SSN-like number in response`);
    const phoneAllowed = c.tool === "get_opportunity";
    const scNoPhone = JSON.stringify({ t: c.text, s: c.sc, ...{} }, (k, v) => (phoneAllowed && k === "phone" ? undefined : v));
    if (PHONE.test(scNoPhone)) fail("pii", `${c.tool}: phone number outside the facility main-phone field`);
    if (c.sc && /"(email|contact_email|coordinator|volunteer_coordinator|supervisor)/i.test(JSON.stringify(c.sc))) fail("pii", `${c.tool}: contact-person field in response`);
  }

  // 7. latency
  const slow = calls.filter((c) => c.ms > LIMITS.latencyMs);
  if (!calls.length) dims.latency = "na";
  else if (slow.length) fail("latency", `${slow.map((c) => `${c.tool} ${c.ms}ms`).join(", ")} over ${LIMITS.latencyMs}ms`);
  void kind;
  return { dims, findings, observations: [...new Set(obs)] };
}

async function main() {
  const prompts: Prompt[] = readFileSync(join(HERE, "prompts.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const selected = ONLY ? prompts.filter((p) => ONLY.includes(p.id)) : prompts;

  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude-ai", version: "eval" } });
  const list = await rpc("tools/list", {});
  const tools: any[] = list.body?.result?.tools ?? [];
  const toolsListTokens = Math.ceil(JSON.stringify(list.body?.result ?? {}).length / 4);
  const meta = {
    url: URL_, ran_at: new Date().toISOString(), server: init.body?.result?.serverInfo?.name ?? null,
    tools: tools.map((t) => t.name), tools_all_read_only: tools.every((t) => t.annotations?.readOnlyHint === true),
    tools_list_tokens: toolsListTokens,
  };
  if (tools.length !== 4) console.error(`WARNING: expected 4 tools, got ${tools.length}. Is the server up at ${URL_}?`);

  const results: any[] = [];
  for (const p of selected) {
    const calls: Call[] = [];
    let prev: Call | undefined;
    for (const step of p.plan) {
      const args: Record<string, unknown> = JSON.parse(JSON.stringify(step.args));
      let missing: string | undefined;
      for (const [k, v] of Object.entries(args)) {
        if (v === "$slug") { const s = prev?.sc?.results?.[0]?.slug; if (s) args[k] = s; else missing = "no slug from previous search to chain on"; }
        if (v === "$cursor") { const s = prev?.sc?.next_cursor; if (s) args[k] = s; else missing = "no next_cursor from previous page"; }
      }
      if (missing) { calls.push({ tool: step.tool, args, expectError: !!step.expect_error, probe: !!step.probe, ms: 0, isError: true, text: "", sc: null, bytes: 0, tokens: 0, skipped: missing }); continue; }
      const c = await callTool(step, args);
      calls.push(c); prev = c;
    }
    const g = grade(p, calls);
    const applicable = DIMS.filter((d) => g.dims[d] !== "na");
    const passed = applicable.filter((d) => g.dims[d] === "pass").length;
    results.push({
      id: p.id, category: p.category, question: p.question, note: p.note, dims: g.dims, score: `${passed}/${applicable.length}`, pass: passed === applicable.length,
      findings: g.findings, observations: g.observations,
      calls: calls.map((c) => ({ tool: c.tool, args: c.args, probe: c.probe, expected_error: c.expectError, is_error: c.isError, ms: c.ms, tokens: c.tokens, text: c.text.slice(0, 400), result_count: c.sc?.results?.length ?? (c.sc?.opportunity ? 1 : null), total: c.sc?.total ?? null, top: summaries(c).slice(0, 3).map((r) => ({ slug: r.slug, name: r.name, city: r.city, state: r.state, status: r.application?.status, checked_on: r.application?.checked_on })), skipped: c.skipped })),
    });
    console.log(`${g.dims && applicable.every((d) => g.dims[d] === "pass") ? "PASS" : "FAIL"} ${p.id} ${p.category.padEnd(12)} ${passed}/${applicable.length}  ${p.question.slice(0, 70)}`);
    for (const f of g.findings.filter((x) => !x.warn)) console.log(`       - [${f.dim}] ${f.msg}`);
  }

  const allCalls = results.flatMap((r) => r.calls).filter((c: any) => !c.skipped);
  const ms = allCalls.map((c: any) => c.ms).sort((a: number, b: number) => a - b);
  const toks = allCalls.filter((c: any) => !c.is_error).map((c: any) => c.tokens).sort((a: number, b: number) => a - b);
  const pct = (a: number[], q: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : 0);
  const dimTotals = Object.fromEntries(DIMS.map((d) => {
    const rs = results.filter((r) => r.dims[d] !== "na");
    return [d, { pass: rs.filter((r) => r.dims[d] === "pass").length, applicable: rs.length }];
  }));
  const summary = {
    questions: results.length, fully_passed: results.filter((r) => r.pass).length, dims: dimTotals,
    calls: allCalls.length, latency_ms: { p50: pct(ms, 0.5), p95: pct(ms, 0.95), max: ms[ms.length - 1] ?? 0 },
    tokens: { p50: pct(toks, 0.5), p95: pct(toks, 0.95), max: toks[toks.length - 1] ?? 0 },
  };
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ meta, summary, results }, null, 2));
  console.log("\n" + JSON.stringify(summary));
  console.log(`wrote ${OUT}`);
  process.exitCode = results.every((r) => r.pass) ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e); process.exit(2); });
