// Cold-pass discovery of volunteer / student program pages for one system (registrable domain).
// Order: homepage anchors, sitemap URLs, then HEAD path probes (only when the first two found nothing).
import * as cheerio from "cheerio";
import { inferProgram } from "./classify/index.ts";
import type { Fetcher } from "./fetch.ts";
import type { DiscoveredVia, ProgramKind } from "./types.ts";

export const PROBE_PATHS = [
  "/volunteer", "/volunteers", "/volunteering", "/volunteer-services", "/volunteer-opportunities",
  "/about/volunteer", "/about-us/volunteer", "/careers/volunteer", "/get-involved/volunteer",
  "/community/volunteer", "/student-programs", "/job-shadowing",
];
export const MAX_PAGES_PER_SYSTEM = 5;

const TOKENS = /volunteer|shadow|student|junior|teen|summer/i;
const SKIP_HREF = /\.(?:pdf|docx?|xlsx?|pptx?|jpe?g|png|gif|svg|zip|mp4)(?:$|\?)|^mailto:|^tel:/i;
const SKIP_PATH = /\/(?:[\w-]*news[\w-]*|blog|press|stories|story|events?|classes-events|calendar|donate|giving|foundation|careers\/search|jobs?|locations?|doctors?|providers?|find-a-doctor|[\w-]*health-services)\//i;
const SKIP_TEXT = /student (?:loan|health|portal)|summer camp|volunteermatch/i;

export interface Discovered { url: string; via: DiscoveredVia; kind: ProgramKind; score: number }
export interface DiscoveryResult { pages: Discovered[]; homeOk: boolean; blocked: boolean; notes: string[] }

export function sameSite(host: string, systemKey: string, homeHost: string): boolean {
  const h = host.toLowerCase();
  return h === homeHost || h === systemKey || h.endsWith(`.${systemKey}`);
}

function score(url: string, text: string): number {
  let s = 0;
  const path = (() => { try { return decodeURIComponent(new URL(url).pathname); } catch { return url; } })();
  if (/volunteer/i.test(path)) s += 3;
  if (/volunteer/i.test(text)) s += 2;
  if (/shadow|student|teen|junior/i.test(path + " " + text)) s += 2;
  if (/appl|program|opportunit|services/i.test(path + " " + text)) s += 1;
  s -= Math.min(2, Math.max(0, path.split("/").filter(Boolean).length - 3));   // deep pages are less likely to be the hub
  return s;
}

/** volunteer/shadow mentioned, or a student/teen/junior program word pair. Rejects "student health", "teen art class". */
function qualifies(s: string): boolean {
  return /volunteer|shadow/i.test(s) || /(?:student|teen|junior)[\s_-]*(?:program|volunteer|intern|placement|opportunit)/i.test(s);
}

export function pickAnchors(links: { href: string; text: string }[], systemKey: string, homeHost: string): Discovered[] {
  const out = new Map<string, Discovered>();
  for (const l of links) {
    if (SKIP_HREF.test(l.href)) continue;
    let u: URL;
    try { u = new URL(l.href); } catch { continue; }
    if (!sameSite(u.hostname, systemKey, homeHost) || SKIP_PATH.test(u.pathname + "/")) continue;
    if (!TOKENS.test(l.text) && !TOKENS.test(u.pathname)) continue;
    if (SKIP_TEXT.test(l.text) || !qualifies(`${l.text} ${u.pathname}`)) continue;
    const url = u.origin + u.pathname.replace(/\/+$/, "") + u.search;
    const sc = score(url, l.text);
    if (sc < 2) continue;
    const prev = out.get(url);
    if (!prev || prev.score < sc) out.set(url, { url, via: "homepage_anchor", kind: inferProgram(url, l.text, ""), score: sc });
  }
  return [...out.values()];
}

export function parseSitemapLocs(xml: string): { locs: string[]; isIndex: boolean } {
  const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
  return { locs, isIndex: /<sitemapindex/i.test(xml) };
}

export function pickSitemapUrls(locs: string[], systemKey: string, homeHost: string): Discovered[] {
  const out: Discovered[] = [];
  for (const raw of locs) {
    let u: URL;
    try { u = new URL(raw); } catch { continue; }
    if (!sameSite(u.hostname, systemKey, homeHost) || SKIP_HREF.test(raw) || SKIP_PATH.test(u.pathname + "/")) continue;
    if (!TOKENS.test(decodeURIComponent(u.pathname)) || !qualifies(decodeURIComponent(u.pathname))) continue;
    const url = u.origin + u.pathname.replace(/\/+$/, "");
    const sc = score(url, "");
    if (sc >= 3) out.push({ url, via: "sitemap", kind: inferProgram(url, "", ""), score: sc });
  }
  return out;
}

function top(pages: Discovered[]): Discovered[] {
  const byUrl = new Map<string, Discovered>();
  for (const p of pages) if (!byUrl.has(p.url) || byUrl.get(p.url)!.score < p.score) byUrl.set(p.url, p);
  return [...byUrl.values()].sort((a, b) => b.score - a.score || a.url.localeCompare(b.url)).slice(0, MAX_PAGES_PER_SYSTEM);
}

export async function discoverSystem(fetcher: Fetcher, systemKey: string, homeUrl: string): Promise<DiscoveryResult> {
  const notes: string[] = [];
  const home = new URL(homeUrl);
  const homeHost = home.hostname.toLowerCase();
  const found: Discovered[] = [];

  // 1. homepage anchors. system home_url is built from the www-stripped host, and many sites have no apex
  // DNS record (parklandhospital.com fails, www.parklandhospital.com works). When the apex is unreachable
  // (network error, or robots.txt unavailable because the host never answered), retry once on www.
  // The www host goes through its own robots.txt check, so this never bypasses a real disallow.
  let h = await fetcher.get(homeUrl);
  const unreachable = h.outcome === "error" || (h.outcome === "robots" && /unavailable/.test(h.error ?? ""));
  if (unreachable && !homeHost.startsWith("www.")) {
    const alt = new URL(homeUrl);
    alt.hostname = `www.${homeHost}`;
    const h2 = await fetcher.get(alt.toString());
    if (h2.outcome === "ok" && h2.body) { notes.push(`home:www_fallback`); h = h2; }
  }
  const homeOk = h.outcome === "ok" && !!h.body;
  if (h.outcome === "blocked" || h.outcome === "robots") return { pages: [], homeOk: false, blocked: true, notes: [`home:${h.error}`] };
  let base = homeUrl;
  if (homeOk) {
    base = h.finalUrl;
    const $ = cheerio.load(h.body!);
    const links: { href: string; text: string }[] = [];
    $("a[href]").each((_, el) => {
      try {
        links.push({ href: new URL($(el).attr("href")!.trim(), base).toString(), text: $(el).text().replace(/\s+/g, " ").trim().slice(0, 160) });
      } catch { /* bad href */ }
    });
    found.push(...pickAnchors(links, systemKey, new URL(base).hostname.toLowerCase()));
  } else notes.push(`home:${h.outcome}:${h.error ?? h.status}`);

  const origin = new URL(base).origin;
  const baseHost = new URL(base).hostname.toLowerCase();

  // 2. sitemap (only when we reached the site)
  if (homeOk && found.length < 3) {
    try {
      const declared = await fetcher.sitemapsFor(origin);
      const sameSiteUrl = (s: string) => { try { return sameSite(new URL(s).hostname, systemKey, baseHost); } catch { return false; } };
      const queue = (declared.length ? declared : [`${origin}/sitemap.xml`]).filter((s) => !/\.gz$/i.test(s) && sameSiteUrl(s)).slice(0, 2);
      let fetched = 0;
      while (queue.length && fetched < 4) {
        const url = queue.shift()!;
        const r = await fetcher.get(url, { accept: "xml" });
        fetched++;
        if (r.outcome !== "ok" || !r.body) continue;
        const { locs, isIndex } = parseSitemapLocs(r.body);
        if (isIndex) {
          const kids = locs.filter((l) => !/\.gz$/i.test(l) && sameSiteUrl(l));
          const pref = kids.filter((l) => /page|volunteer|program|general|main|content/i.test(l));
          queue.push(...(pref.length ? pref : kids).slice(0, 2));
        } else found.push(...pickSitemapUrls(locs, systemKey, baseHost));
      }
    } catch { notes.push("sitemap:error"); }
  }

  // 3. path probes
  if (homeOk && found.length === 0) {
    for (const path of PROBE_PATHS) {
      let r = await fetcher.head(origin + path);
      if (r.status === 405 || r.status === 501 || (r.outcome === "http_error" && r.status === 403)) {
        if (r.status !== 403) r = await fetcher.get(origin + path);
      }
      if (r.outcome === "blocked" || r.outcome === "robots") continue;
      if (r.outcome === "ok" && r.status === 200) {
        let finalHost = baseHost;
        try { finalHost = new URL(r.finalUrl).hostname.toLowerCase(); } catch { /* keep */ }
        if (!sameSite(finalHost, systemKey, baseHost)) continue;
        found.push({ url: origin + path, via: "path_probe", kind: inferProgram(path, "", ""), score: 3 });
        break;
      }
    }
  }
  return { pages: top(found), homeOk, blocked: false, notes };
}
