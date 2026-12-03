// GENERATED COPY of crawler/src/classify/contact.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
// Deterministic pick of ONE volunteer-office email from a page: mailto links and plain or lightly obfuscated addresses.
// Pure: no network, no LLM. Prefers no answer over a wrong one: an address is kept only when it looks volunteer related
// (local part or nearby words) and sits on the hospital's own domain (or a volunteer platform the page's office uses).

export interface MailtoLink { email: string; text: string; context: string }
export interface VolunteerEmail { email: string; source: "mailto" | "text" }

const VOLUNTEER_WORDS = /\b(?:volunteers?|volunteering|volunteerism|auxiliary|auxilian|student|shadow(?:ing)?|intern(?:ship)?s?)\b/i;
// Local parts are one token ("volunteerservices"), so test without word boundaries.
const VOLUNTEER_LOCAL = /volunteer|volserv|volsvc|auxiliar|auxilian|student|shadow|intern(?!al)/i;

const REJECT_LOCAL = /^(?:no[-_.]?reply|do[-_.]?not[-_.]?reply|donotreply|noreply|mailer[-_.]?daemon|postmaster|webmaster|web|website|privacy|compliance|security|abuse|legal|billing|accounts?[-_.]?(?:payable|receivable)|ap|ar|invoices?|payroll|media|press|news|pr|marketing|communications?|publicrelations|foundation|giving|donations?|development)$/i;
const JOB_LOCAL = /^(?:careers?|hr|jobs?|recruit(?:ing|er|ers|ment)?|employment|talent|talentacquisition|humanresources|hiring)\b/i;

const BAD_TLD = /^(?:png|jpe?g|gif|svg|webp|avif|bmp|ico|css|js|mjs|json|woff2?|ttf|eot|map|pdf|html?|php|aspx?)$/i;

// Free mail and shared hosts say nothing about which hospital an address belongs to.
const FREE_MAIL = /^(?:gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|aol|icloud|me|mac|comcast|verizon|att|sbcglobal|protonmail|proton|mail|gmx|zoho)\.[a-z]{2,3}(?:\.[a-z]{2})?$/i;
// Volunteer platforms that run a hospital's office mailbox (only accepted when the address is clearly volunteer related).
const PLATFORM_DOMAINS = /(?:^|\.)(?:volgistics\.com|volunteerhub\.com|betterimpact\.com|galaxydigital\.com|givepulse\.com|samaritan\.com|volunteermatch\.org)$/i;

const SECOND_LEVEL = new Set(["co", "com", "org", "net", "edu", "gov", "ac", "or", "ne", "nhs"]);

/** Registrable domain by a small rule (last two labels; three after co.uk-style endings). No public-suffix list needed for US hospitals. */
export function registrableDomain(host: string): string {
  const labels = host.toLowerCase().replace(/\.$/, "").split(".").filter(Boolean);
  if (labels.length <= 2) return labels.join(".");
  const tld = labels[labels.length - 1], sld = labels[labels.length - 2];
  const n = tld.length === 2 && SECOND_LEVEL.has(sld) ? 3 : 2;
  return labels.slice(-n).join(".");
}

/** "stlukes.org" and "stlukeshealth.org": the same organisation under two names. One label must start with the other (5+ letters). */
function sameOrganisation(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.split(".")[0], lb = b.split(".")[0];
  const [short, long] = la.length <= lb.length ? [la, lb] : [lb, la];
  return short.length >= 5 && long.startsWith(short) && a.split(".").slice(1).join(".") === b.split(".").slice(1).join(".");
}

const AT = String.raw`\s*[\[\(\{<]\s*at\s*[\]\)\}>]\s*`;
const DOT = String.raw`\s*[\[\(\{<]\s*dot\s*[\]\)\}>]\s*`;

/** "name [at] host [dot] org" and "(at)", "{at}", "<dot>" forms become real addresses. Bracketed words only: a plain " at " is just English. */
export function deobfuscate(text: string): string {
  if (!/[\[\(\{<]\s*at\s*[\]\)\}>]/i.test(text)) return text;
  return text
    .replace(new RegExp(`([A-Za-z0-9._%+-])${AT}(?=[A-Za-z0-9])`, "gi"), "$1@")
    .replace(new RegExp(`(@[A-Za-z0-9.-]*[A-Za-z0-9])${DOT}`, "gi"), "$1.")
    .replace(new RegExp(`(@[A-Za-z0-9.-]*[A-Za-z0-9])${DOT}`, "gi"), "$1.");   // second pass: each match consumes its own prefix
}

const EMAIL_RE = /[A-Za-z0-9][A-Za-z0-9._%+-]{0,63}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+/g;

/** A clean lowercase address, or null for anything that is not a plausible mailbox (asset names like logo@2x.png, bad TLDs). */
export function cleanEmail(raw: string): string | null {
  let e = raw.trim().toLowerCase().replace(/[.,;:)>\]'"]+$/, "");
  const at = e.lastIndexOf("@");
  if (at < 1) return null;
  const local = e.slice(0, at), host = e.slice(at + 1);
  const labels = host.split(".");
  const tld = labels[labels.length - 1];
  if (!/^[a-z]{2,24}$/.test(tld) || BAD_TLD.test(tld)) return null;
  if (/^\d+x$/.test(local.split("@")[0]) || /@\d+x\./.test(e)) return null;       // retina asset names: icon@2x.png
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..") || host.includes("..")) return null;
  if (e.length > 100) return null;
  return e;
}

interface Candidate { email: string; source: "mailto" | "text"; context: string; order: number }

const CONTEXT_RADIUS = 140;

function candidates(text: string, mailtos: MailtoLink[]): Candidate[] {
  const out: Candidate[] = [];
  let order = 0;
  for (const m of mailtos) {
    const email = cleanEmail(m.email);
    if (email) out.push({ email, source: "mailto", context: `${m.text} ${m.context}`, order: order++ });
  }
  const t = deobfuscate(text);
  for (const m of t.matchAll(EMAIL_RE)) {
    const email = cleanEmail(m[0]);
    if (!email) continue;
    const i = m.index!;
    out.push({ email, source: "text", context: t.slice(Math.max(0, i - CONTEXT_RADIUS), i + m[0].length + CONTEXT_RADIUS), order: order++ });
  }
  return out;
}

function score(c: Candidate, host: string): number | null {
  const [local, domain] = c.email.split("@");
  const volunteerLocal = VOLUNTEER_LOCAL.test(local);
  const volunteerContext = VOLUNTEER_WORDS.test(c.context);
  if (REJECT_LOCAL.test(local)) return null;
  if (JOB_LOCAL.test(local) && !volunteerLocal) return null;
  // A role mailbox (volunteer@, auxiliary@...) always qualifies. A staff member's own address (jane.doe@) qualifies only when
  // the page itself presents it as the volunteer contact (volunteer words around it) and it is on the facility's own domain
  // (owner decision 2026-12-03: show the coordinator's published work email). Role mailboxes still win on score.
  if (!volunteerLocal && !volunteerContext) return null;
  if (FREE_MAIL.test(registrableDomain(domain))) return null;

  const mine = registrableDomain(host), theirs = registrableDomain(domain);
  const platform = PLATFORM_DOMAINS.test(domain);
  const related = sameOrganisation(mine, theirs);
  if (!related && !(platform && volunteerLocal)) return null;

  let s = 0;
  if (volunteerLocal) s += 10;
  if (volunteerContext) s += 5;
  if (c.source === "mailto") s += 2;
  if (related) s += 3;
  // "contact" boxes beat a stray mention
  if (/\b(?:contact|email|e-mail|questions|inquiries|office|coordinator|manager|director)\b/i.test(c.context)) s += 1;
  return s;
}

/** The best volunteer-office address on the page, or null. `host` is the page's own hostname (final URL). */
export function extractVolunteerEmail(text: string, mailtos: MailtoLink[], host: string): VolunteerEmail | null {
  let best: { c: Candidate; s: number } | null = null;
  const seen = new Map<string, "mailto" | "text">();
  for (const c of candidates(text, mailtos)) {
    const prior = seen.get(c.email);
    if (prior === "mailto" || prior === c.source) continue;            // an address's first mailto wins; repeats add nothing
    seen.set(c.email, c.source);
    const s = score(c, host);
    if (s === null) continue;
    if (!best || s > best.s || (s === best.s && c.order < best.c.order)) best = { c, s };
  }
  if (!best) return null;
  // If the best address also appears as a mailto link anywhere, say so.
  const source = seen.get(best.c.email) === "mailto" ? "mailto" : best.c.source;
  return { email: best.c.email, source };
}
