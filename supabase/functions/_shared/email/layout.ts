import type { EmailContent, EmailFooter } from "./types.ts";
import { inlineHtml, listItems, plainText } from "./format.ts";

/**
 * Table-based, inline-styled layout that holds up in Gmail, Apple Mail and Outlook.
 * A white card on the site's paper background: logo and name on top, the message, then one solid button
 * in the brand color right under the text it belongs to. Small print sits below the card.
 * Fonts are the site's own files (public/fonts, same Fraunces and Hanken Grotesk the site self-hosts), loaded
 * where the client allows it (Apple Mail, iOS, Outlook for Mac); Gmail falls back to Georgia / the system sans.
 * Light only, in the site tokens from src/index.css.
 */

const C = {
  /** Page background: the site's paper tone. */
  page: "#faf8f5",
  bg: "#ffffff",
  ink: "#1b202c",
  body: "#2a3040",
  muted: "#5c6270",
  line: "#ebe5dc",
  primary: "#8d3d35",
  /** Card border, a step darker than the hairline so the card reads on paper. */
  edge: "#e6dfd5",
};

const FONT = "'Hanken Grotesk',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const DISPLAY = "'Fraunces',Georgia,'Times New Roman',serif";
const SITE = "https://www.clinicalhours.org";

const HEAD_CSS = `
@font-face{font-family:'Fraunces';font-style:normal;font-weight:100 900;src:url(${SITE}/fonts/fraunces.woff2) format('woff2')}
@font-face{font-family:'Hanken Grotesk';font-style:normal;font-weight:100 900;src:url(${SITE}/fonts/hanken-grotesk.woff2) format('woff2')}
:root{color-scheme:light only;supported-color-schemes:light only}
body{margin:0;padding:0;-webkit-text-size-adjust:100%}
@media only screen and (max-width:620px){
  .ch-pad{padding-left:22px !important;padding-right:22px !important}
  .ch-h1{font-size:24px !important}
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


export function renderHtml(content: EmailContent, footer: EmailFooter, subject: string): string {
  const text = `font-family:${FONT};font-size:16px;line-height:1.65;color:${C.body};`;
  const linkAttrs = ` style="color:${C.primary};text-decoration:underline;text-underline-offset:2px;"`;

  const list = (items: string[], render: (i: string) => string) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px 0;">${items
      .map(
        (i) =>
          `<tr><td width="22" valign="top" style="padding:10px 0 0 2px;"><div style="width:6px;height:6px;border-radius:3px;background-color:${C.primary};font-size:0;line-height:0;">&nbsp;</div></td><td style="${text}padding:0 0 12px 0;">${render(i)}</td></tr>`,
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

  const closing = (content.closing ?? [])
    .map((t) => `<p style="margin:0 0 10px 0;font-family:${FONT};font-size:14px;line-height:1.6;color:${C.muted};">${esc(t)}</p>`)
    .join("");

  // Brand row on top of the card: logo and name, linked to the site.
  const brand = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px 0;"><tr>
<td valign="middle" style="padding:0 10px 0 0;"><a href="${SITE}/"><img src="${SITE}/logo.png" width="36" height="36" alt="" style="display:block;border:0;width:36px;height:36px;margin-left:-4px;"></a></td>
<td valign="middle"><a href="${SITE}/" style="font-family:${DISPLAY};font-size:18px;line-height:1.2;font-weight:600;letter-spacing:-0.2px;color:${C.ink};text-decoration:none;">ClinicalHours</a></td>
</tr></table>`;

  // The one call to action: a solid button (the cell carries the color, so it survives Outlook).
  const href = content.button ? safeUrl(content.button.url) : null;
  const button =
    content.button && href
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 26px 0;"><tr>
<td align="center" bgcolor="${C.primary}" style="background-color:${C.primary};border-radius:8px;"><a href="${esc(href)}" class="ch-cta" style="display:inline-block;padding:13px 26px;font-family:${FONT};font-size:16px;line-height:1.25;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">${esc(content.button.label)}</a></td>
</tr></table>`
      : "";
  // Raw-link fallback only for account mail (verification, password reset).
  const rawLink =
    content.button && href && !footer.unsubscribeUrl
      ? `<p style="margin:14px 0 0 0;font-family:${FONT};font-size:13px;line-height:1.55;color:${C.muted};">Button not working? Paste this into your browser:<br><a href="${esc(href)}" style="color:${C.primary};word-break:break-all;">${esc(href)}</a></p>`
      : "";

  const quietHref = content.quietLink ? safeUrl(content.quietLink.url) : null;
  const quiet =
    content.quietLink && quietHref
      ? `<p style="margin:16px 0 0 0;font-family:${FONT};font-size:13px;line-height:1.5;color:${C.muted};"><a href="${esc(quietHref)}" style="color:${C.muted};text-decoration:underline;">${esc(content.quietLink.label)}</a></p>`
      : "";

  const small = `font-family:${FONT};font-size:12px;line-height:1.7;color:${C.muted};`;
  const links: string[] = [];
  const unsub = footer.unsubscribeUrl ? safeUrl(footer.unsubscribeUrl) : null;
  const prefs = footer.preferencesUrl ? safeUrl(footer.preferencesUrl) : null;
  if (unsub) links.push(`<a href="${esc(unsub)}" style="color:${C.muted};text-decoration:underline;">Unsubscribe</a>`);
  if (prefs) links.push(`<a href="${esc(prefs)}" style="color:${C.muted};text-decoration:underline;">Email preferences</a>`);
  const footerHtml = `<p style="margin:0 0 4px 0;${small}">${esc(footer.reason)}</p>${links.length ? `<p style="margin:0;${small}">${links.join(" &nbsp;&middot;&nbsp; ")}</p>` : ""}`;

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>${esc(subject)}</title>
<style>${HEAD_CSS}</style>
</head>
<body style="margin:0;padding:0;background-color:${C.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">${esc(content.preheader)}${"&nbsp;&zwnj;".repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background-color:${C.page};">
<tr><td align="center" style="padding:32px 12px 40px 12px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;">
<tr><td class="ch-pad" bgcolor="${C.bg}" style="background-color:${C.bg};border:1px solid ${C.edge};border-radius:14px;padding:36px 40px 34px 40px;">
${brand}
<h1 class="ch-h1" style="margin:0 0 20px 0;font-family:${DISPLAY};font-size:28px;line-height:1.2;font-weight:600;letter-spacing:-0.5px;color:${C.ink};">${esc(content.heading)}</h1>
${content.paragraphs.map(p).join("\n")}
${bullets}
${button}
${closing}
${rawLink}
${quiet}
</td></tr>
<tr><td class="ch-pad" style="padding:22px 40px 0 40px;">${footerHtml}</td></tr>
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
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
