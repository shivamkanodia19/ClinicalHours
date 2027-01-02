/**
 * The openings snapshot (/seo-data/openings.json), written at build time by scripts/prerender-seo.ts from
 * public.seo_directory_statuses. Read by /volunteer-openings and the home page.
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
  items: OpeningItem[]; // accepting + opening_soon only
}

export async function loadOpenings(): Promise<OpeningsSnapshot> {
  const res = await fetch("/seo-data/openings.json", { headers: { Accept: "application/json" } });
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) throw new Error("openings unavailable");
  const data = (await res.json()) as OpeningsSnapshot;
  if (!Array.isArray(data.items) || !data.counts) throw new Error("openings malformed");
  return data;
}

const HOSPITAL = /hospital|medical center/i;

/**
 * The few openings shown on the home page. Only dated rows that are still current: no past deadlines or opening
 * dates, and no high-school programs. One per state so one health system can't fill the list; larger states and
 * hospitals come first. The next program to open takes the last row.
 */
export function openingsPreview(items: OpeningItem[], today: string, limit = 4): OpeningItem[] {
  const current = items.filter(
    (i) =>
      i.program !== "teen_volunteer" &&
      !!i.checked_on &&
      (i.status === "accepting" ? !i.closes_on || i.closes_on >= today : i.status === "opening_soon" && !!i.opens_on && i.opens_on >= today),
  );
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
