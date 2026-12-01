// Polite homepage verifier for public.opportunities.website.
//
//   npx tsx scripts/directory/verify-links.ts crawl   [--pass 1|recheck] [--limit N] [--no-write]
//   npx tsx scripts/directory/verify-links.ts apply   [--file path]     (re-apply a results file)
//   npx tsx scripts/directory/verify-links.ts report
//
// One GET of the homepage per distinct website string: <=5 redirects, 10 s timeout, 2 MB body cap, no JS,
// <=1 request/s per host, <=8 in flight. Only verification columns are written (website is never touched).
import { existsSync, mkdirSync, readFileSync, appendFileSync, writeFileSync } from "node:fs";
import { lookup } from "node:dns/promises";
import net from "node:net";
import path from "node:path";
import { getDomain } from "tldts";
import { Agent, fetch as undiciFetch } from "undici";
import { REPO, sql, sqlFile } from "./lib.ts";

export type LinkStatus = "ok" | "redirected" | "broken" | "parked" | "blocked" | "timeout";
export interface LinkResult {
  website: string;
  status: LinkStatus;
  http: number | null;
  finalUrl: string | null;
  finalHost: string | null;
  cross: boolean | null;
  parked: string | null;
  error: string | null;
  suggested: string | null;
  attempts: number; // pass number (1 = first pass, 2 = slow re-check)
  ms: number;
}

// ------------------------------------------------------------------ config
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 10_000;
const MAX_BYTES = 2 * 1024 * 1024;
const VERIFICATION_SOURCE = "link_check";

function loadContact(): string {
  const env = path.join(REPO, ".env.local");
  if (!existsSync(env)) return "";
  const m = readFileSync(env, "utf8").match(/^CRAWLER_CONTACT=(.*)$/m);
  return (m?.[1] ?? "").trim().replace(/^["']|["']$/g, "");
}

// ------------------------------------------------------------------ pure helpers (unit-testable)
export function normHost(h: string): string {
  return h.toLowerCase().replace(/^www\d?\./, "");
}
export function registrable(host: string): string {
  return (getDomain(host) ?? host).toLowerCase();
}

export function toStartUrl(raw: string): URL | null {
  let s = raw.trim();
  if (!s || /\s/.test(s)) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s;
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".") && !net.isIP(u.hostname)) return null;
    return u;
  } catch {
    return null;
  }
}

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const l = ip.toLowerCase();
  return l === "::1" || l === "::" || l.startsWith("fe80") || l.startsWith("fc") || l.startsWith("fd") ||
    l.startsWith("::ffff:127.") || l.startsWith("::ffff:10.") || l.startsWith("::ffff:192.168.");
}

const PARKING_HOSTS = [
  "sedoparking.com", "sedo.com", "hugedomains.com", "dan.com", "afternic.com", "parkingcrew.net", "bodis.com",
  "above.com", "uniregistry.com", "namebright.com", "domainmarket.com", "undeveloped.com", "godaddy.com",
  "buydomains.com", "domainnamesales.com", "squadhelp.com", "brandbucket.com", "porkbun.com", "namecheap.com",
  "register.com", "network-solutions.com", "networksolutions.com", "markmonitor.com", "perfectdomain.com",
];
// Strong markers: a single hit is enough (the page is clearly a parking / for-sale page).
const PARKED_STRONG = [
  "this domain is for sale", "this domain may be for sale", "this domain name is for sale", "domain is for sale",
  "domain for sale", "buy this domain", "inquire about this domain", "make an offer on this domain",
  "this domain is available for purchase", "is available for purchase", "sedoparking", "parkingcrew",
  "hugedomains", "this web page is parked", "this site is parked", "domain is parked", "parked domain",
  "domain parking", "this domain has expired", "domain has expired", "renew this domain", "afternic.com/forsale",
  "dan.com/buy-domain", "the domain name is for sale", "website is for sale",
];
// Default / dead-hosting pages (only trusted on tiny pages).
const PARKED_DEFAULT = [
  "welcome to nginx!", "apache2 ubuntu default page", "apache2 debian default page", "it works!",
  "test page for the apache http server", "iis windows server", "account suspended", "this account has been suspended",
  "default web site page", "website coming soon", "future home of", "under construction", "site not found",
  "no website configured", "domain default page", "this site can’t be reached", "web server is returning an unknown error",
];
const BOTWALL_MARKERS = [
  "just a moment...", "attention required! | cloudflare", "checking your browser before accessing", "cf-browser-verification",
  "/cdn-cgi/challenge-platform", "enable javascript and cookies to continue", "captcha-delivery", "px-captcha",
  "access denied", "request unsuccessful. incapsula", "_incapsula_resource", "pardon our interruption", "are you a robot",
  "verify you are a human", "sucuri website firewall", "ddos protection by", "akamai reference", "you have been blocked",
  "bot verification", "perimeterx", "datadome",
];

export function visibleText(html: string): { title: string; text: string } {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  return { title, text };
}

export function detectParked(html: string, finalHost: string): string | null {
  const h = normHost(finalHost);
  if (PARKING_HOSTS.some((p) => h === p || h.endsWith("." + p)) && !/\.(?:gov|edu)$/.test(h)) {
    // godaddy/namecheap etc. host real marketing pages too; only count when the page also looks parked.
    if (["godaddy.com", "namecheap.com", "porkbun.com", "register.com", "network-solutions.com", "networksolutions.com"].includes(registrable(h))) {
      // fallthrough to marker check below
    } else {
      return "parking_host:" + registrable(h);
    }
  }
  const { title, text } = visibleText(html);
  const hay = title + " " + text.slice(0, 20_000);
  for (const m of PARKED_STRONG) {
    if (hay.includes(m)) {
      // Real sites can mention "is available for purchase" (products); demand a sparse page for the weak ones.
      if ((m === "is available for purchase" || m === "domain for sale" || m === "parked domain") && text.length > 3000) continue;
      return "marker:" + m;
    }
  }
  if (text.length < 1200) {
    for (const m of PARKED_DEFAULT) if (hay.includes(m)) return "default_page:" + m;
  }
  return null;
}

export function detectBotwall(html: string): string | null {
  const { title, text } = visibleText(html);
  const small = text.length < 2500;
  const lower = html.toLowerCase();
  const hay = title + " " + text.slice(0, 5000);
  for (const m of BOTWALL_MARKERS) {
    const needsSmallPage = m === "access denied" || m === "are you a robot" || m === "ddos protection by";
    if (needsSmallPage) { if (small && hay.includes(m)) return m; continue; }
    if (small && (hay.includes(m) || lower.includes(m))) return m;
    if (html.length < 30_000 && lower.includes(m)) return m;
  }
  return null;
}

export function mapHttpStatus(code: number): "ok" | "blocked" | "broken" {
  if (code >= 200 && code < 300) return "ok";
  if ([401, 403, 406, 429, 999].includes(code)) return "blocked";
  return "broken";
}

export function describeError(e: unknown): { kind: "timeout" | "dns" | "tls" | "conn" | "other"; code: string } {
  const err = e as { name?: string; code?: string; cause?: { code?: string; message?: string }; message?: string };
  const code = err?.cause?.code ?? err?.code ?? err?.name ?? "error";
  if (err?.name === "AbortError" || err?.name === "TimeoutError" || /TIMEOUT|ETIMEDOUT/.test(code)) return { kind: "timeout", code: "timeout" };
  if (/ENOTFOUND|EAI_AGAIN|EAI_NODATA|ENODATA/.test(code)) return { kind: "dns", code };
  if (/CERT|TLS|SSL|ALTNAME|UNABLE_TO_VERIFY|DEPTH_ZERO|SELF_SIGNED|ERR_SSL/.test(code)) return { kind: "tls", code };
  if (/ECONNREFUSED|ECONNRESET|EHOSTUNREACH|ENETUNREACH|EPIPE|UND_ERR_SOCKET|UND_ERR_CONNECT|ECONNABORTED/.test(code)) return { kind: "conn", code };
  return { kind: "other", code: String(code).slice(0, 60) };
}

// ------------------------------------------------------------------ rate limiting
const nextAt = new Map<string, number>();
let HOST_GAP_MS = 1100;
async function hostSlot(host: string): Promise<void> {
  const now = Date.now();
  const t = Math.max(now, nextAt.get(host) ?? 0);
  nextAt.set(host, t + HOST_GAP_MS);
  if (t > now) await new Promise((r) => setTimeout(r, t - now));
}

// ------------------------------------------------------------------ one fetch chain
interface Hop { url: URL; status: number }
async function readCapped(res: Response, signal: AbortSignal): Promise<string> {
  const ct = (res.headers.get("content-type") ?? "").toLowerCase();
  if (ct && !/text\/|html|xml|json/.test(ct)) { await res.body?.cancel().catch(() => {}); return ""; }
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < MAX_BYTES) {
      if (signal.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).subarray(0, MAX_BYTES).toString("utf8");
}

interface ChainOutcome {
  hops: Hop[];
  finalUrl: URL;
  http: number | null;
  body: string;
  headers: Headers | null;
  error: { kind: string; code: string } | null;
  permanent: boolean;
  tooManyRedirects: boolean;
  privateBlocked: boolean;
}

type Mode = "default" | "ipv4" | "insecure";
const agents: Partial<Record<Mode, Agent>> = {};
function agentFor(mode: Mode): Agent | undefined {
  if (mode === "default") return undefined;
  agents[mode] ??= new Agent(mode === "ipv4" ? { connect: { family: 4 } } : { connect: { rejectUnauthorized: false } });
  return agents[mode];
}

async function runChain(start: URL, ua: string, mode: Mode = "default"): Promise<ChainOutcome> {
  const hops: Hop[] = [];
  let cur = start;
  let permanent = false;
  const out: ChainOutcome = {
    hops, finalUrl: cur, http: null, body: "", headers: null, error: null, permanent: false, tooManyRedirects: false, privateBlocked: false,
  };
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    try {
      if (net.isIP(cur.hostname) ? isPrivateAddress(cur.hostname) : false) { out.privateBlocked = true; out.error = { kind: "other", code: "private_address" }; break; }
      if (!net.isIP(cur.hostname)) {
        const addrs = await Promise.race([
          lookup(cur.hostname, { all: true }),
          new Promise<never>((_, rej) => setTimeout(() => rej(Object.assign(new Error("dns timeout"), { name: "AbortError" })), TIMEOUT_MS)),
        ]);
        if (addrs.some((a) => isPrivateAddress(a.address))) { out.privateBlocked = true; out.error = { kind: "other", code: "private_address" }; break; }
      }
      await hostSlot(cur.hostname.toLowerCase());
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
      let res: Response;
      try {
        const init = {
          method: "GET", redirect: "manual", signal: ctl.signal,
          headers: { "user-agent": ua, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5", "accept-language": "en-US,en;q=0.8" },
        } as const;
        res = mode === "default"
          ? await fetch(cur, init)
          : ((await undiciFetch(cur, { ...init, dispatcher: agentFor(mode) } as never)) as unknown as Response);
        out.http = res.status;
        out.headers = res.headers;
        const loc = res.headers.get("location");
        if (res.status >= 300 && res.status < 400 && loc) {
          await res.body?.cancel().catch(() => {});
          hops.push({ url: cur, status: res.status });
          if (res.status === 301 || res.status === 308) permanent = true;
          if (i === MAX_REDIRECTS) { out.tooManyRedirects = true; out.permanent = permanent; clearTimeout(timer); return out; }
          let next: URL;
          try { next = new URL(loc, cur); } catch { out.error = { kind: "other", code: "bad_redirect" }; clearTimeout(timer); break; }
          if (next.protocol !== "http:" && next.protocol !== "https:") { out.error = { kind: "other", code: "bad_redirect" }; clearTimeout(timer); break; }
          cur = next;
          out.finalUrl = cur;
          clearTimeout(timer);
          continue;
        }
        out.body = await readCapped(res, ctl.signal);
        out.finalUrl = cur;
        clearTimeout(timer);
        break;
      } finally {
        clearTimeout(timer);
      }
    } catch (e) {
      out.error = describeError(e);
      out.finalUrl = cur;
      break;
    }
  }
  out.permanent = permanent;
  return out;
}

export async function checkWebsite(website: string, ua: string, pass = 1): Promise<LinkResult> {
  const t0 = Date.now();
  const base: LinkResult = {
    website, status: "broken", http: null, finalUrl: null, finalHost: null, cross: null, parked: null, error: null,
    suggested: null, attempts: pass, ms: 0,
  };
  const start = toStartUrl(website);
  if (!start) return { ...base, error: "invalid_url", ms: Date.now() - t0 };

  let o = await runChain(start, ua);
  let note: string | null = null;
  // https failures before any redirect (broken TLS, nothing on 443): retry once over http.
  if (o.error && (o.error.kind === "tls" || o.error.kind === "conn") && start.protocol === "https:" && o.hops.length === 0) {
    const alt = new URL(start.toString()); alt.protocol = "http:";
    const o2 = await runChain(alt, ua);
    if (!o2.error) o = o2;
  }
  // No IPv6 route from the checker: retry over IPv4 only.
  if (o.error && /ENETUNREACH|EHOSTUNREACH/.test(o.error.code)) {
    const o2 = await runChain(start, ua, "ipv4");
    if (!o2.error || o2.error.kind !== "conn") o = o2;
  }
  // Certificate problems: browsers recover from an incomplete chain, not from expired / wrong-host certs.
  if (o.error?.kind === "tls") {
    const code = o.error.code;
    const o2 = await runChain(start, ua, "insecure");
    if (!o2.error) {
      if (/UNABLE_TO_VERIFY_LEAF_SIGNATURE|UNABLE_TO_GET_ISSUER_CERT/.test(code)) { o = o2; note = `tls_note:${code}`; }
      else { return { ...base, status: "broken", http: o2.http, finalUrl: o2.finalUrl.toString().slice(0, 1000), finalHost: o2.finalUrl.hostname.toLowerCase(), cross: registrable(o2.finalUrl.hostname) !== registrable(start.hostname), error: `tls:${code}`, ms: Date.now() - t0 }; }
    }
  }

  const finalHost = o.finalUrl.hostname.toLowerCase();
  const cross = registrable(finalHost) !== registrable(start.hostname);
  const res: LinkResult = {
    ...base, http: o.http, finalUrl: o.finalUrl.toString().slice(0, 1000), finalHost, cross, ms: Date.now() - t0,
  };

  if (o.privateBlocked) return { ...res, status: "broken", error: "private_address", finalUrl: null, finalHost: null, cross: null };
  if (o.error) {
    if (o.error.kind === "timeout") return { ...res, status: "timeout", error: "timeout" };
    return { ...res, status: "broken", error: `${o.error.kind}:${o.error.code}` };
  }
  if (o.tooManyRedirects) return { ...res, status: "broken", error: "too_many_redirects" };

  const code = o.http ?? 0;
  const parkedReason = detectParked(o.body, finalHost);
  if (parkedReason && (parkedReason.startsWith("parking_host:") || (code >= 200 && code < 300))) {
    return { ...res, status: "parked", parked: parkedReason };
  }
  const base_status = mapHttpStatus(code);
  if (base_status === "blocked") return { ...res, status: "blocked", error: `http_${code}` };
  if (base_status === "broken") {
    const wall = detectBotwall(o.body) ?? (/cloudflare/i.test(o.headers?.get("server") ?? "") && o.headers?.get("cf-mitigated") ? "cf-mitigated" : null);
    if (wall && (code === 503 || (code >= 520 && code <= 530))) return { ...res, status: "blocked", error: `botwall:${wall}` };
    let err = `http_${code}`;
    if ((code === 404 || code === 410) && o.finalUrl.pathname.replace(/\/+$/, "") !== "") {
      const root = new URL(o.finalUrl.origin + "/");
      const ro = await runChain(root, ua);
      err += ro.error ? `:root_${ro.error.kind}` : ro.http && ro.http < 400 ? ":root_ok" : `:root_${ro.http}`;
    }
    return { ...res, status: "broken", error: err };
  }
  // 2xx
  const wall = detectBotwall(o.body);
  if (wall) return { ...res, status: "blocked", error: `botwall:${wall}` };
  if (cross) {
    const sug = o.permanent ? cleanSuggestion(o.finalUrl) : null;
    return { ...res, status: "redirected", suggested: sug, error: note };
  }
  const sug = o.permanent && normHost(finalHost) !== normHost(start.hostname) ? cleanSuggestion(o.finalUrl) : null;
  return { ...res, status: "ok", suggested: sug, error: note };
}

function cleanSuggestion(u: URL): string {
  const c = new URL(u.toString());
  c.search = ""; c.hash = "";
  return c.toString().slice(0, 1000);
}

// ------------------------------------------------------------------ DB writes
const q = (s: string | null | undefined): string => (s == null ? "NULL" : "'" + s.replace(/\0/g, "").replace(/'/g, "''") + "'");
const n = (x: number | null | undefined): string => (x == null ? "NULL" : String(Math.trunc(x)));
const b = (x: boolean | null | undefined): string => (x == null ? "NULL" : x ? "true" : "false");

export function buildBatchSql(rows: LinkResult[], now = new Date()): string {
  const values = rows.map((r) =>
    `(${q(r.website)}, ${q(r.status)}, ${n(r.http)}::smallint, ${q(r.finalUrl)}, ${q(r.finalHost)}, ${b(r.cross)}, ${q(r.parked)}, ${q(r.error)}, ${q(r.suggested)}, ${n(r.attempts)}::smallint)`,
  ).join(",\n");
  return `BEGIN;
ALTER TABLE public.opportunities DISABLE TRIGGER update_opportunities_updated_at;
UPDATE public.opportunities o SET
  link_status = v.st,
  link_http_status = v.http,
  link_final_url = v.furl,
  link_final_host = v.fhost,
  link_cross_domain = v.xdom,
  link_parked_reason = v.parked,
  link_error = v.err,
  suggested_website = v.sug,
  link_attempts = v.att,
  last_verified_at = CASE WHEN o.verification_source IS NULL OR o.verification_source = '${VERIFICATION_SOURCE}' THEN '${now.toISOString()}'::timestamptz ELSE o.last_verified_at END,
  verification_source = CASE WHEN o.verification_source IS NULL OR o.verification_source = '${VERIFICATION_SOURCE}' THEN '${VERIFICATION_SOURCE}' ELSE o.verification_source END
FROM (VALUES
${values}
) AS v(website, st, http, furl, fhost, xdom, parked, err, sug, att)
WHERE o.website = v.website;
ALTER TABLE public.opportunities ENABLE TRIGGER update_opportunities_updated_at;
COMMIT;
`;
}

const WORK = path.join(REPO, ".data-src", "link-verify");
function flush(rows: LinkResult[], tag: string): void {
  if (!rows.length) return;
  mkdirSync(WORK, { recursive: true });
  const f = path.join(WORK, `batch-${tag}.sql`);
  writeFileSync(f, buildBatchSql(rows));
  sqlFile(f);
}

// ------------------------------------------------------------------ crawl
function arg(name: string): string | undefined {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const has = (name: string) => process.argv.includes("--" + name);

async function crawl(): Promise<void> {
  const mode = arg("pass") ?? "1";
  const pass = mode === "recheck" || mode === "fixup" ? 2 : 1;
  const limit = arg("limit") ? Number(arg("limit")) : Infinity;
  const write = !has("no-write");
  const contact = loadContact();
  const ua = `ClinicalHoursBot/1.0 (+https://clinicalhours.org; ${contact || "contact via site"})`;
  const slow = mode === "recheck";
  const conc = slow ? 2 : 8;
  if (slow) HOST_GAP_MS = 3000;
  mkdirSync(WORK, { recursive: true });
  const outFile = path.join(WORK, mode === "fixup" ? "fixup.jsonl" : pass === 1 ? "pass1.jsonl" : "recheck.jsonl");
  const done = new Set<string>();
  if (existsSync(outFile)) for (const l of readFileSync(outFile, "utf8").split("\n")) if (l) done.add((JSON.parse(l) as LinkResult).website);

  const where = mode === "fixup"
    ? "link_status = 'broken' AND (link_error ~ '^(tls|conn|other):' OR (link_error ~ '^http_(404|410)$'))"
    : pass === 1 ? "link_status = 'unknown'" : "link_status IN ('timeout','blocked')";
  const rows = sql<{ website: string }>(
    `SELECT DISTINCT website FROM public.opportunities WHERE website IS NOT NULL AND btrim(website) <> '' AND ${where}`,
  ).map((r) => r.website).filter((w) => !done.has(w));
  // Interleave by host so one slow host never stalls the pool.
  const byHost = new Map<string, string[]>();
  for (const w of rows) {
    const u = toStartUrl(w);
    const h = u ? u.hostname.toLowerCase() : "_invalid";
    byHost.set(h, [...(byHost.get(h) ?? []), w]);
  }
  const queue: string[] = [];
  for (let round = 0; queue.length < rows.length; round++) {
    for (const list of byHost.values()) if (list[round]) queue.push(list[round]);
  }
  const todo = queue.slice(0, limit);
  console.error(`pass=${pass} distinct websites to check: ${todo.length} (already done ${done.size}); concurrency ${conc}, host gap ${HOST_GAP_MS}ms`);

  let idx = 0, finished = 0;
  const pending: LinkResult[] = [];
  const counts: Record<string, number> = {};
  const t0 = Date.now();
  let batchNo = 0;
  async function worker() {
    for (;;) {
      const i = idx++;
      if (i >= todo.length) return;
      const r = await checkWebsite(todo[i], ua, pass);
      appendFileSync(outFile, JSON.stringify(r) + "\n");
      counts[r.status] = (counts[r.status] ?? 0) + 1;
      pending.push(r);
      finished++;
      if (write && pending.length >= 300) {
        const batch = pending.splice(0, pending.length);
        flush(batch, `${pass}-${Date.now()}-${batchNo++}`);
      }
      if (finished % 100 === 0) console.error(`${finished}/${todo.length} ${Math.round((Date.now() - t0) / 1000)}s ${JSON.stringify(counts)}`);
    }
  }
  await Promise.all(Array.from({ length: conc }, worker));
  if (write && pending.length) flush(pending.splice(0), `${pass}-${Date.now()}-final`);
  console.error(`done ${finished} in ${Math.round((Date.now() - t0) / 1000)}s ${JSON.stringify(counts)}`);
}

function applyFile(): void {
  const f = arg("file");
  if (!f) throw new Error("--file required");
  const rows = readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as LinkResult);
  for (let i = 0; i < rows.length; i += 300) flush(rows.slice(i, i + 300), `apply-${i}`);
  console.error(`applied ${rows.length} results`);
}

function report(): void {
  const out = (t: string, rows: unknown) => { console.log(`\n## ${t}`); console.log(JSON.stringify(rows, null, 1)); };
  out("status counts (rows)", sql(`SELECT link_status, count(*) rows, count(DISTINCT website) websites FROM public.opportunities GROUP BY 1 ORDER BY 2 DESC`));
  out("error breakdown (non-ok)", sql(`SELECT link_status, link_error, count(*) FROM public.opportunities WHERE link_status NOT IN ('unknown','ok') GROUP BY 1,2 ORDER BY 3 DESC LIMIT 25`));
  out("top broken hosts", sql(`SELECT website_host, count(*) rows FROM public.opportunities WHERE link_status='broken' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15`));
  out("cross-domain redirects", sql(`SELECT count(*) rows, count(*) FILTER (WHERE suggested_website IS NOT NULL) with_suggestion FROM public.opportunities WHERE link_cross_domain`));
  out("suggested_website rows", sql(`SELECT count(*) FROM public.opportunities WHERE suggested_website IS NOT NULL`));
  out("sample broken/parked (30)", sql(`SELECT id, name, website, link_status, link_http_status, link_error, link_parked_reason FROM public.opportunities WHERE link_status IN ('broken','parked') ORDER BY md5(id::text) LIMIT 30`));
  out("sample redirected (10)", sql(`SELECT name, website, link_final_url, suggested_website FROM public.opportunities WHERE link_status='redirected' ORDER BY md5(id::text) LIMIT 10`));
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const cmd = process.argv[2];
  if (cmd === "crawl") await crawl();
  else if (cmd === "apply") applyFile();
  else if (cmd === "report") report();
  else console.error("usage: verify-links.ts crawl|apply|report");
}
