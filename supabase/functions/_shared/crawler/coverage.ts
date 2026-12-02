// GENERATED COPY of crawler/src/coverage.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
// Does a fetched page speak for each facility it was fanned out to? Pure and deterministic (no I/O, no LLM).
//
// A system-wide volunteer page ("We are accepting applications!") is linked to every member facility of the system.
// Reading its status as each facility's status was the main accuracy bug: a Waco listing showed Wisconsin apply links.
// A facility only inherits a page's status when the page is about it:
//   facility_page  the page is the facility's own site (same registrable domain as the facility website)
//   sole_member    the page belongs to the facility's own system and that system has exactly one listing
//   named          the page text names the facility (all its distinctive name words) or its city together with its state
//   all_locations  the page says it applies to all locations / campuses
//   unverified     none of the above: the listing shows "unknown" plus a link to the system page, never its status
import { registrableDomain } from "./fanout.ts";

export type Coverage = "facility_page" | "sole_member" | "named" | "all_locations" | "unverified";
export const COVERED: readonly Coverage[] = ["facility_page", "sole_member", "named", "all_locations"];

export interface Member {
  id: string;
  scope: "facility" | "system";
  name: string;
  city: string | null;
  state_code: string | null;
  website_host: string | null;
  /** The member's own system (registrable domain group). A seed link can attach a page of another organisation. */
  system_key?: string | null;
}

/** Words that appear in many facility names and so do not identify one. */
const GENERIC = new Set(("hospital hospitals medical center centers centre health healthcare care clinic clinics system systems " +
  "regional memorial community general university campus main the of and at in for st saint ste inc llc corp corporation " +
  "department dept services service network associates group physicians physician family primary urgent specialty " +
  "rehabilitation rehab behavioral surgical surgery institute children childrens childrens' district county city state " +
  "north south east west northeast northwest southeast southwest central valley mercy sacred heart holy cross " +
  "unit program programs facility site location").split(/\s+/));

const STATE_NAMES: Record<string, string> = {
  AL: "alabama", AK: "alaska", AZ: "arizona", AR: "arkansas", CA: "california", CO: "colorado", CT: "connecticut",
  DE: "delaware", DC: "district of columbia", FL: "florida", GA: "georgia", HI: "hawaii", ID: "idaho", IL: "illinois",
  IN: "indiana", IA: "iowa", KS: "kansas", KY: "kentucky", LA: "louisiana", ME: "maine", MD: "maryland", MA: "massachusetts",
  MI: "michigan", MN: "minnesota", MS: "mississippi", MO: "missouri", MT: "montana", NE: "nebraska", NV: "nevada",
  NH: "new hampshire", NJ: "new jersey", NM: "new mexico", NY: "new york", NC: "north carolina", ND: "north dakota",
  OH: "ohio", OK: "oklahoma", OR: "oregon", PA: "pennsylvania", RI: "rhode island", SC: "south carolina", SD: "south dakota",
  TN: "tennessee", TX: "texas", UT: "utah", VT: "vermont", VA: "virginia", WA: "washington", WV: "west virginia",
  WI: "wisconsin", WY: "wyoming", PR: "puerto rico",
};

const norm = (s: string): string => ` ${s.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;

/** Words of a facility name that identify it: not generic, not the system's own brand, at least 3 letters. */
export function nameTokens(name: string, systemKey: string | null): string[] {
  const labels = (systemKey ?? "").toLowerCase().split(".")[0].split(/[^a-z0-9]+/).filter((l) => l.length >= 3);
  // "apla" is the brand of aplahealth.org: a name word that is a prefix of (or starts with) the system's label says nothing
  const isBrand = (t: string) => labels.some((l) => l === t || l.startsWith(t) || t.startsWith(l));
  return [...new Set(norm(name).trim().split(" ").filter((t) => t.length >= 3 && !/^\d+$/.test(t) && !GENERIC.has(t) && !isBrand(t)))];
}

/** "for all of our locations", "at any campus", "across every hospital": the page says its status covers everywhere. */
const ALL_LOCATIONS = /\b(?:at|across|for|in|to|from)\s+(?:all|any|each|every)(?:\s+of)?(?:\s+(?:our|the))?(?:\s+[a-z-]+){0,2}\s+(?:locations?|campus(?:es)?|hospitals?|facilit(?:y|ies)|sites?|clinics?)\b/i;
export const statesAllLocations = (text: string): boolean => ALL_LOCATIONS.test(text);

function mentionsState(raw: string, hay: string, code: string | null): boolean {
  if (!code) return false;
  const full = STATE_NAMES[code.toUpperCase()];
  if (full && hay.includes(` ${full} `)) return true;
  return new RegExp(`,\\s*${code.toUpperCase()}\\b|\\b${code.toUpperCase()}\\s+\\d{5}\\b`).test(raw);
}

export function computeCoverage(members: Member[], text: string, title: string, systemKey: string | null, pageHost: string): Map<string, Coverage> {
  const out = new Map<string, Coverage>();
  const raw = `${title}\n${text}`;
  const hay = norm(raw);
  const all = statesAllLocations(raw);
  const pageDomain = registrableDomain(pageHost);
  for (const m of members) {
    let c: Coverage = "unverified";
    if (m.scope === "facility" && m.website_host && registrableDomain(m.website_host) === pageDomain) c = "facility_page";
    else if (m.scope === "system" && m.system_key && m.system_key === systemKey && members.filter((x) => x.system_key === systemKey).length === 1) c = "sole_member";
    else {
      // A facility-scope link is an exact-name match from the application_links search: its name words count even when they
      // are also the system's brand (Parkland Memorial Hospital on parklandhealth.org), but the page must still name it.
      const toks = nameTokens(m.name, m.scope === "facility" ? null : systemKey);
      const city = m.city ? norm(m.city) : "";
      // A name whose only distinctive words are the facility's own city ("Beverly Hospital", "Huntsville Memorial Hospital")
      // would also match a page about another town of that name, so it needs the state, or the facility's own domain.
      const cityWords = new Set(city.trim().split(" "));
      const cityOnly = toks.length > 0 && toks.every((t) => cityWords.has(t));
      const sameSite = !!m.website_host && registrableDomain(m.website_host) === pageDomain;
      const cityAndState = city.trim().length >= 4 && hay.includes(city) && mentionsState(raw, hay, m.state_code);
      const tokensPresent = toks.length > 0 && toks.every((t) => hay.includes(` ${t} `));
      if (tokensPresent && (!cityOnly || sameSite || cityAndState)) c = "named";
      else if (cityAndState) c = "named";
      else if (all && (m.system_key === systemKey || sameSite)) c = "all_locations";
    }
    out.set(m.id, c);
  }
  return out;
}
