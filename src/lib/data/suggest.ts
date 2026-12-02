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
  "University of Texas at Austin": ["ut austin", "ut", "texas austin"],
  "University of California, Los Angeles": ["ucla"],
  "University of California, Berkeley": ["cal", "uc berkeley"],
  "Washington University in St. Louis": ["wustl", "wash u", "washu"],
  "University of Michigan": ["umich"],
  "University of North Carolina at Chapel Hill": ["unc", "unc chapel hill"],
  "Texas A&M University": ["tamu", "a&m", "aggies"],
};

/**
 * Up to `limit` options for what the student typed. Matches case-insensitively on: every typed word starting a word of the
 * option ("ohio state", "illinois chicago"), initials ("uic", "osu"), known short names ("penn state"), then plain substrings.
 * An exact match is not suggested back (nothing to fix).
 */
export function suggestOptions(query: string, options: readonly string[], limit = 6): string[] {
  const q = norm(query);
  if (!q) return [];
  const qWords = q.split(" ");
  const scored: { opt: string; score: number }[] = [];
  for (const opt of options) {
    const n = norm(opt);
    if (n === q) continue;
    const ow = n.split(" ");
    let score = 0;
    if (n.startsWith(q)) score = 100;
    else if (initials(opt) === q.replace(/\s/g, "")) score = 90;
    else if ((ALIASES[opt] ?? []).some((a) => norm(a) === q)) score = 90;
    else if (qWords.every((w) => ow.some((x) => x.startsWith(w)))) score = 70;
    else if (n.includes(q)) score = 50;
    else if (q.length >= 3 && initials(opt).startsWith(q.replace(/\s/g, ""))) score = 40;
    if (score) scored.push({ opt, score: score - Math.min(opt.length, 60) / 100 });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.opt);
}
