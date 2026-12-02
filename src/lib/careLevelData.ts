/**
 * Everything that touches experience_entries.care_level lives here, so the dependency on the
 * 20261210000100_experience_entries_care_level migration is in one place. Only pre-PA students
 * reach these calls, and the main hours save never includes the column: the tag is written in a
 * second update, so a missing column can fail the tag but never a student's logged hours.
 */
import { supabase } from "@/integrations/supabase/client";
import { normalizeCareLevel, type CareLevel } from "@/lib/path";

/** entry id -> tag, for the signed-in student. Empty map on any error. */
export async function fetchCareLevels(userId: string): Promise<Map<string, CareLevel>> {
  const out = new Map<string, CareLevel>();
  const { data, error } = await supabase.from("experience_entries").select("id, care_level").eq("user_id", userId);
  if (error) return out;
  for (const row of data ?? []) {
    const level = normalizeCareLevel((row as { care_level?: string | null }).care_level);
    if (level) out.set(row.id, level);
  }
  return out;
}

/** Writes (or clears, with null) the tag on one entry. Resolves false on failure. */
export async function saveCareLevel(userId: string, entryId: string, level: CareLevel | null): Promise<boolean> {
  const { error } = await supabase.from("experience_entries").update({ care_level: level }).eq("id", entryId).eq("user_id", userId);
  return !error;
}
