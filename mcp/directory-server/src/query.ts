// Free-text query parser shared by the ChatGPT-style `search` tool and search_opportunities.
// Pulls a US state, 5-digit ZIP, city, program words and status words out of a sentence like
// "teen volunteer programs in Dallas, TX accepting now" and leaves the rest as a facility name.
import { US_STATES } from "./schemas.js";

export interface ParsedQuery {
  query?: string;
  state?: string;
  city?: string;
  zip?: string;
  programs?: string[];
  statuses?: string[];
}

const STATE_NAMES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE",
  "district of columbia": "DC", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA",
  kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ",
  "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR",
  pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT",
  vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "puerto rico": "PR",
};
const NAMES_LONGEST_FIRST = Object.keys(STATE_NAMES).sort((a, b) => b.length - a.length);

// Words that describe the request, not the facility. Removed from the leftover facility-name text.
const FILLER = new Set([
  "a", "an", "the", "in", "near", "around", "at", "for", "of", "to", "me", "my", "i", "find", "search", "show", "list", "get", "any", "some",
  "please", "can", "you", "are", "there", "what", "which", "where", "how", "do", "does", "that", "with", "and", "or", "who", "is", "currently",
  "hospital", "hospitals", "clinic", "clinics", "volunteer", "volunteers", "volunteering", "volunteer", "program", "programs", "opportunity",
  "opportunities", "site", "sites", "position", "positions", "student", "students", "premed", "pre-med", "application", "applications", "apply",
  "teen", "teens", "shadowing", "shadow", "high", "school", "highschool", "accepting", "today", "available", "closed",
  "rolling", "upcoming", "soon", "opening", "year-round", "yearround", "located", "city", "state", "zip", "code", "area",
]);

const tokens = (s: string) => s.split(/[\s,]+/).filter(Boolean);
// City words minus request filler, keeping "City" inside a name ("Kansas City").
const cityWords = (s: string) => tokens(s).filter((w, i) => !FILLER.has(w.toLowerCase()) || (i > 0 && w.toLowerCase() === "city")).join(" ");

export function parseFreeText(input: string): ParsedQuery {
  let text = ` ${input.replace(/[“”"]/g, " ").replace(/\s+/g, " ").trim()} `;
  const out: ParsedQuery = {};

  const zip = /(?<![\d-])(\d{5})(?![\d-])/.exec(text);
  if (zip) { out.zip = zip[1]; text = text.replace(zip[0], " "); }

  // Programs and statuses first so "open" and "teen" never end up in a city or name.
  const programs = new Set<string>();
  if (/\bshadow(ing)?\b/i.test(text)) programs.add("shadowing");
  if (/\bteens?\b|\bhigh[\s-]?school\b/i.test(text)) programs.add("teen_volunteer");
  if (/\bvolunteer(s|ing)?\b/i.test(text)) { programs.add("general_volunteer"); programs.add("student_volunteer"); }
  if (/\bride[\s-]?along\b/i.test(text)) programs.add("ems_ride_along");
  if (programs.size) out.programs = [...programs];

  // Status words only as phrases. Bare "open" or "now" stay part of a facility name ("Open Door Clinic").
  const statuses = new Set<string>();
  const phrase = (re: RegExp, status: string) => { if (re.test(text)) { statuses.add(status); text = text.replace(new RegExp(re.source, "gi"), " "); } };
  phrase(/\b(?:accepting(?: now)?|now accepting|taking applications|open now|currently open)\b/i, "accepting");
  phrase(/\bopening soon\b|\bupcoming\b|\bopens? (?:soon|next)\b/i, "opening_soon");
  phrase(/\brolling\b|\byear[\s-]?round\b/i, "rolling");
  if (/\bclosed\b/i.test(text)) statuses.add("closed");
  if (statuses.size) out.statuses = [...statuses];

  // State. 1) "City, ST" after a comma wins ("Kansas City, MO", "Washington, DC").
  // 2) A full name counts only after in/near/around, or before a comma or the end of the text, and never
  // when it is part of a longer name ("Kansas City", "Indiana University Health"). 3) A trailing "TX".
  let stateAt = -1; let stateLen = 0;
  const isState = (c: string) => (US_STATES as readonly string[]).includes(c);
  const comma = /,\s*([A-Z]{2})(?![A-Za-z])/.exec(text);
  if (comma && isState(comma[1])) {
    out.state = comma[1]; stateAt = comma.index + comma[0].indexOf(comma[1]); stateLen = 2;
  }
  if (!out.state) {
    const claimed: Array<[number, number]> = [];
    let best: { code: string; at: number; len: number } | undefined;
    for (const name of NAMES_LONGEST_FIRST) {
      const re = new RegExp(`(?<![a-z])${name.replace(/ /g, "\\s+")}(?![a-z])`, "gi");
      for (const m of text.matchAll(re)) {
        const at = m.index; const end = at + m[0].length;
        if (claimed.some(([x, y]) => at < y && end > x)) continue;
        claimed.push([at, end]);
        const after = text.slice(end);
        if (/^\s*(?:city|university|univ|health|medical|hospital|college|clinic)\b/i.test(after)) continue;
        const afterOk = /^\s*(?:,|$)/.test(after);
        const beforeOk = /\b(?:in|near|around)\s+$/i.test(text.slice(0, at));
        if ((afterOk || beforeOk) && (!best || at > best.at)) best = { code: STATE_NAMES[name], at, len: m[0].length };
      }
    }
    if (best) { out.state = best.code; stateAt = best.at; stateLen = best.len; }
  }
  if (!out.state) {
    const m = /\s([A-Z]{2})[\s.?!]*$/.exec(text);
    if (m && isState(m[1])) { out.state = m[1]; stateAt = m.index + m[0].indexOf(m[1]); stateLen = 2; }
  }

  // City: "in|near <words>" up to the state or the end, or the words before ", ST".
  if (out.state && stateAt >= 0) {
    const before = text.slice(0, stateAt);
    const after = text.slice(stateAt + stateLen);
    const m = /(?:\b(?:in|near|around)\s+)([A-Za-z.'\s-]{2,40}?)[\s,]*$/i.exec(before);
    const fromComma = /([A-Za-z.'-]+(?:\s+[A-Za-z.'-]+){0,2})\s*,\s*$/.exec(before);
    let city = (m?.[1] ?? fromComma?.[1] ?? "").trim();
    city = cityWords(city);
    if (city.length >= 2) out.city = city.replace(/\b\w/g, (c) => c.toUpperCase());
    text = `${before.replace(m?.[0] ?? fromComma?.[0] ?? "\u0000", " ")} ${after}`;
  } else if (!out.state && !out.zip) {
    const m = /\b(?:in|near)\s+([A-Za-z.'-]+(?:\s+[A-Za-z.'-]+){0,2})\s*$/i.exec(text.trim());
    if (m) {
      const city = cityWords(m[1]);
      if (city.length >= 2) { out.city = city.replace(/\b\w/g, (c) => c.toUpperCase()); text = text.replace(m[0], " "); }
    }
  }

  const rest = tokens(text).filter((w) => !FILLER.has(w.toLowerCase()) && /[a-z0-9]/i.test(w)).join(" ").trim();
  if (rest) out.query = rest.slice(0, 80);
  return out;
}
