import { US_STATE_ABBREVIATIONS } from "@/lib/data/usStates";

/** Forgiving suggestion matching for the school and major pickers (the browser's own datalist only does exact substrings). */

const STOP = new Set(["of", "the", "at", "in", "and", "for"]);

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const words = (s: string): string[] => norm(s).split(" ").filter(Boolean);

/** "University of Illinois Chicago" -> "uic"; "Ohio State University" -> "osu". */
export function initials(option: string): string {
  return words(option)
    .filter((w) => !STOP.has(w))
    .map((w) => w[0])
    .join("");
}

/** Common short forms that initials alone do not produce. */
const ALIASES: Record<string, string[]> = {
  "Pennsylvania State University": ["penn state", "psu"],
  "University of Pennsylvania": ["upenn", "penn"],
  "Massachusetts Institute of Technology": ["mit"],
  "California Institute of Technology": ["caltech"],
  "Georgia Institute of Technology": ["georgia tech"],
  "Virginia Tech": ["vt", "virginia polytechnic"],
  "University of Illinois Urbana-Champaign": ["uiuc", "illinois", "u of i"],
  "University of Illinois Chicago": ["uic", "illinois chicago"],
  "University of Texas at Austin": ["ut austin", "ut", "texas austin", "utaustin"],
  "University of Texas at Dallas": ["ut dallas", "utd", "ut", "texas dallas"],
  "University of Texas at San Antonio": ["ut san antonio", "utsa", "ut", "texas san antonio"],
  "University of Texas at Arlington": ["ut arlington", "uta", "ut", "texas arlington"],
  "University of Texas at El Paso": ["utep", "ut el paso", "ut"],
  "University of Texas Rio Grande Valley": ["utrgv", "ut rio grande valley", "ut"],
  "University of Texas at Tyler": ["ut tyler", "uttyler", "ut"],
  "University of California, Los Angeles": ["ucla", "uc los angeles", "uc"],
  "University of California, Berkeley": ["cal", "uc berkeley", "ucb", "uc"],
  "University of California, San Diego": ["ucsd", "uc san diego", "uc"],
  "University of California, Davis": ["ucd", "uc davis", "uc"],
  "University of California, Irvine": ["uci", "uc irvine", "uc"],
  "University of California, Santa Barbara": ["ucsb", "uc santa barbara", "uc"],
  "University of California, Santa Cruz": ["ucsc", "uc santa cruz", "uc"],
  "University of California, Riverside": ["ucr", "uc riverside", "uc"],
  "University of California, Merced": ["ucm", "uc merced", "uc"],
  "University of California, San Francisco": ["ucsf", "uc san francisco", "uc"],
  "California State University, Long Beach": ["csulb", "long beach state", "csu", "cal state long beach"],
  "California State University, Fullerton": ["csuf", "cal state fullerton", "csu"],
  "California State University, Northridge": ["csun", "cal state northridge", "csu"],
  "California State University, Sacramento": ["csus", "sac state", "cal state sacramento", "csu"],
  "California State University, Los Angeles": ["csula", "cal state la", "cal state los angeles", "csu"],
  "California State University, Fresno": ["fresno state", "cal state fresno", "csu"],
  "California State University, San Marcos": ["csusm", "cal state san marcos", "csu"],
  "California State University, East Bay": ["csueb", "cal state east bay", "csu"],
  "San Francisco State University": ["sfsu", "sf state", "csu"],
  "San Jose State University": ["sjsu", "san jose state", "csu"],
  "San Diego State University": ["sdsu", "san diego state", "csu"],
  "California Polytechnic State University, San Luis Obispo": ["cal poly", "cal poly slo", "calpoly", "csu"],
  "Stony Brook University": ["suny stony brook", "sbu", "suny"],
  "Binghamton University": ["suny binghamton", "suny"],
  "University at Buffalo": ["suny buffalo", "ub", "suny"],
  "University at Albany": ["suny albany", "suny"],
  "Hunter College": ["cuny hunter", "cuny"],
  "Baruch College": ["cuny baruch", "cuny"],
  "Brooklyn College": ["cuny brooklyn", "cuny"],
  "Queens College": ["cuny queens", "cuny"],
  "City College of New York": ["ccny", "cuny city college", "cuny"],
  "John Jay College of Criminal Justice": ["john jay", "cuny john jay", "cuny"],
  "Washington University in St. Louis": ["wustl", "wash u", "washu"],
  "University of Michigan": ["umich"],
  "University of North Carolina at Chapel Hill": ["unc", "unc chapel hill"],
  "Texas A&M University": ["tamu", "a&m", "aggies"],
};

/** State (two-letter) for schools whose name does not say it. Names that contain a state ("University of Utah") are read from the name. */
const SCHOOL_STATE: Record<string, string> = {
  "Rice University": "TX", "Baylor University": "TX", "Carnegie Mellon University": "PA", "Duke University": "NC", "Wake Forest University": "NC",
  "Emory University": "GA", "Harvard University": "MA", "Boston University": "MA", "Boston College": "MA", "Northeastern University": "MA",
  "Tufts University": "MA", "Brown University": "RI", "Yale University": "CT", "Columbia University": "NY", "Cornell University": "NY",
  "New York University": "NY", "Fordham University": "NY", "University of Rochester": "NY", "Johns Hopkins University": "MD",
  "Georgetown University": "DC", "George Washington University": "DC", "Howard University": "DC", "Princeton University": "NJ",
  "Rutgers University": "NJ", "Rutgers University-Newark": "NJ", "Drexel University": "PA", "Temple University": "PA", "Villanova University": "PA",
  "University of Pittsburgh": "PA", "Purdue University": "IN", "University of Notre Dame": "IN", "Northwestern University": "IL",
  "University of Chicago": "IL", "DePaul University": "IL", "Loyola University Chicago": "IL", "Vanderbilt University": "TN",
  "Auburn University": "AL", "Clemson University": "SC", "Tulane University": "LA", "University of Miami": "FL", "Dartmouth College": "NH",
  "Case Western Reserve University": "OH", "University of Cincinnati": "OH", "Virginia Tech": "VA", "Wayne State University": "MI",
  "Washington University in St. Louis": "MO", "Stanford University": "CA", "Santa Clara University": "CA", "University of Southern California": "CA",
  "Iowa State University": "IA", "Brigham Young University": "UT", "Stony Brook University": "NY", "Binghamton University": "NY",
  "University at Buffalo": "NY", "University at Albany": "NY", "Hunter College": "NY", "Baruch College": "NY", "Brooklyn College": "NY",
  "Queens College": "NY", "City College of New York": "NY", "John Jay College of Criminal Justice": "NY", "University of Houston": "TX",
  "San Francisco State University": "CA", "San Jose State University": "CA", "San Diego State University": "CA",
  "California Polytechnic State University, San Luis Obispo": "CA",
};

/** The state a school is in (code), from the table above or the state name in its name, or null. */
export function schoolState(option: string): string | null {
  if (SCHOOL_STATE[option]) return SCHOOL_STATE[option];
  const n = norm(option);
  let best: { name: string; code: string } | null = null;
  for (const [name, code] of Object.entries(US_STATE_ABBREVIATIONS)) {
    const key = norm(name);
    if ((n === key || n.includes(` ${key}`) || n.startsWith(`${key} `) || n.endsWith(` ${key}`)) && (!best || key.length > best.name.length)) best = { name: key, code };
  }
  return best?.code ?? null;
}

/** Two-letter code for a state typed as "TX", "Texas" or "texas". */
function toStateCode(state: string | null | undefined): string | null {
  const s = (state ?? "").trim();
  if (!s) return null;
  if (/^[a-z]{2}$/i.test(s)) return s.toUpperCase();
  return US_STATE_ABBREVIATIONS[Object.keys(US_STATE_ABBREVIATIONS).find((k) => k.toLowerCase() === s.toLowerCase()) ?? ""] ?? null;
}

/**
 * Up to `limit` options for what the student typed. Matches case-insensitively on: every typed word starting a word of the
 * option ("ohio state", "illinois chicago"), known short names ("penn state", "ut", "uc"), initials ("uic", "osu"), then plain substrings. Pass the student's
 * state to put schools in that state first.
 * An exact match is not suggested back (nothing to fix).
 */
export function suggestOptions(query: string, options: readonly string[], limit = 6, homeState?: string | null): string[] {
  const q = norm(query);
  if (!q) return [];
  const home = toStateCode(homeState);
  const qWords = q.split(" ");
  const scored: { opt: string; score: number }[] = [];
  for (const opt of options) {
    const n = norm(opt);
    if (n === q) continue;
    const ow = n.split(" ");
    let score = 0;
    if (n.startsWith(q)) score = 100;
    else if ((ALIASES[opt] ?? []).some((a) => norm(a) === q)) score = 90;
    else if (initials(opt) === q.replace(/\s/g, "")) score = 85;
    else if (qWords.every((w) => ow.some((x) => x.startsWith(w)))) score = 70;
    else if (n.includes(q)) score = 50;
    else if (q.length >= 3 && initials(opt).startsWith(q.replace(/\s/g, ""))) score = 40;
    // A student's own state breaks ties toward schools they are likely to mean ("UT" in Texas is not Tennessee).
    if (score && home && schoolState(opt) === home) score += 12;
    if (score) scored.push({ opt, score: score - Math.min(opt.length, 60) / 100 });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.opt);
}
