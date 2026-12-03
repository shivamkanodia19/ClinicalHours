import { supabase } from "@/integrations/supabase/client";
import { logger } from "@/lib/logger";

/** Listing ids the directory hides (duplicates, correctional sites). The function is new, so it is not in the generated types yet. */
const db = supabase as unknown as { rpc(fn: string): PromiseLike<{ data: unknown; error: { message: string } | null }> };

/** Best effort: a failed read returns an empty set, so the map still shows places rather than nothing. */
export async function fetchSuppressedIds(): Promise<Set<string>> {
  try {
    const { data, error } = await db.rpc("suppressed_listing_ids");
    if (error || !Array.isArray(data)) {
      if (error) logger.warn("suppressed listing ids unavailable", error);
      return new Set();
    }
    return new Set(data.filter((v): v is string => typeof v === "string"));
  } catch (err) {
    logger.warn("suppressed listing ids unavailable", err);
    return new Set();
  }
}

export function withoutSuppressed<T extends { id: string }>(rows: T[], suppressed: ReadonlySet<string>): T[] {
  return suppressed.size ? rows.filter((r) => !suppressed.has(r.id)) : rows;
}
