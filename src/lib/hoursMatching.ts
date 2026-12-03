/** Pure helpers that tie logged hours to saved places (by id, or by normalized name for free-text entries). */

/**
 * Lower-case, "&" to "and", drop apostrophes ("St. Luke's" and "St Lukes" match), strip other punctuation,
 * "saint" to "st", drop a leading "the", collapse spaces.
 */
export function normalizeOrgName(name: string | null | undefined): string {
  return (name ?? "")
    .toLowerCase()
    .replace(/['\u2018\u2019\u02bc`]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\bsaint\b/g, "st")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the /, "");
}

/** What an import uses when a total has no single place ("All places", "Various"): not a real place. */
export const UNSPECIFIED_PLACE = "Unspecified place";

const GENERIC_PLACE = /^(?:all(?: of)?(?: the)?(?: places| sites| locations| organi[sz]ations| clinics| hospitals| experiences)?|various(?: places| sites| locations)?|multiple(?: places| sites| locations)?|several(?: places| sites)?|everywhere|n a|na|none|unknown|unspecified(?: place| site| location)?|misc(?:ellaneous)?|other|total|totals|grand total)$/;

/**
 * True for a "place" that is not a place: "All places", "Various", "Unspecified place" and the like. Such hours count
 * toward totals but never as a place of their own (place counts, Hours by place).
 */
export function isGenericPlace(name: string | null | undefined): boolean {
  const n = normalizeOrgName(name);
  return n === "" || GENERIC_PLACE.test(n);
}

export interface HoursEntryLike {
  opportunity_id: string | null;
  custom_organization_name: string | null;
  hours: number | string | null;
}

export interface SiteLike {
  opportunityId: string;
  /** Every name the site may be typed as (raw directory name, display name). */
  names: Array<string | null | undefined>;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Hours per saved site. An entry counts for a site when it carries that site's opportunity_id, or when it has no
 * opportunity_id and its free-text organization normalizes to one of the site's names.
 * Entries linked to another opportunity never fall back to name matching.
 */
export function hoursBySite(entries: HoursEntryLike[], sites: SiteLike[]): Record<string, number> {
  const byName = new Map<string, string>();
  for (const s of sites) {
    for (const n of s.names) {
      const key = normalizeOrgName(n);
      if (key && !byName.has(key)) byName.set(key, s.opportunityId);
    }
  }
  const out: Record<string, number> = {};
  for (const e of entries) {
    const h = Number(e.hours) || 0;
    const key = normalizeOrgName(e.custom_organization_name);
    const id = e.opportunity_id ?? (key ? byName.get(key) : undefined);
    if (!id) continue;
    out[id] = (out[id] ?? 0) + h;
  }
  for (const k of Object.keys(out)) out[k] = round2(out[k]);
  return out;
}

/** The saved place a typed organization name refers to, or null. Used so Log hours can link by id. */
export function matchSavedPlace<T extends { id: string; name: string }>(text: string, places: T[]): T | null {
  const key = normalizeOrgName(text);
  if (!key) return null;
  return places.find((p) => normalizeOrgName(p.name) === key) ?? null;
}

/**
 * After logging hours to a free-text organization, whether to offer "Add <name> to your tracker".
 * Not when the name is blank, the entry is already linked to a saved place, or a tracker row already has that name.
 */
export function shouldOfferTrackerAdd(orgName: string, linkedToSavedPlace: boolean, trackerNames: Array<string | null | undefined>): boolean {
  const key = normalizeOrgName(orgName);
  if (!key || linkedToSavedPlace) return false;
  return !trackerNames.some((n) => normalizeOrgName(n) === key);
}

export interface PlaceSuggestions {
  /** Saved places first, then the student's own clinics, then places from past hours (most recent first). Deduped by name. */
  names: string[];
  /** "Saved places" when any saved place or own clinic is on the list, else "Recent places" (all from the hours log). */
  label: "Saved places" | "Recent places";
}

/**
 * The place names to suggest in the weekly-shift and log forms. A student with nothing saved still gets the places they
 * already logged hours at, so the Place field has suggestions after the first entry.
 * `recent` is the hours log as (place, date); generic places ("All places", "Unspecified place") are never suggested.
 */
export function placeSuggestions(
  saved: string[],
  own: string[],
  recent: Array<{ organization: string | null | undefined; date: string }>,
  limit = 30,
): PlaceSuggestions {
  const seen = new Set<string>();
  const take = (n: string | null | undefined, out: string[]) => {
    const name = (n ?? "").trim();
    const key = normalizeOrgName(name);
    if (!key || seen.has(key) || isGenericPlace(name)) return;
    seen.add(key);
    out.push(name);
  };
  const first: string[] = [];
  saved.forEach((n) => take(n, first));
  own.forEach((n) => take(n, first));
  const fromHours: string[] = [];
  [...recent].sort((a, b) => b.date.localeCompare(a.date)).forEach((r) => take(r.organization, fromHours));
  return { names: [...first, ...fromHours].slice(0, limit), label: first.length > 0 ? "Saved places" : "Recent places" };
}
