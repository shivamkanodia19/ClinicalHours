import type { EmailContent, EmailFooter } from "./types.ts";
import { inlineHtml, listItems, plainText } from "./format.ts";

/**
 * Table-based, inline-styled layout that holds up in Gmail, Apple Mail and Outlook.
 * 600px max, system fonts only, no web fonts, no background images, one button.
 * Colors follow the site tokens in src/index.css: paper #faf8f5, ink #1b202c, primary #8d3d35.
 * A small <style> block adds dark mode for clients that support it; everything else is inline.
 */

const C = {
  paper: "#faf8f5",
  card: "#ffffff",
  ink: "#1b202c",
  muted: "#5b6270",
  line: "#e8e2d9",
  primary: "#8d3d35",
  onPrimary: "#ffffff",
};

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Only http(s) links are ever rendered as hrefs. Returns null for anything else. */
export function safeUrl(u: unknown): string | null {
  try {
    const url = new URL(String(u));
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** One-line, header-safe subject. */
export function cleanSubject(s: string): string {
  // deno-lint-ignore no-control-regex
  return s.replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
}

const DARK_CSS = `
:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme:dark){
  .ch-body{background-color:#13151c !important}
  .ch-card{background-color:#1c1f28 !important;border-color:#2c313d !important}
  .ch-ink{color:#efe9df !important}
  .ch-muted{color:#a7adbb !important}
  .ch-brand{color:#e1968e !important}
  .ch-btn{background-color:#e1968e !important;color:#1b202c !important}
  .ch-link{color:#e1968e !important}
  .ch-rule{border-color:#2c313d !important}
}
@media only screen and (max-width:620px){
  .ch-pad{padding-left:20px !important;padding-right:20px !important}
}`;

export function renderHtml(content: EmailContent, footer: EmailFooter, subject: string): string {
  const linkAttrs = ` class="ch-link" style="color:${C.primary};text-decoration:underline;"`;
  const p = (t: string) => {
    if (content.formatted) {
      const items = listItems(t);
      if (items)
        return `<ul class="ch-ink" style="margin:0 0 16px 0;padding:0 0 0 22px;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.ink};">${items
          .map((i) => `<li style="margin:0 0 6px 0;">${inlineHtml(i, linkAttrs)}</li>`)
          .join("")}</ul>`;
    }
    const inner = content.formatted ? inlineHtml(t.replace(/\s*\n\s*/g, " "), linkAttrs) : esc(t);
    return `<p class="ch-ink" style="margin:0 0 16px 0;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.ink};">${inner}</p>`;
  };

  const bullets = content.bullets?.length
    ? `<ul class="ch-ink" style="margin:0 0 20px 0;padding:0 0 0 22px;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.ink};">${content.bullets
        .map((b) => `<li style="margin:0 0 8px 0;">${esc(b)}</li>`)
        .join("")}</ul>`
    : "";

  const href = content.button ? safeUrl(content.button.url) : null;
  const button =
    content.button && href
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px 0;"><tr>
<td align="center" bgcolor="${C.primary}" class="ch-btn" style="border-radius:8px;background-color:${C.primary};">
<a href="${esc(href)}" class="ch-btn" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:600;line-height:1;color:${C.onPrimary};text-decoration:none;border-radius:8px;background-color:${C.primary};">${esc(content.button.label)}</a>
</td></tr></table>${
        // Raw-link fallback only for account mail (verification). Subscription mail keeps its link count low.
        footer.unsubscribeUrl
          ? ""
          : `
<p class="ch-muted" style="margin:0 0 20px 0;font-family:${FONT};font-size:13px;line-height:1.5;color:${C.muted};">Button not working? Paste this into your browser:<br><a href="${esc(href)}" class="ch-link" style="color:${C.primary};word-break:break-all;">${esc(href)}</a></p>`
      }`
      : "";

  const closing = (content.closing ?? [])
    .map(
      (t) =>
        `<p class="ch-ink" style="margin:0 0 12px 0;font-family:${FONT};font-size:15px;line-height:1.6;color:${C.ink};">${esc(t)}</p>`,
    )
    .join("");

  const quietHref = content.quietLink ? safeUrl(content.quietLink.url) : null;
  const quiet =
    content.quietLink && quietHref
      ? `<p class="ch-muted" style="margin:4px 0 0 0;font-family:${FONT};font-size:13px;line-height:1.5;color:${C.muted};"><a href="${esc(quietHref)}" class="ch-link" style="color:${C.muted};text-decoration:underline;">${esc(content.quietLink.label)}</a></p>`
      : "";

  const links: string[] = [];
  const unsub = footer.unsubscribeUrl ? safeUrl(footer.unsubscribeUrl) : null;
  const prefs = footer.preferencesUrl ? safeUrl(footer.preferencesUrl) : null;
  if (unsub) links.push(`<a href="${esc(unsub)}" class="ch-link" style="color:${C.primary};">Unsubscribe</a>`);
  if (prefs) links.push(`<a href="${esc(prefs)}" class="ch-link" style="color:${C.primary};">Manage email preferences</a>`);

  const footerHtml = `<p class="ch-muted" style="margin:0 0 8px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.muted};">${esc(footer.reason)}</p>${
    links.length
      ? `<p class="ch-muted" style="margin:0 0 8px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.muted};">${links.join(" &nbsp;&middot;&nbsp; ")}</p>`
      : ""
  }${
    footer.postalAddress
      ? `<p class="ch-muted" style="margin:0;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.muted};">ClinicalHours, ${esc(footer.postalAddress)}</p>`
      : ""
  }`;

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>${esc(subject)}</title>
<style>${DARK_CSS}</style>
</head>
<body class="ch-body" style="margin:0;padding:0;background-color:${C.paper};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">${esc(content.preheader)}${"&nbsp;&zwnj;".repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="ch-body" style="background-color:${C.paper};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;">
<tr><td class="ch-pad" style="padding:0 4px 16px 4px;">
<span class="ch-brand" style="font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:700;letter-spacing:-0.3px;color:${C.primary};">ClinicalHours</span>
</td></tr>
<tr><td class="ch-card ch-pad" style="background-color:${C.card};border:1px solid ${C.line};border-radius:12px;padding:32px 36px;">
<h1 class="ch-ink" style="margin:0 0 20px 0;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.25;font-weight:700;color:${C.ink};">${esc(content.heading)}</h1>
${content.paragraphs.map(p).join("\n")}
${bullets}
${button}
${closing}
${quiet}
</td></tr>
<tr><td class="ch-pad" style="padding:20px 8px 0 8px;">${footerHtml}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function renderText(content: EmailContent, footer: EmailFooter): string {
  const para = (t: string) => {
    if (!content.formatted) return t;
    const items = listItems(t);
    return items ? items.map((i) => `- ${plainText(i)}`).join("\n") : plainText(t.replace(/\s*\n\s*/g, " "));
  };
  const out: string[] = [content.heading, "", ...content.paragraphs.flatMap((t) => [para(t), ""])];
  if (content.bullets?.length) out.push(...content.bullets.map((b) => `- ${b}`), "");
  const href = content.button ? safeUrl(content.button.url) : null;
  if (content.button && href) out.push(`${content.button.label}: ${href}`, "");
  if (content.closing?.length) out.push(...content.closing.flatMap((t) => [t, ""]));
  const quietHref = content.quietLink ? safeUrl(content.quietLink.url) : null;
  if (content.quietLink && quietHref) out.push(`${content.quietLink.label}: ${quietHref}`, "");
  out.push("--", footer.reason);
  const unsub = footer.unsubscribeUrl ? safeUrl(footer.unsubscribeUrl) : null;
  const prefs = footer.preferencesUrl ? safeUrl(footer.preferencesUrl) : null;
  if (unsub) out.push(`Unsubscribe: ${unsub}`);
  if (prefs) out.push(`Manage email preferences: ${prefs}`);
  if (footer.postalAddress) out.push(`ClinicalHours, ${footer.postalAddress}`);
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
