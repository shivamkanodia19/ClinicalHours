/**
 * Markdown → HTML for guides. Same output in the browser and in the prerender so the
 * static HTML crawlers see matches what React renders.
 */
import { Marked } from "marked";

const md = new Marked({ gfm: true, breaks: false });

export interface TocItem {
  id: string;
  text: string;
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function headingId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Render guide markdown. Adds ids to h2/h3, rel/target to external links, wraps tables. */
export function renderGuideMarkdown(body: string): { html: string; toc: TocItem[] } {
  let html = md.parse(body, { async: false }) as string;
  const toc: TocItem[] = [];
  const used = new Set<string>();

  html = html.replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (_m, level: string, inner: string) => {
    const text = stripTags(inner).trim();
    let id = headingId(text) || "section";
    let n = 2;
    while (used.has(id)) id = `${headingId(text)}-${n++}`;
    used.add(id);
    if (level === "2") toc.push({ id, text });
    return `<h${level} id="${id}">${inner}</h${level}>`;
  });

  html = html.replace(/<a href="(https?:\/\/[^"]+)"/g, (_m, href: string) =>
    /^https:\/\/(www\.)?clinicalhours\.org/.test(href)
      ? `<a href="${href.replace(/^https:\/\/(www\.)?clinicalhours\.org/, "") || "/"}"`
      : `<a href="${href}" target="_blank" rel="noopener noreferrer"`,
  );

  html = html.replace(/<table>/g, '<div class="guide-table" role="region" aria-label="Table" tabindex="0"><table>').replace(/<\/table>/g, "</table></div>");

  return { html, toc };
}
