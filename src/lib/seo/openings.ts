/**
 * Grouping and links for /volunteer-openings and the hub pages, shared by the React pages and the prerender so users and
 * crawlers see the same lists.
 */
interface Opening {
  status: string;
  program: string;
  stateName?: string | null;
}

export const TEEN_PROGRAM = "teen_volunteer";

/** High school programs get their own list, so they do not pad the ones college students scan. */
export function splitOpenings<T extends Opening>(items: T[]) {
  const rest = items.filter((i) => i.program !== TEEN_PROGRAM);
  return {
    accepting: rest.filter((i) => i.status === "accepting"),
    soon: rest.filter((i) => i.status === "opening_soon"),
    rolling: rest.filter((i) => i.status === "rolling"),
    teen: items.filter((i) => i.program === TEEN_PROGRAM),
  };
}

/** [state name, places], states A to Z, places with no state last. */
export function groupByState<T extends Opening>(items: T[]): Array<[string, T[]]> {
  const groups = new Map<string, T[]>();
  for (const i of items) {
    const key = i.stateName || "Other";
    const list = groups.get(key);
    if (list) list.push(i);
    else groups.set(key, [i]);
  }
  return [...groups].sort(([a], [b]) => Number(a === "Other") - Number(b === "Other") || a.localeCompare(b));
}

/** Explains why the section totals are smaller than the counts at the top. */
export const teenNote = (n: number) =>
  `The counts include ${n.toLocaleString("en-US")} high school (teen) ${n === 1 ? "program, which is" : "programs, which are"} listed separately.`;

/** Explore filtered to open and opening soon (rolling included) for one state, or one city in it. */
export const openSearchHref = (stateAbbr: string, city?: string) =>
  `/opportunities?open=1&state=${stateAbbr}${city ? `&q=${encodeURIComponent(city)}` : ""}`;

export const openSearchLabel = (place: string) => `See every program in ${place} that is open or opening soon`;
