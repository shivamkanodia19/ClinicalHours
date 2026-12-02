/**
 * Allow-list sanitizer for rich-text email bodies that are previewed in the app. Anything not listed is
 * unwrapped (children kept) or removed; links may only be http(s), mailto or tel.
 */
const ALLOWED_TAGS = new Set([
  "a", "b", "strong", "i", "em", "u", "p", "br", "div", "span", "ul", "ol", "li", "blockquote",
  "h1", "h2", "h3", "h4", "hr", "table", "thead", "tbody", "tr", "td", "th", "img",
]);
const DROP_WITH_CONTENT = new Set([
  "script", "style", "iframe", "object", "embed", "svg", "math", "form", "input", "button", "textarea", "select", "link", "meta", "base", "noscript", "template",
]);
const ALLOWED_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href", "title"]),
  img: new Set(["src", "alt", "width", "height"]),
  td: new Set(["colspan", "rowspan"]),
  th: new Set(["colspan", "rowspan"]),
};
const SAFE_LINK = /^(https?:|mailto:|tel:)/i;

function safeUrl(value: string, allowData: boolean): boolean {
  // Strip whitespace/control characters browsers ignore inside a scheme ("java\tscript:").
  // eslint-disable-next-line no-control-regex
  const v = value.replace(/[\u0000- ]/g, "");
  if (SAFE_LINK.test(v)) return true;
  if (allowData) return /^https:/i.test(v);
  return false;
}

export function sanitizeRichHtml(value: string, fallback = ""): string {
  const doc = new DOMParser().parseFromString(value, "text/html");

  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      const tag = child.tagName.toLowerCase();
      if (DROP_WITH_CONTENT.has(tag)) {
        child.remove();
        continue;
      }
      walk(child);
      if (!ALLOWED_TAGS.has(tag)) {
        child.replaceWith(...Array.from(child.childNodes));
        continue;
      }
      const allowed = ALLOWED_ATTRS[tag] ?? new Set<string>();
      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        if (!allowed.has(name)) {
          child.removeAttribute(attr.name);
        } else if ((name === "href" && !safeUrl(attr.value, false)) || (name === "src" && !safeUrl(attr.value, true))) {
          child.removeAttribute(attr.name);
        }
      }
      if (tag === "a") {
        child.setAttribute("rel", "noopener noreferrer nofollow");
        child.setAttribute("target", "_blank");
      }
    }
  };
  walk(doc.body);
  return doc.body.innerHTML || fallback;
}
