/**
 * Golden-set builder (spec 2.2). Run with tsx from the repo root.
 *
 *   CH_BOT_CONTACT=<contact email> npx tsx crawler/scripts/build-golden.ts fetch [target]
 *   npx tsx crawler/scripts/build-golden.ts snippets <from> <to>   # print labelling snippets
 *   npx tsx crawler/scripts/build-golden.ts build                  # merge labels -> labels.jsonl + validate
 *
 * Inputs (gitignored): .data-src/golden/candidates.json (public.opportunities sample).
 * Outputs: crawler/fixtures/golden/pages/<id>.html.gz (gitignored), .data-src/golden/fetch-log.jsonl.
 * Politeness: UA with contact from env, robots.txt honoured, >=1.1 s gap per host, global concurrency <= 8.
 * Saved third-party HTML is never committed.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import * as cheerio from "cheerio";
import robotsParser from "robots-parser";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SRC = path.join(ROOT, ".data-src/golden");
const GOLD = path.join(ROOT, "crawler/fixtures/golden");
const PAGES = path.join(GOLD, "pages");
const CONTACT = process.env.CH_BOT_CONTACT;
const UA = `ClinicalHoursBot/1.0 (+https://www.clinicalhours.org/bot; ${CONTACT})`;
const GAP_MS = 1100;
const CONCURRENCY = 8;
const MAX_BYTES = 2 * 1024 * 1024;
const PATHS = ["/volunteer", "/volunteers", "/volunteering", "/volunteer-services", "/volunteer-opportunities", "/about/volunteer", "/about-us/volunteer", "/careers/volunteer", "/get-involved/volunteer", "/community/volunteer", "/student-programs", "/job-shadowing"];
const KW = /volunteer|shadow|student|junior|teen|summer|youth/i;

type Cand = { id: string; name: string; category: string; stratum: string; tags: string[]; state_code: string; system_key: string; website: string; website_host: string };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- politeness primitives ----
const hostChain = new Map<string, Promise<void>>();
const hostLast = new Map<string, number>();
function throttle<T>(host: string, fn: () => Promise<T>): Promise<T> {
  const prev = hostChain.get(host) ?? Promise.resolve();
  const run = prev.then(async () => {
    const wait = (hostLast.get(host) ?? 0) + GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    try { return await fn(); } finally { hostLast.set(host, Date.now()); }
  });
  hostChain.set(host, run.then(() => undefined, () => undefined));
  return run;
}
let active = 0;
const waiters: (() => void)[] = [];
async function globalSlot<T>(fn: () => Promise<T>): Promise<T> {
  while (active >= CONCURRENCY) await new Promise<void>((r) => waiters.push(r));
  active++;
  try { return await fn(); } finally { active--; waiters.shift()?.(); }
}

type Resp = { status: number; url: string; html: string; ctype: string; err?: string };
async function get(url: string, hops = 0, tries = 0): Promise<Resp> {
  let u: URL;
  try { u = new URL(url); } catch { return { status: 0, url, html: "", ctype: "", err: "badurl" }; }
  if (!/^https?:$/.test(u.protocol)) return { status: 0, url, html: "", ctype: "", err: "scheme" };
  try {
    const res = await throttle(u.host, () => globalSlot(() => fetch(u.href, { redirect: "manual", headers: { "user-agent": UA, accept: "text/html,*/*;q=0.5" }, signal: AbortSignal.timeout(10000) })));
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get("location");
      await res.body?.cancel();
      if (!loc || hops >= 5) return { status: res.status, url: u.href, html: "", ctype: "", err: "redirects" };
      return get(new URL(loc, u).href, hops + 1);
    }
    const ctype = res.headers.get("content-type") ?? "";
    const chunks: Buffer[] = [];
    let n = 0;
    if (res.body) {
      for await (const c of res.body as any) {
        n += c.length;
        chunks.push(Buffer.from(c));
        if (n > MAX_BYTES) { await res.body.cancel(); break; }
      }
    }
    return { status: res.status, url: u.href, html: Buffer.concat(chunks).toString("utf8"), ctype };
  } catch (e: any) {
    const code = String(e?.cause?.code ?? e?.name ?? e).slice(0, 60);
    if (tries < 2 && /ENOTFOUND|EAI_AGAIN/.test(code)) { await sleep(1500); return get(url, hops, tries + 1); }
    return { status: 0, url: u.href, html: "", ctype: "", err: code };
  }
}

const robotsCache = new Map<string, Promise<ReturnType<typeof robotsParser> | null>>();
function robotsFor(origin: string) {
  if (!robotsCache.has(origin)) {
    robotsCache.set(origin, (async () => {
      const r = await get(origin + "/robots.txt");
      if (r.status !== 200 || !/user-agent|disallow/i.test(r.html)) return null; // none / unreadable => allowed
      return robotsParser(origin + "/robots.txt", r.html);
    })());
  }
  return robotsCache.get(origin)!;
}
async function allowed(url: string) {
  const u = new URL(url);
  const rp = await robotsFor(u.origin);
  return !rp || rp.isAllowed(url, "ClinicalHoursBot") !== false;
}

export function mainText(html: string) {
  const $ = cheerio.load(html);
  $("script,style,noscript,nav,header,footer,aside,form,svg,[role=navigation],[aria-hidden=true]").remove();
  return $("body").text().replace(/\s+/g, " ").trim();
}
const isBlockPage = (r: Resp) => ([401, 403, 429, 503].includes(r.status) || r.status === 200 && /captcha|access denied|attention required|just a moment|incapsula|request unsuccessful|been blocked/i.test(r.html.slice(0, 4000)) && mainText(r.html).length < 800) && r.html.length > 50;

function anchors(html: string, base: string) {
  const $ = cheerio.load(html);
  const out: { href: string; text: string }[] = [];
  $("a[href]").each((_, a) => {
    const href = $(a).attr("href")!;
    const text = $(a).text().replace(/\s+/g, " ").trim().slice(0, 120);
    try { out.push({ href: new URL(href, base).href.split("#")[0], text }); } catch {}
  });
  return out;
}
const STUDENT = /student|teen|junior|summer|shadow|youth|intern|pre-?health|premed|high school/i;
function pickLinks(as: { href: string; text: string }[], host: string) {
  const sameish = (h: string) => { try { return new URL(h).host.replace(/^www\./, "").endsWith(host.replace(/^www\./, "")); } catch { return false; } };
  const cand = as.filter((a) => sameish(a.href) && !/\.(pdf|jpg|png|docx?)($|\?)/i.test(a.href) && (/volunteer|shadow|junior|teen|student program|summer/i.test(a.text) || /volunteer|shadow|junior-?volunteer|teen|student-program/i.test(a.href)));
  const uniq = [...new Map(cand.map((a) => [a.href, a])).values()];
  const student = uniq.filter((a) => STUDENT.test(a.text + " " + a.href));
  const general = uniq.filter((a) => !STUDENT.test(a.text + " " + a.href) && /volunteer/i.test(a.text + a.href));
  return { student: student.slice(0, 2), general: general.slice(0, 2) };
}

async function sitemapLinks(origin: string, host: string) {
  const r = await get(origin + "/sitemap.xml");
  if (r.status !== 200) return [];
  const urls = [...r.html.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
  return urls.filter((u) => /volunteer|shadow|junior|teen|student-program/i.test(u) && !/\.xml($|\?)/.test(u) && u.includes(host.replace(/^www\./, ""))).slice(0, 3);
}

type Found = { url: string; resp: Resp; via: string };
async function tryPage(url: string, via: string): Promise<Found | null> {
  if (!(await allowed(url))) return null;
  if (/\/(blog|news|events?|donat|press|stories|story|treatment|conditions?)\b|how-to-donate|\/(20\d\d)\//i.test(new URL(url).pathname)) return null;
  const r = await get(url);
  if (r.status !== 200 || !/html/i.test(r.ctype || "html")) return null;
  const t = mainText(r.html);
  if (t.length < 400) return null;
  const $ = cheerio.load(r.html);
  const topic = new URL(r.url).pathname + " " + $("title").text() + " " + $("h1").text();
  if (!/\b(volunteer|volunteers|volunteering|shadow|shadowing|junior|student|students|teen|teens|summer|intern|internship|youth)\b/i.test(topic) && !/volunteer|shadow/i.test(topic)) return null;
  if (!/\b(volunteer|shadow)/i.test(t)) return null;
  return { url: r.url, resp: r, via };
}

async function findPage(c: Cand): Promise<{ found?: Found; blocked?: Resp; note: string }> {
  let origin: string;
  try { origin = new URL(c.website).origin; } catch { return { note: "bad-website" }; }
  const hash = parseInt(crypto.createHash("md5").update(c.id).digest("hex").slice(0, 4), 16);
  const wantStudent = hash % 2 === 0;
  if (!(await allowed(origin + "/"))) return { note: "robots-disallow-root" };
  const home = await get(origin + "/");
  if (isBlockPage(home)) return { blocked: home, note: `blocked-home-${home.status}` };
  if (home.status !== 200) return { note: `home-${home.status}${home.err ? ":" + home.err : ""}` };
  const hostOfHome = new URL(home.url).host;
  const { student, general } = pickLinks(anchors(home.html, home.url), hostOfHome);
  const order = wantStudent ? [...student, ...general] : [...general, ...student];
  for (const a of order.slice(0, 3)) {
    const f = await tryPage(a.href, "homepage_anchor");
    if (f) return { found: f, note: "ok" };
  }
  const homeOrigin = new URL(home.url).origin;
  for (const p of PATHS.slice(0, wantStudent ? 8 : 7)) {
    const f = await tryPage(homeOrigin + p, "path_probe");
    if (f) return { found: f, note: "ok" };
  }
  for (const u of await sitemapLinks(homeOrigin, hostOfHome)) {
    const f = await tryPage(u, "sitemap");
    if (f) return { found: f, note: "ok" };
  }
  return { note: "no-page" };
}

async function cmdFetch(target: number) {
  if (!CONTACT) throw new Error("set CH_BOT_CONTACT (bot contact email) in the environment");
  fs.mkdirSync(PAGES, { recursive: true });
  const logPath = path.join(SRC, "fetch-log.jsonl");
  const done = new Set<string>(fs.existsSync(logPath) ? fs.readFileSync(logPath, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).id) : []);
  const cands: Cand[] = JSON.parse(fs.readFileSync(path.join(SRC, "candidates.json"), "utf8"));
  // interleave strata, deterministic
  const byS = new Map<string, Cand[]>();
  for (const c of cands) byS.set(c.stratum, [...(byS.get(c.stratum) ?? []), c]);
  const order: Cand[] = [];
  for (let i = 0; order.length < cands.length; i++) for (const [, l] of byS) if (l[i]) order.push(l[i]);
  const queue = order.filter((c) => !done.has(c.id));
  let saved = [...done].length ? fs.readFileSync(logPath, "utf8").split("\n").filter(Boolean).filter((l) => JSON.parse(l).saved).length : 0;
  let blockedSaved = 0;
  const log = (o: object) => fs.appendFileSync(logPath, JSON.stringify(o) + "\n");
  async function worker() {
    while (saved < target) {
      const c = queue.shift();
      if (!c) return;
      const t0 = Date.now();
      const res = await findPage(c);
      const base = { id: c.id, stratum: c.stratum, host: c.website_host, note: res.note };
      if (res.found) {
        fs.writeFileSync(path.join(PAGES, `${c.id}.html.gz`), zlib.gzipSync(res.found.resp.html));
        saved++;
        log({ ...base, saved: true, url: res.found.url, via: res.found.via, fetched_at: new Date().toISOString(), status: 200 });
      } else if (res.blocked && blockedSaved < 12) {
        blockedSaved++;
        fs.writeFileSync(path.join(PAGES, `${c.id}.html.gz`), zlib.gzipSync(res.blocked.html));
        log({ ...base, saved: true, blocked: true, url: res.blocked.url, via: "homepage_blocked", fetched_at: new Date().toISOString(), status: res.blocked.status });
      } else log({ ...base, saved: false });
      process.stderr.write(`${saved}/${target} ${c.website_host} ${res.note} ${Date.now() - t0}ms\n`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`saved ${saved}`);
}

const keyOf = (id: string) => (id.includes("~") ? id.slice(0, 8) + "s" : id.slice(0, 8));
async function cmdStudent(target: number) {
  if (!CONTACT) throw new Error("set CH_BOT_CONTACT");
  const logPath = path.join(SRC, "fetch-log.jsonl");
  const rows = fs.readFileSync(logPath, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const doneIds = new Set(rows.map((r) => r.id));
  const seenUrl = new Set<string>();
  const base = rows.filter((r) => r.saved && !r.blocked && !r.id.includes("~") && !seenUrl.has(r.url) && seenUrl.add(r.url));
  let got = rows.filter((r) => r.id.includes("~") && r.saved).length;
  const queue = base.filter((r) => !doneIds.has(r.id + "~student"));
  async function worker() {
    while (got < target) {
      const r = queue.shift();
      if (!r) return;
      const html = readPage(r.id);
      const as = anchors(html, r.url).filter((a) => STUDENT.test(a.text + " " + a.href) && /volunteer|shadow|teen|junior|summer|student|youth|intern/i.test(a.text + " " + a.href) && a.href.split("#")[0] !== r.url && !/\.(pdf|docx?|jpg|png)($|\?)/i.test(a.href));
      const same = as.filter((a) => { try { return new URL(a.href).host === new URL(r.url).host; } catch { return false; } });
      let ok = false;
      for (const a of same.slice(0, 2)) {
        const f = await tryPage(a.href, "student_anchor");
        if (f && !seenUrl.has(f.url)) {
          seenUrl.add(f.url);
          fs.writeFileSync(path.join(PAGES, `${r.id}~student.html.gz`), zlib.gzipSync(f.resp.html));
          fs.appendFileSync(logPath, JSON.stringify({ id: r.id + "~student", stratum: r.stratum, host: r.host, note: "ok", saved: true, url: f.url, via: "student_anchor", fetched_at: new Date().toISOString(), status: 200 }) + "\n");
          got++; ok = true;
          break;
        }
      }
      if (!ok) fs.appendFileSync(logPath, JSON.stringify({ id: r.id + "~student", stratum: r.stratum, host: r.host, note: "no-student-page", saved: false }) + "\n");
      process.stderr.write(`student ${got}/${target} ${r.host} ${ok}\n`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`student saved ${got}`);
}

function loadLog() {
  return fs.readFileSync(path.join(SRC, "fetch-log.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.saved);
}
export function readPage(id: string) { return zlib.gunzipSync(fs.readFileSync(path.join(PAGES, `${id}.html.gz`))).toString("utf8"); }

const DATE_RE = /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?(?:,? \d{4})?|\d{1,2}\/\d{1,2}\/\d{2,4}|(?:spring|summer|fall|winter) 20\d\d/gi;
const SIG = /(not (?:currently )?accepting|no longer accepting|currently (?:closed|full)|closed|on hold|paused|suspended|waitlist|wait list|accepting|apply|application|deadline|opens?|reopen|rolling|year[- ]round|ongoing|orientation|must be|years? (?:of age|old)|age[sd]? \d|minimum age|at least \d\d|volgistics|volunteerhub|galaxydigital|betterimpact|signupgenius|forms\.|workday|icims|taleo)/gi;
function snippet(id: string, max = 800) {
  const html = readPage(id);
  const t = mainText(html);
  const sents = t.split(/(?<=[.!?])\s+|\s{2,}/);
  const keep: string[] = [];
  for (const s of sents) {
    SIG.lastIndex = 0; DATE_RE.lastIndex = 0;
    if (s.length < 400 && (SIG.test(s) || DATE_RE.test(s)) && /volunteer|shadow|student|teen|program|appl|intern|orientation|age|waitlist/i.test(s)) keep.push(s.trim());
  }
  const links = anchors(html, "http://x.invalid/").map((a) => a.href.replace("http://x.invalid/", "")).filter((h) => /volgistics|volunteerhub|galaxydigital|getconnected|betterimpact|myimpactpage|samaritan|signupgenius|forms\.gle|docs\.google\.com\/forms|forms\.office|workday|icims|taleo|vsys|ehr|apply|application/i.test(h)).slice(0, 3).map((h) => h.slice(0, 90));
  const dedup = [...new Set(keep)].join(" | ").slice(0, max);
  const title = cheerio.load(html)("title").text().replace(/\s+/g, " ").trim().slice(0, 80);
  const body = t.length < 900 ? t : t.slice(0, 220);
  return { len: t.length, head: title + " :: " + body, sig: t.length < 900 ? "" : dedup, links };
}
function cmdSnippets(from: number, to: number) {
  const rows = loadLog();
  const cands: Cand[] = JSON.parse(fs.readFileSync(path.join(SRC, "candidates.json"), "utf8"));
  const cm = new Map(cands.map((c) => [c.id, c]));
  rows.slice(from, to).forEach((r, i) => {
    const c = cm.get(r.id.split("~")[0])!;
    const s = snippet(r.id);
    console.log(`#${from + i} ${keyOf(r.id)} [${c.stratum}/${c.state_code}] ${c.name} ${r.blocked ? "(BLOCKED " + r.status + ")" : ""}\nURL ${r.url} len=${s.len}\nHEAD ${s.head}\nSIG ${s.sig}\nLINKS ${s.links.join(" ")}\n`);
  });
}

const STATUSES = ["accepting", "opening_soon", "rolling", "closed", "unknown"];
const KINDS = ["general", "student", "teen", "summer", "shadowing", "portal", "other"];
function cmdBuild() {
  const seenUrl = new Set<string>();
  const rows = loadLog().filter((r) => !seenUrl.has(r.url) && seenUrl.add(r.url)); // one label per unique URL
  const cands: Cand[] = JSON.parse(fs.readFileSync(path.join(SRC, "candidates.json"), "utf8"));
  const cm = new Map(cands.map((c) => [c.id, c]));
  const labels = JSON.parse(fs.readFileSync(path.join(SRC, "labels-draft.json"), "utf8")) as Record<string, any>;
  const selPath = path.join(SRC, "selection.json");
  const selection = fs.existsSync(selPath) ? new Set<string>(JSON.parse(fs.readFileSync(selPath, "utf8"))) : null;
  const norm = (s: string) => s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ");
  const out: any[] = [];
  const errs: string[] = [];
  const dist: Record<string, number> = {};
  for (const r of rows) {
    const key = keyOf(r.id);
    if (selection && !selection.has(key)) continue;
    const html = readPage(r.id);
    const text = mainText(html);
    let L = labels[key];
    if (!L && r.blocked) {
      const ev = text.slice(0, 70).trim();
      L = { program_kind: "other", status: "unknown", notes: `Bot-blocked response (HTTP ${r.status}); no program content to label.`, evidence: ev || null };
    }
    if (!L) { errs.push(`${key}: unlabeled`); continue; }
    if (!STATUSES.includes(L.status)) errs.push(`${key}: bad status`);
    if (!KINDS.includes(L.program_kind)) errs.push(`${key}: bad kind`);
    if (L.evidence && L.evidence.length > 200) errs.push(`${key}: evidence >200`);
    if (L.evidence && !norm(text).includes(norm(L.evidence)) && !norm(html).includes(norm(L.evidence))) errs.push(`${key}: evidence not in page: ${L.evidence.slice(0, 70)}`);
    if (["accepting", "opening_soon", "closed"].includes(L.status) && !L.evidence) errs.push(`${key}: ${L.status} needs evidence`);
    if (L.status === "opening_soon" && !L.opens_on) errs.push(`${key}: opening_soon needs opens_on`);
    for (const f of ["opens_on", "closes_on"]) if (L[f] && !/^\d{4}-\d{2}-\d{2}$/.test(L[f])) errs.push(`${key}: bad ${f}`);
    dist[L.status] = (dist[L.status] ?? 0) + 1;
    const c = cm.get(r.id.split("~")[0]);
    out.push({
      id: key, opportunity_id: r.id.split("~")[0], url: r.url, fetched_at: r.fetched_at, program_kind: L.program_kind, status: L.status,
      opens_on: L.opens_on ?? null, closes_on: L.closes_on ?? null, min_age: L.min_age ?? null, apply_url: L.apply_url ?? null,
      evidence: L.evidence ?? null, label_notes: L.notes ?? "", needs_owner_check: !!L.owner,
      platform: L.platform ?? null, blocked: !!r.blocked, state_code: c?.state_code ?? null, stratum: c?.stratum ?? null,
    });
  }
  if (errs.length) { console.error(errs.join("\n")); process.exitCode = 1; }
  fs.writeFileSync(path.join(GOLD, "labels.jsonl"), out.map((o) => JSON.stringify(o)).join("\n") + "\n");
  console.log(out.length, "labels", dist, "owner_check", out.filter((o) => o.needs_owner_check).length, "states", new Set(out.map((o) => o.state_code)).size);
}

function cmdCtx(prefix: string, pat: string, w = 150) {
  const f = fs.readdirSync(PAGES).find((x) => x.startsWith(prefix));
  if (!f) return console.log("no page");
  const t = mainText(readPage(f.replace(".html.gz", "")));
  const re = new RegExp(pat, "gi");
  let m: RegExpExecArray | null, n = 0;
  while ((m = re.exec(t)) && n++ < 6) console.log("..." + t.slice(Math.max(0, m.index - w), m.index + w) + "...\n");
}

function cmdTodo(n: number) {
  const rows = loadLog();
  const draft = JSON.parse(fs.readFileSync(path.join(SRC, "labels-draft.json"), "utf8"));
  const cands: Cand[] = JSON.parse(fs.readFileSync(path.join(SRC, "candidates.json"), "utf8"));
  const cm = new Map(cands.map((c) => [c.id, c]));
  const seen = new Set<string>();
  let shown = 0;
  for (const r of rows) {
    if (seen.has(r.url)) continue;
    seen.add(r.url);
    if (r.blocked || draft[keyOf(r.id)] || shown >= n) continue;
    const c = cm.get(r.id.split("~")[0])!;
    const sn = snippet(r.id);
    console.log(`#${keyOf(r.id)} [${c.stratum}/${c.state_code}] ${c.name}\nURL ${r.url} len=${sn.len}\nHEAD ${sn.head}\nSIG ${sn.sig}\nLINKS ${sn.links.join(" ")}\n`);
    shown++;
  }
}

const [cmd, a, b] = process.argv.slice(2);
if (cmd === "student") await cmdStudent(Number(a ?? 60));
else if (cmd === "todo") cmdTodo(Number(a ?? 12));
else if (cmd === "ctx") cmdCtx(a, b, Number(process.argv[5] ?? 150));
else if (cmd === "fetch") await cmdFetch(Number(a ?? 300));
else if (cmd === "snippets") cmdSnippets(Number(a ?? 0), Number(b ?? 25));
else if (cmd === "build") cmdBuild();
