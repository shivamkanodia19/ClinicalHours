/**
 * The openings snapshot (/seo-data/openings.json), written at build time by scripts/prerender-seo.ts from
 * public.seo_directory_statuses. It holds every status but closed. Read by /volunteer-openings and the home page.
 * The grouping and links here are shared with the prerender and the hub pages, so users and crawlers see the same lists.
 */
import { TOP_STATES } from "../../components/marketing/topStates";

export type OpeningStatus = "accepting" | "rolling" | "opening_soon" | "closed";

export interface OpeningItem {
  slug: string;
  name: string;
  place: string;
  stateSlug: string | null;
  stateName: string | null;
  status: OpeningStatus;
  program: string;
  opens_on?: string;
  closes_on?: string;
  checked_on?: string;
}

export interface OpeningsSnapshot {
  generatedAt: string;
  counts: Record<OpeningStatus, number>;
  items: OpeningItem[]; // everything but closed
}

export async function loadOpenings(): Promise<OpeningsSnapshot> {
  const res = await fetch("/seo-data/openings.json", { headers: { Accept: "application/json" } });
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) throw new Error("openings unavailable");
  const data = (await res.json()) as OpeningsSnapshot;
  if (!Array.isArray(data.items) || !data.counts) throw new Error("openings malformed");
  return data;
}

export const TEEN_PROGRAM = "teen_volunteer";

const HOSPITAL = /hospital|medical center/i;

/**
 * The few openings shown on the home page. The snapshot also holds rolling programs, so status is checked by name:
 * only accepting or opening soon. No teen-only programs, and only dated rows that are still current (no past
 * deadlines or opening dates). One per state so one health system can't fill the list; larger states and hospitals
 * come first. The next program to open takes the last row.
 */
export function openingsPreview(items: OpeningItem[], today: string, limit = 4): OpeningItem[] {
  const current = items.filter((i) => {
    if (i.status !== "accepting" && i.status !== "opening_soon") return false;
    if (i.program === TEEN_PROGRAM || !i.checked_on) return false;
    return i.status === "accepting" ? !i.closes_on || i.closes_on >= today : !!i.opens_on && i.opens_on >= today;
  });
  const stateRank = (i: OpeningItem) => {
    const n = TOP_STATES.findIndex((s) => s.name === i.stateName);
    return n < 0 ? TOP_STATES.length : n;
  };
  const best = (a: OpeningItem, b: OpeningItem) =>
    stateRank(a) - stateRank(b) ||
    b.checked_on!.localeCompare(a.checked_on!) ||
    Number(HOSPITAL.test(b.name)) - Number(HOSPITAL.test(a.name)) ||
    a.name.localeCompare(b.name);

  const next = current
    .filter((i) => i.status === "opening_soon")
    .sort((a, b) => a.opens_on!.localeCompare(b.opens_on!) || best(a, b))[0];
  const states = new Set(next ? [next.stateName] : []);
  const rows: OpeningItem[] = [];
  for (const i of current.filter((x) => x.status === "accepting").sort(best)) {
    if (rows.length >= limit - (next ? 1 : 0)) break;
    if (states.has(i.stateName)) continue;
    states.add(i.stateName);
    rows.push(i);
  }
  return next ? [...rows, next] : rows;
}

/** "Jan 1" for a YYYY-MM-DD calendar date. */
export function shortDate(d: string): string {
  const t = new Date(`${d.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** "Accepting" or "Opens Jan 11": the words used on listing chips. */
export const previewStatus = (i: OpeningItem): string => (i.status === "accepting" ? "Accepting" : `Opens ${shortDate(i.opens_on!)}`);

/* Grouping and links for /volunteer-openings and the hub pages. */

interface Opening {
  status: string;
  program: string;
  stateName?: string | null;
}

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
