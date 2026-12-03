import { groupHoursByPlace, type HourLogLike, type PlaceTotal } from "@/components/dashboard/dashboardValue";
import { normalizeOrgName } from "@/lib/hoursMatching";

/**
 * Places the student logged hours at (imported or typed free text, or saved sites) that have no row in the tracker.
 * A place is tracked when a saved row has its opportunity id, or any row has the same normalized name.
 * The dashboard uses this so the tracker block never says "Nothing tracked yet" next to a total of hours.
 */
export function untrackedHoursPlaces(
  logs: readonly HourLogLike[],
  rows: ReadonlyArray<{ name: string; opportunityId?: string | null }>,
): PlaceTotal[] {
  if (!logs.length) return [];
  const ids = new Set(rows.map((r) => r.opportunityId).filter((x): x is string => !!x));
  const names = new Set(rows.map((r) => normalizeOrgName(r.name)).filter(Boolean));
  return groupHoursByPlace([...logs]).filter((p) => {
    if (p.hours <= 0) return false;
    if (p.key.startsWith("id:") && ids.has(p.key.slice(3))) return false;
    return !names.has(normalizeOrgName(p.name));
  });
}

/** "You've logged hours at 5 places." / "...at 1 place." */
export function loggedPlacesLine(n: number): string {
  return `You've logged hours at ${n.toLocaleString("en-US")} ${n === 1 ? "place" : "places"}.`;
}
