import type { EmailContent, EmailFooter } from "./types.ts";
import { inlineHtml, listItems, plainText } from "./format.ts";

/**
 * Table-based, inline-styled layout that holds up in Gmail, Apple Mail and Outlook.
 * Brand: Fraunces for headings, Hanken Grotesk for text (the site's fonts, loaded from Google Fonts where the
 * client allows it: Apple Mail, iOS, Outlook for Mac; Gmail falls back to Georgia / the system sans).
 * Light only, in the site's paper / ink / logo-coral tokens from src/index.css. We declare "light only" so
 * clients that honor it keep the brand colors instead of inventing a dark palette.
 */

const C = {
  paper: "#faf8f5",
  card: "#ffffff",
  ink: "#1b202c",
  body: "#2a3040",
  muted: "#5c6270",
  line: "#ebe5dc",
  soft: "#f6efe9",
  primary: "#8d3d35",
  onPrimary: "#ffffff",
};

const FONT = "'Hanken Grotesk',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const DISPLAY = "'Fraunces',Georgia,'Times New Roman',serif";
const LOGO = "https://www.clinicalhours.org/logo.png";
const HOME = "https://www.clinicalhours.org/";

const HEAD_CSS = `
:root{color-scheme:light only;supported-color-schemes:light only}
body{margin:0;padding:0;-webkit-text-size-adjust:100%}
a{color:${C.primary}}
.ch-btn:hover{background-color:#73302a !important}
@media only screen and (max-width:620px){
  .ch-pad{padding-left:24px !important;padding-right:24px !important}
  .ch-h1{font-size:26px !important}
}`;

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
  const text = `font-family:${FONT};font-size:16px;line-height:1.65;color:${C.body};`;
  const linkAttrs = ` style="color:${C.primary};text-decoration:underline;text-underline-offset:2px;"`;

  // Bullets as table rows with a small coral dot: consistent everywhere, unlike <ul> indents.
  const list = (items: string[], render: (i: string) => string) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px 0;">${items
      .map(
        (i) =>
          `<tr><td width="22" valign="top" style="padding:10px 0 0 2px;"><div style="width:6px;height:6px;border-radius:3px;background-color:${C.primary};font-size:0;line-height:0;">&nbsp;</div></td><td style="${text}padding:0 0 10px 0;">${render(i)}</td></tr>`,
      )
      .join("")}</table>`;

  const p = (t: string) => {
    if (content.formatted) {
      const items = listItems(t);
      if (items) return list(items, (i) => inlineHtml(i, linkAttrs));
    }
    const inner = content.formatted ? inlineHtml(t.replace(/\s*\n\s*/g, " "), linkAttrs) : esc(t);
    return `<p style="margin:0 0 18px 0;${text}">${inner}</p>`;
  };

  const bullets = content.bullets?.length ? list(content.bullets, esc) : "";

  const href = content.button ? safeUrl(content.button.url) : null;
  const button =
    content.button && href
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:12px 0 28px 0;"><tr>
<td align="center" bgcolor="${C.primary}" style="border-radius:10px;background-color:${C.primary};">
<a href="${esc(href)}" class="ch-btn" style="display:inline-block;padding:15px 26px;font-family:${FONT};font-size:16px;font-weight:600;line-height:1;letter-spacing:0.1px;color:${C.onPrimary};text-decoration:none;border-radius:10px;background-color:${C.primary};">${esc(content.button.label)}&nbsp;&nbsp;&rarr;</a>
</td></tr></table>${
        // Raw-link fallback only for account mail (verification). Subscription mail keeps its link count low.
        footer.unsubscribeUrl
          ? ""
          : `<p style="margin:0 0 24px 0;font-family:${FONT};font-size:13px;line-height:1.55;color:${C.muted};">Button not working? Paste this into your browser:<br><a href="${esc(href)}" style="color:${C.primary};word-break:break-all;">${esc(href)}</a></p>`
      }`
      : "";

  const closing = content.closing?.length
    ? `<div style="height:1px;line-height:1px;font-size:0;background-color:${C.line};margin:4px 0 22px 0;">&nbsp;</div>${content.closing
        .map((t) => `<p style="margin:0 0 12px 0;font-family:${FONT};font-size:15px;line-height:1.6;color:${C.muted};">${esc(t)}</p>`)
        .join("")}`
    : "";

  const quietHref = content.quietLink ? safeUrl(content.quietLink.url) : null;
  const quiet =
    content.quietLink && quietHref
      ? `<p style="margin:6px 0 0 0;font-family:${FONT};font-size:13px;line-height:1.5;color:${C.muted};"><a href="${esc(quietHref)}" style="color:${C.muted};text-decoration:underline;">${esc(content.quietLink.label)}</a></p>`
      : "";

  const small = `font-family:${FONT};font-size:12px;line-height:1.7;color:${C.muted};`;
  const links: string[] = [];
  const unsub = footer.unsubscribeUrl ? safeUrl(footer.unsubscribeUrl) : null;
  const prefs = footer.preferencesUrl ? safeUrl(footer.preferencesUrl) : null;
  if (unsub) links.push(`<a href="${esc(unsub)}" style="color:${C.muted};text-decoration:underline;">Unsubscribe</a>`);
  if (prefs) links.push(`<a href="${esc(prefs)}" style="color:${C.muted};text-decoration:underline;">Email preferences</a>`);

  const footerHtml = `<p style="margin:0 0 6px 0;${small}">${esc(footer.reason)}</p>${
    links.length ? `<p style="margin:0 0 6px 0;${small}">${links.join(" &nbsp;&middot;&nbsp; ")}</p>` : ""
  }${footer.postalAddress ? `<p style="margin:0;${small}">ClinicalHours &middot; ${esc(footer.postalAddress)}</p>` : ""}`;

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>${esc(subject)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Hanken+Grotesk:wght@400;500;600&display=swap" rel="stylesheet">
<style>${HEAD_CSS}</style>
</head>
<body style="margin:0;padding:0;background-color:${C.paper};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">${esc(content.preheader)}${"&nbsp;&zwnj;".repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.paper}" style="background-color:${C.paper};">
<tr><td align="center" style="padding:36px 12px 48px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;width:100%;">
<tr><td class="ch-pad" style="padding:0 8px 22px 8px;">
<a href="${HOME}" style="text-decoration:none;color:${C.ink};"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle" style="padding-right:4px;"><img src="${LOGO}" width="44" height="44" alt="" style="display:block;border:0;width:44px;height:44px;margin-left:-6px;"></td>
<td valign="middle" style="font-family:${DISPLAY};font-size:21px;font-weight:600;letter-spacing:-0.3px;color:${C.ink};">ClinicalHours</td>
</tr></table></a>
</td></tr>
<tr><td bgcolor="${C.card}" style="background-color:${C.card};border:1px solid ${C.line};border-radius:16px;overflow:hidden;">
<div style="height:4px;line-height:4px;font-size:0;background-color:${C.primary};border-radius:16px 16px 0 0;">&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="ch-pad" style="padding:36px 44px 32px 44px;">
<h1 class="ch-h1" style="margin:0 0 22px 0;font-family:${DISPLAY};font-size:30px;line-height:1.2;font-weight:600;letter-spacing:-0.5px;color:${C.ink};">${esc(content.heading)}</h1>
${content.paragraphs.map(p).join("\n")}
${bullets}
${button}
${closing}
${quiet}
</td></tr></table>
</td></tr>
<tr><td class="ch-pad" style="padding:24px 12px 0 12px;">${footerHtml}</td></tr>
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
