// GENERATED COPY of crawler/src/extract.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
// Main-content extraction and the normalized-text hash used for change detection.
import { createHash } from "node:crypto";
import * as cheerio from "cheerio";
import type { MailtoLink } from "./classify/contact.ts";
import type { Link } from "./types.ts";

export interface Extracted {
  title: string;
  text: string;          // normalized main text (block boundaries kept as newlines for sentence splitting)
  hash: string;          // sha256 of `text`
  mainLinks: Link[];     // anchors inside the main content + embed src (iframe/script) from the whole page
  allLinks: Link[];      // every anchor on the page (used by discovery)
  mailtos: MailtoLink[]; // mailto: anchors in the main content, with the text of the block they sit in
}

const DROP = "nav, header, footer, aside, script, style, noscript, form, template, [role=navigation], [aria-hidden=true]";
const CLASS_TOKEN = /^(?:.*[-_])?(?:menu|breadcrumb|cookie|banner|megamenu)(?:[-_].*)?$/i;
const BLOCKS = "br, p, div, li, ul, ol, h1, h2, h3, h4, h5, h6, tr, td, th, dt, dd, section, article, table, blockquote";

export function normalizeText(s: string): string {
  return s
    .replace(/[   ]/g, " ")
    .replace(/[ \t\f\v\r]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

export function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

function resolveHref(href: string | undefined, base: string): string | null {
  if (!href) return null;
  try {
    const u = new URL(href.trim(), base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    return u.toString();
  } catch { return null; }
}

function collectLinks($: cheerio.CheerioAPI, scope: ReturnType<cheerio.CheerioAPI>, base: string): Link[] {
  const out: Link[] = [];
  scope.find("a[href]").each((_, el) => {
    const href = resolveHref($(el).attr("href"), base);
    if (href) out.push({ href, text: $(el).text().replace(/\s+/g, " ").trim().slice(0, 160) });
  });
  return out;
}

function collectMailtos($: cheerio.CheerioAPI, scope: ReturnType<cheerio.CheerioAPI>): MailtoLink[] {
  const out: MailtoLink[] = [];
  scope.find("a[href]").each((_, el) => {
    const href = ($(el).attr("href") ?? "").trim();
    if (!/^mailto:/i.test(href)) return;
    let addr = href.slice(7).split("?")[0];
    try { addr = decodeURIComponent(addr); } catch { /* keep the raw text */ }
    addr = addr.split(/[,;]/)[0].trim();
    if (!addr) return;
    const block = $(el).closest("p, li, td, dd, section, article, div");
    out.push({
      email: addr,
      text: $(el).text().replace(/\s+/g, " ").trim().slice(0, 160),
      context: (block.length ? block.first().text() : "").replace(/\s+/g, " ").trim().slice(0, 400),
    });
  });
  return out;
}

export function extract(html: string, baseUrl: string): Extracted {
  const $ = cheerio.load(html);
  // ASP.NET WebForms (and some CMSs) wrap the whole page in one <form>. Dropping it would drop all content
  // (parklandhealth.org extracted to 53 chars), so a form that holds page structure is unwrapped, not dropped.
  $("form").each((_, el) => {
    const f = $(el);
    if (f.find("main, article, h1, h2, section").length || f.text().replace(/\s+/g, " ").length > 2000) f.replaceWith(f.contents());
  });
  const title = $("title").first().text().replace(/\s+/g, " ").trim().slice(0, 200);
  const allLinks = collectLinks($, $.root(), baseUrl);

  // Embedded widgets (apply portals in iframes / scripts) count wherever they sit.
  const embeds: Link[] = [];
  $("iframe[src], script[src]").each((_, el) => {
    const href = resolveHref($(el).attr("src"), baseUrl);
    if (href) embeds.push({ href, text: "" });
  });

  $(DROP).remove();
  $("[class], [id]").each((_, el) => {
    const $el = $(el);
    if (/^(?:html|body|main)$/i.test(el.tagName ?? "")) return;
    const tokens = `${$el.attr("class") ?? ""} ${$el.attr("id") ?? ""}`.split(/\s+/).filter(Boolean);
    if (!tokens.some((t) => CLASS_TOKEN.test(t))) return;
    if ($el.find("main, article, h1").length) return;          // a wrapper that holds the real content
    $el.remove();
  });

  const body = $("body").first();
  const mainLinks = [...collectLinks($, body, baseUrl), ...embeds];
  const mailtos = collectMailtos($, body);
  body.find(BLOCKS).each((_, el) => { $(el).after("\n"); });
  const text = normalizeText(body.text());
  return { title, text, hash: sha256(text), mainLinks, allLinks, mailtos };
}
