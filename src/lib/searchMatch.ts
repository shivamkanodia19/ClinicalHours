/** Search matching for the opportunity list: short words match the start of a word, not the middle of one. */

/** Words this short ("osu", "uw", "va") must start a word; longer words may match inside one ("ospital"). */
export const WORD_START_MAX = 4;

/** PostgREST or() filter for one already-escaped token against name and location. */
export function tokenFilter(token: string): string {
  if (token.length > WORD_START_MAX) return `name.ilike.%${token}%,location.ilike.%${token}%`;
  return [
    `name.ilike.${token}%`,
    `name.ilike.% ${token}%`,
    `name.ilike.%-${token}%`,
    `name.ilike.%(${token}%`,
    `location.ilike.${token}%`,
    `location.ilike.% ${token}%`,
  ].join(",");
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
