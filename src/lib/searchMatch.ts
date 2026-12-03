/** Search matching for the opportunity list: short words match the start of a word, not the middle of one. */

/** Words this short ("osu", "uw", "va") must start a word; longer words may match inside one ("ospital"). */
export const WORD_START_MAX = 4;

/** PostgREST or() filter for one already-escaped token against name and location (or name only). */
export function tokenFilter(token: string, opts: { nameOnly?: boolean } = {}): string {
  if (token.length > WORD_START_MAX) {
    return opts.nameOnly ? `name.ilike.%${token}%` : `name.ilike.%${token}%,location.ilike.%${token}%`;
  }
  const name = [`name.ilike.${token}%`, `name.ilike.% ${token}%`, `name.ilike.%-${token}%`, `name.ilike.%(${token}%`];
  const loc = [`location.ilike.${token}%`, `location.ilike.% ${token}%`];
  return (opts.nameOnly ? name : [...name, ...loc]).join(",");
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
  return tokens.every((t) =>
    t.length > WORD_START_MAX
      ? `${name} ${location ?? ""}`.toLowerCase().includes(t)
      : startsAWord(name, t) || startsAWord(location ?? "", t),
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
