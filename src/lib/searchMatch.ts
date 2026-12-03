/** Search matching for the opportunity list: short words match the start of a word, not the middle of one. */
import { US_STATE_ABBREVIATIONS } from "@/lib/data/usStates";

/** Words this short ("osu", "uw", "va") must start a word; longer words may match inside one ("ospital"). */
export const WORD_START_MAX = 4;

/**
 * Abbreviations people write both ways in a name ("St. Jude", "Saint Jude", "Mt. Sinai", "Mount Sinai"). Each key lists the
 * other spellings to accept, as whole words only (so "saint" finds "St. Jude" but not "Stanford").
 */
const WORD_SYNONYMS: Record<string, string[]> = { saint: ["st"], st: ["saint"], mount: ["mt"], mt: ["mount"] };

/** Extra name patterns for a token's other spellings (whole words, with or without the trailing dot). */
function synonymNamePatterns(token: string): string[] {
  const out: string[] = [];
  for (const alt of WORD_SYNONYMS[token] ?? []) {
    out.push(`name.ilike.${alt}.%`, `name.ilike.${alt} %`, `name.ilike.% ${alt}.%`, `name.ilike.% ${alt} %`);
  }
  return out;
}

/** PostgREST or() filter for one already-escaped token against name and location (or name only). */
export function tokenFilter(token: string, opts: { nameOnly?: boolean } = {}): string {
  const extra = synonymNamePatterns(token);
  if (token.length > WORD_START_MAX) {
    const base = opts.nameOnly ? [`name.ilike.%${token}%`] : [`name.ilike.%${token}%`, `location.ilike.%${token}%`];
    return [...base, ...extra].join(",");
  }
  const name = [`name.ilike.${token}%`, `name.ilike.% ${token}%`, `name.ilike.%-${token}%`, `name.ilike.%(${token}%`];
  const loc = [`location.ilike.${token}%`, `location.ilike.% ${token}%`];
  return [...(opts.nameOnly ? name : [...name, ...loc]), ...extra].join(",");
}

// Longest names first, so "west virginia" is read before "virginia" and "new york" before "york".
const STATE_NAME_CODES: [string, string][] = [
  ...Object.entries(US_STATE_ABBREVIATIONS).map(([n, c]) => [n.toLowerCase(), c.toLowerCase()] as [string, string]),
  ["district of columbia", "dc"],
].sort((a, b) => b[0].length - a[0].length) as [string, string][];

/**
 * "Houston, Texas" -> "Houston, tx": locations read "City, ST", so a state written out in full at the END of the query
 * (after at least one other word) becomes its code. A state name that starts the query ("Texas Children's",
 * "Washington Hospital") or sits inside it is left alone, because it is probably part of a name.
 */
export function abbreviateTrailingState(query: string): string {
  const words = query.trim().split(/\s+/).filter(Boolean);
  const key = (w: string) => w.toLowerCase().replace(/[.,]+$/, "");
  for (const [name, code] of STATE_NAME_CODES) {
    const n = name.split(" ").length;
    if (words.length < n) continue;
    const tail = words.slice(-n).map(key).join(" ");
    if (tail !== name) continue;
    // The whole query is just the state ("West Virginia"): leave it, and do not read its last word as another state.
    return words.length === n ? query : [...words.slice(0, -n), code].join(" ");
  }
  return query;
}

const STATE_CODES = new Set([...Object.values(US_STATE_ABBREVIATIONS), "DC"].map((c) => c.toLowerCase()));
/** Codes that are also everyday words: read as a state only when typed in capitals or after a comma ("Boston, ME"). */
const AMBIGUOUS_CODES = new Set(["in", "or", "me", "hi", "ok", "oh", "id"]);

/**
 * "Dallas, Texas" / "Austin TX" -> { text: "Dallas", state: "TX" }. A state at the END of the query (after at least one
 * other word) becomes a state filter and the rest is searched as the city or name, because many listings have a city but
 * no state in their location text ("Dallas"), so a "tx" word would never match them. Anything else is returned unchanged.
 */
export function splitTrailingState(query: string): { text: string; state: string } {
  const trimmed = query.trim();
  const words = abbreviateTrailingState(trimmed).split(/\s+/).filter(Boolean);
  if (words.length < 2) return { text: trimmed, state: "" };
  const code = words[words.length - 1].replace(/[.,]+$/, "");
  if (!STATE_CODES.has(code.toLowerCase())) return { text: trimmed, state: "" };
  const typedLast = trimmed.split(/\s+/).pop()!.replace(/[.,]+$/, "");
  const afterComma = /,\s*\S+$/.test(trimmed);
  if (AMBIGUOUS_CODES.has(typedLast.toLowerCase()) && typedLast !== typedLast.toUpperCase() && !afterComma) {
    return { text: trimmed, state: "" };
  }
  const text = words.slice(0, -1).join(" ").replace(/[\s,]+$/, "");
  return { text, state: code.toUpperCase() };
}

/**
 * The text to search and the state to filter by. A state at the end of the typed query ("Dallas, Texas") becomes a
 * state_code filter and the rest is searched as the city or name; the state picked in the filter wins when both are set.
 */
export function resolveSearch(typed: string, pickedState: string): { text: string; state: string } {
  const cleaned = cleanSearchQuery(typed.trim().slice(0, 100));
  const split = splitTrailingState(cleaned);
  if (!split.state) return { text: cleaned, state: pickedState };
  if (!pickedState || pickedState === split.state) return { text: split.text, state: split.state };
  return { text: cleaned, state: pickedState };
}

/** Split a typed query into tokens the way the list search does (commas and spaces, trailing dots dropped). */
export function queryTokens(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[\s,]+/)
    .map((t) => t.replace(/\.$/, ""))
    .filter(Boolean);
}

/** One PostgREST or() string for a typed query against the name only (word-start rule for short words), or null when empty. */
export function nameSearchFilter(query: string): string | null {
  const tokens = queryTokens(query)
    .map((t) => t.replace(/[%_\\]/g, "\\$&").replace(/[,()]/g, ""))
    .filter(Boolean)
    .slice(0, 5);
  if (!tokens.length) return null;
  if (tokens.length === 1) return tokenFilter(tokens[0], { nameOnly: true });
  return `and(${tokens.map((t) => `or(${tokenFilter(t, { nameOnly: true })})`).join(",")})`;
}

const startsAWord = (text: string, token: string) => ` ${text.toLowerCase().replace(/[-(]/g, " ")}`.includes(` ${token}`);

/**
 * Client-side twin of tokenFilter for rows that come from an RPC which only does substring matching (the distance
 * search): every token must match, and a token of WORD_START_MAX or fewer letters must start a word of the name or location.
 */
export function matchesQuery(name: string, location: string | null | undefined, query: string): boolean {
  const tokens = queryTokens(query);
  const nameWords = ` ${name.toLowerCase().replace(/[.,\-()]/g, " ")} `;
  return tokens.every(
    (t) =>
      (t.length > WORD_START_MAX
        ? `${name} ${location ?? ""}`.toLowerCase().includes(t)
        : startsAWord(name, t) || startsAWord(location ?? "", t)) ||
      (WORD_SYNONYMS[t] ?? []).some((alt) => nameWords.includes(` ${alt} `)),
  );
}

const norm = (s: string) => s.toLowerCase();

/** 0 = name starts with the query, 1 = a name word starts with every token, 2 = anything else (location or inside a word). */
export function matchRank(name: string, query: string): number {
  const n = norm(name);
  const tokens = norm(query).split(/[\s,]+/).filter(Boolean);
  if (!tokens.length) return 2;
  if (n.startsWith(norm(query).trim())) return 0;
  const words = n.split(/[^a-z0-9']+/).filter(Boolean);
  return tokens.every((t) => words.some((w) => w.startsWith(t))) ? 1 : 2;
}

/** Stable: best name matches first, otherwise keeps the incoming (A to Z) order. */
export function rankByMatch<T extends { name: string }>(rows: T[], query: string): T[] {
  if (!query.trim()) return rows;
  return rows
    .map((r, i) => ({ r, i, k: matchRank(r.name, query) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.r);
}

const GENERIC_WORDS = new Set(["volunteer", "volunteers", "volunteering", "shadowing", "clinical", "opportunities", "opportunity", "in", "near", "me"]);
const HOSPITAL_WORDS = new Set(["hospital", "hospitals"]);

/**
 * Words that describe what every listing is ("volunteer Los Angeles", "clinical opportunities near me") never appear in a
 * name or location, so searching for them returns nothing. Drop them and search for what is left (a place or a name; the
 * list search already matches a city through the location column). "hospital(s)" is dropped only when another generic word
 * came with it ("volunteer hospitals in Boston"); on its own, or inside a name like "Mercy Hospital", it stays.
 */
export function cleanSearchQuery(query: string): string {
  const words = query.trim().split(/\s+/).filter(Boolean);
  const key = (w: string) => w.toLowerCase().replace(/[.,]+$/, "");
  const hadGeneric = words.some((w) => GENERIC_WORDS.has(key(w)));
  return words.filter((w) => !GENERIC_WORDS.has(key(w)) && !(hadGeneric && HOSPITAL_WORDS.has(key(w)))).join(" ");
}
