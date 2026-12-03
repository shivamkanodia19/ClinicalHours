import type { QueryClient } from "@tanstack/react-query";

/**
 * Every cached query that is built from the hours log. Call after anything that adds, removes or re-tags entries in bulk
 * (an import, an Undo of an import), so the tracker rows (hours per place), the journal's hours-log notes, the shifts
 * waiting to confirm and the hours benchmark are refetched instead of showing the old totals until a reload.
 */
export const HOURS_QUERY_KEYS: ReadonlyArray<readonly string[]> = [["tracker"], ["journal"], ["shifts"], ["hours-benchmark"]];

export function invalidateHoursQueries(qc: Pick<QueryClient, "invalidateQueries">): Promise<unknown> {
  return Promise.all(HOURS_QUERY_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey: [...queryKey] })));
}
