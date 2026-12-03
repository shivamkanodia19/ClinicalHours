/** Application status on Explore: same words as the status chip on the listing page (tracker/DirectoryStatus). */

export type ListingStatus = "accepting" | "rolling" | "opening_soon" | "closed";

/** Statuses the "Taking applications" filter keeps. */
export const OPEN_STATUSES: ListingStatus[] = ["accepting", "rolling", "opening_soon"];

const CHIPS: Record<ListingStatus, { label: string; cls: string }> = {
  accepting: { label: "Accepting", cls: "bg-success-soft text-success" },
  opening_soon: { label: "Opening soon", cls: "bg-info-soft text-info" },
  rolling: { label: "Rolling", cls: "bg-indigo-soft text-indigo" },
  closed: { label: "Closed", cls: "bg-muted text-muted-foreground" },
};

export function isOpenStatus(status: string | null | undefined): boolean {
  return !!status && (OPEN_STATUSES as string[]).includes(status);
}

/** The chip for a known status. Unknown or missing status shows nothing (most places have none). */
export function statusChip(status: string | null | undefined): { label: string; cls: string } | null {
  return status && status in CHIPS ? CHIPS[status as ListingStatus] : null;
}

/** Stable: places taking applications first, everything else after, each group keeping its order. */
export function openFirst<T extends { app_status?: string | null }>(rows: T[]): T[] {
  const open: T[] = [];
  const rest: T[] = [];
  for (const r of rows) (isOpenStatus(r.app_status) ? open : rest).push(r);
  return [...open, ...rest];
}

const toRad = (d: number) => (d * Math.PI) / 180;

/** Great-circle miles (same formula as the distance search). */
export function milesBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a = Math.sin(toRad(lat2 - lat1) / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lon2 - lon1) / 2) ** 2;
  return 3959 * 2 * Math.asin(Math.sqrt(a));
}

/**
 * Distance order for the (few hundred) places taking applications: drop rows with no coordinates or beyond the radius,
 * sort nearest first, and return the page plus the exact total. Used because the distance RPC has no status filter.
 */
export function nearestOpen<T extends { latitude?: number | null; longitude?: number | null }>(
  rows: T[],
  near: { lat: number; lng: number },
  radius: number | null,
  offset: number,
  limit: number,
): { page: Array<T & { distance: number }>; total: number } {
  const withDistance = rows
    .filter((r) => r.latitude != null && r.longitude != null)
    .map((r) => ({ ...r, distance: milesBetween(near.lat, near.lng, Number(r.latitude), Number(r.longitude)) }))
    .filter((r) => radius == null || r.distance <= radius)
    .sort((a, b) => a.distance - b.distance);
  return { page: withDistance.slice(offset, offset + limit), total: withDistance.length };
}
