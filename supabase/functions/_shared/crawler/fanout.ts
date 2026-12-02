// GENERATED COPY of crawler/src/fanout.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
// Fan-out from a system-level page to member facilities (scope='system'), unless a facility-specific page of
// the same program kind already exists for that facility.
import type { ProgramKind } from "./types.ts";

export const FANOUT_SYSTEM_SQL = `
  INSERT INTO crawl.page_opportunities (page_id, opportunity_id, scope)
  SELECT $1, s.id, 'system' FROM crawl.opportunity_sites s
   WHERE s.system_key = $2
     AND NOT EXISTS (SELECT 1 FROM crawl.page_opportunities po JOIN crawl.pages p2 ON p2.id = po.page_id
                      WHERE po.opportunity_id = s.id AND po.scope = 'facility'
                        AND p2.page_kind IS NOT DISTINCT FROM $3::public.program_kind)
  ON CONFLICT DO NOTHING`;

export async function fanoutSystemPage(
  q: (sql: string, params?: unknown[]) => Promise<unknown>, pageId: number, systemKey: string, kind: ProgramKind | null,
): Promise<void> {
  await q(FANOUT_SYSTEM_SQL, [pageId, systemKey, kind]);
}

const TWO_LEVEL = new Set(["co.uk", "org.uk", "com.au", "org.au", "co.nz", "com.br", "co.za", "com.mx"]);

/** Offline registrable-domain heuristic (same family of rule as taxonomy's system_key). */
export function registrableDomain(host: string): string {
  const parts = host.toLowerCase().replace(/\.$/, "").split(".");
  if (parts.length <= 2) return parts.join(".");
  const last2 = parts.slice(-2).join(".");
  return parts.slice(TWO_LEVEL.has(last2) ? -3 : -2).join(".");
}

/** True when a fetch ended on a different registrable domain than the page's own host (triggers rediscovery). */
export function hostChanged(pageHost: string, finalUrl: string): boolean {
  try { return registrableDomain(new URL(finalUrl).hostname) !== registrableDomain(pageHost); } catch { return false; }
}
