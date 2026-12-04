// GENERATED COPY of crawler/src/classify/platforms.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
// Volunteer-management / application platform detection by href or src substring (high precision),
// plus a few open/closed text signals that are only trusted on the platform's own hosted pages.
import type { Link } from "../types.ts";

export interface Platform {
  id: string;
  /** Tested against the full URL (lowercased). */
  re: RegExp;
  /** Generic portals (job boards, form builders) host unrelated things: only count them when the anchor text/href mentions volunteering. */
  weak?: boolean;
}

export const PLATFORMS: Platform[] = [
  { id: "volgistics", re: /volgistics\.com/ },
  { id: "volunteerhub", re: /volunteerhub\.com/ },
  { id: "galaxydigital", re: /galaxydigital\.com|(?:^|[/.])getconnected\./ },
  { id: "betterimpact", re: /betterimpact\.com|myimpactpage\.com/ },
  { id: "vsys", re: /vsys(?:live|web)?\.(?:com|net|live)/ },
  { id: "givepulse", re: /givepulse\.com/ },
  { id: "volunteerlocal", re: /volunteerlocal\.com/ },
  { id: "samaritan", re: /samaritan(?:technologies)?\.com|samaritan\.(?:app|io)/ },
  { id: "myworkdayjobs", re: /myworkdayjobs\.com/, weak: true },
  { id: "icims", re: /icims\.com/, weak: true },
  { id: "taleo", re: /taleo\.net/, weak: true },
  { id: "signupgenius", re: /signupgenius\.com/, weak: true },
  { id: "google_forms", re: /forms\.gle\/|docs\.google\.com\/forms/, weak: true },
  { id: "jotform", re: /(?:^|[/.])jotform\.com/, weak: true },
  { id: "formstack", re: /formstack\.com/, weak: true },
  { id: "ms_forms", re: /forms\.office\.com|forms\.microsoft\.com/, weak: true },
];

const VOLUNTEER_WORDS = /volunteer|shadow|student|teen|junior|intern/i;
const APPLY_TEXT = /appl(?:y|ication)|regist|sign[ -]?up|get started|join|volunteer/i;

export interface PlatformHit { platform: Platform; link: Link }

/** All platform links, in document order. */
export function detectPlatforms(links: Link[]): PlatformHit[] {
  const hits: PlatformHit[] = [];
  for (const link of links) {
    const url = link.href.toLowerCase();
    for (const p of PLATFORMS) {
      if (!p.re.test(url)) continue;
      if (p.weak && !VOLUNTEER_WORDS.test(`${link.text} ${url}`)) continue;
      hits.push({ platform: p, link });
      break;
    }
  }
  return hits;
}

/** The platform a page URL itself lives on (an apply portal fetched directly), if any. */
export function platformOfUrl(url: string): Platform | null {
  const u = url.toLowerCase();
  return PLATFORMS.find((p) => p.re.test(u)) ?? null;
}

/** Best apply link among platform hits: prefer anchors whose text reads like an apply action. */
export function bestApplyLink(hits: PlatformHit[]): Link | null {
  if (!hits.length) return null;
  return (hits.find((h) => APPLY_TEXT.test(h.link.text))?.link ?? hits[0].link);
}

// Platform-hosted pages say the same things in a stock way. Only applied when the fetched URL is on that platform.
export interface PlatformSignals { closed: RegExp[]; open: RegExp[] }
export const PLATFORM_SIGNALS: Record<string, PlatformSignals> = {
  volgistics: {
    closed: [/not (?:currently )?accepting (?:any )?new (?:volunteer )?(?:applications|registrations)/i],
    open: [/(?:complete|submit) (?:the|our|an?) (?:volunteer )?application (?:form )?below/i],
  },
  volunteerhub: {
    closed: [/registration (?:is )?(?:currently )?closed/i, /no (?:open )?registrations? (?:are )?available/i],
    open: [],
  },
  galaxydigital: {
    closed: [/there are (?:currently )?no (?:open )?(?:volunteer )?opportunities (?:available|listed)/i],
    open: [],
  },
  betterimpact: {
    closed: [/applications? (?:are|is) (?:currently )?not being accepted/i],
    open: [/apply (?:now )?to (?:become|be) a volunteer/i],
  },
};
