/**
 * Light formatting for admin-written announcements. Pure TypeScript (vitest imports it too).
 *
 *   **bold**   *italic*   [link text](https://example.com)   bare https://links
 *   A paragraph whose every line starts with "- " becomes a bulleted list.
 *
 * Everything else is escaped. Only http(s) links ever become hrefs.
 */

function escHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function httpUrl(u: string): string | null {
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

// link | bold | italic | bare url
const INLINE = /\[([^\]\n]{1,200})\]\(([^)\s]{1,500})\)|\*\*([^*\n]+?)\*\*|\*([^*\s][^*\n]*?)\*|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

/** One line or paragraph of formatted text to safe inline HTML. */
export function inlineHtml(text: string, linkAttrs = ""): string {
  let out = "";
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    out += escHtml(text.slice(last, m.index));
    last = (m.index ?? 0) + m[0].length;
    const [, linkText, linkUrl, bold, italic, bare] = m;
    if (linkText !== undefined) {
      const href = httpUrl(linkUrl);
      out += href ? `<a href="${escHtml(href)}"${linkAttrs}>${inlineHtml(linkText)}</a>` : escHtml(m[0]);
    } else if (bold !== undefined) out += `<strong>${inlineHtml(bold, linkAttrs)}</strong>`;
    else if (italic !== undefined) out += `<em>${inlineHtml(italic, linkAttrs)}</em>`;
    else {
      const href = httpUrl(bare);
      out += href ? `<a href="${escHtml(href)}"${linkAttrs}>${escHtml(bare)}</a>` : escHtml(bare);
    }
  }
  return out + escHtml(text.slice(last));
}

/** Formatting markers removed, links shown as "text (url)". For the plain-text part and the inbox preview line. */
export function plainText(text: string): string {
  return text.replace(INLINE, (all, linkText, linkUrl, bold, italic, bare) => {
    if (linkText !== undefined) return httpUrl(linkUrl) ? `${plainText(linkText)} (${linkUrl})` : all;
    if (bold !== undefined) return plainText(bold);
    if (italic !== undefined) return plainText(italic);
    return bare;
  });
}

/** The list items if every line of the paragraph starts with "- ", else null. */
export function listItems(paragraph: string): string[] | null {
  const lines = paragraph.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.length || !lines.every((l) => /^-\s+\S/.test(l))) return null;
  return lines.map((l) => l.replace(/^-\s+/, ""));
}
