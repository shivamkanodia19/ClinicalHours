import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { displayName } from "@/components/opportunities/opportunityUtils";
import { localDelete, localInsert, localSelect, TABLES } from "@/lib/localStore";
import type { ExistingEntry, HoursDraft, PlaceLike } from "@/lib/import/hoursImport";

export interface ImportContext {
  existing: ExistingEntry[];
  places: PlaceLike[];
  /** True when the existing entries could not be read, so duplicate checks are off. */
  existingFailed: boolean;
}

interface LocalLog {
  id: string;
  session_date: string;
  custom_organization_name: string | null;
  hours: number | string | null;
}

/** What the student already has (to flag duplicates) and the places they saved (to link rows). userId null = guest. */
export async function loadImportContext(userId: string | null): Promise<ImportContext> {
  if (!userId) {
    const existing = localSelect<LocalLog>(TABLES.ACTIVITY_LOGS).map((l) => ({
      date: l.session_date,
      organization: l.custom_organization_name ?? "",
      hours: Number(l.hours) || 0,
    }));
    return { existing, places: [], existingFailed: false };
  }
  const [entries, saved] = await Promise.all([
    fetchAllRows(() =>
      supabase
        .from("experience_entries")
        .select("entry_date, hours, custom_organization_name, opportunities:opportunity_id (name)")
        .eq("user_id", userId)
        .order("id"),
    ),
    supabase.from("saved_opportunities").select("opportunity_id, opportunities!inner(name)").eq("user_id", userId),
  ]);
  const existing: ExistingEntry[] = (entries.data ?? []).map((row) => {
    const opp = (row.opportunities as { name?: string } | null)?.name;
    return {
      date: row.entry_date,
      organization: (opp ? displayName(opp) : "") || row.custom_organization_name || "",
      hours: Number(row.hours) || 0,
    };
  });
  const places: PlaceLike[] = (saved.data ?? []).map((row) => ({
    id: row.opportunity_id,
    name: displayName((row.opportunities as { name?: string } | null)?.name) || "Saved opportunity",
  }));
  return { existing, places, existingFailed: !!entries.error };
}

export interface ImportItem {
  row: HoursDraft;
  /** Saved place the row matched, or null for a free-text organization. */
  placeId: string | null;
}

const CHUNK = 200;

/** An import failed part way and the earlier rows could not be removed again. `ids` are the rows left behind. */
export class ImportRollbackError extends Error {
  constructor(
    public readonly ids: string[],
    public readonly cause?: unknown,
  ) {
    super("Import failed and some rows were saved. They may need removing.");
    this.name = "ImportRollbackError";
  }
}

/** Inserts every item or none: if a later chunk fails, the earlier ones are removed again. Returns the new ids. */
export async function insertImported(userId: string | null, items: ImportItem[]): Promise<string[]> {
  if (!userId) {
    return items.map(({ row }) =>
      localInsert(TABLES.ACTIVITY_LOGS, {
        activity_type: row.activity_type,
        custom_organization_name: row.organization.trim(),
        organization_id: null,
        session_date: row.date,
        hours: row.hours,
        supervisor_name: row.supervisor.trim() || null,
        supervisor_title: null,
        department: null,
        specialty_area: null,
        notes: row.notes.trim() || null,
      }).id,
    );
  }
  const ids: string[] = [];
  for (let i = 0; i < items.length; i += CHUNK) {
    const payload = items.slice(i, i + CHUNK).map(({ row, placeId }) => ({
      user_id: userId,
      opportunity_id: placeId,
      custom_organization_name: placeId ? null : row.organization.trim() || null,
      activity_type: row.activity_type,
      supervisor_name: row.supervisor.trim() || null,
      entry_date: row.date,
      hours: row.hours,
      moment: row.notes.trim() || null,
      care_level: row.care_level,
    }));
    const { data, error } = await supabase.from("experience_entries").insert(payload).select("id");
    if (error || !data) {
      if (ids.length && !(await deleteImported(userId, ids))) throw new ImportRollbackError(ids, error);
      throw error ?? new Error("insert failed");
    }
    ids.push(...data.map((d) => d.id));
  }
  return ids;
}

export async function deleteImported(userId: string | null, ids: string[]): Promise<boolean> {
  if (!userId) {
    ids.forEach((id) => localDelete(TABLES.ACTIVITY_LOGS, id));
    return true;
  }
  let ok = true;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { error } = await supabase.from("experience_entries").delete().in("id", ids.slice(i, i + CHUNK)).eq("user_id", userId);
    if (error) ok = false;
  }
  return ok;
}
