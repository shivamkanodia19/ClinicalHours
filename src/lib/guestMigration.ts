import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { localSelect, localDelete, TABLES } from "@/lib/localStore";
import { clearGuestTutorialPending } from "@/lib/dashboardTutorial";

export type LocalActivityLog = {
  id: string;
  custom_organization_name: string | null;
  activity_type?: string | null;
  session_date: string;
  hours: number;
  supervisor_name?: string | null;
  notes?: string | null;
};

export type LocalReflection = {
  id: string;
  activity_log_id: string;
  what_happened: string | null;
  what_stood_out: string | null;
  what_learned: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reflection text per local log id (several reflections on one log are joined). */
export function reflectionTextByLog(reflections: LocalReflection[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of reflections) {
    const parts = [r.what_happened, r.what_stood_out, r.what_learned].filter(Boolean);
    if (!parts.length) continue;
    const combined = parts.join(" — ");
    const existing = out.get(r.activity_log_id);
    out.set(r.activity_log_id, existing ? `${existing}\n\n${combined}` : combined);
  }
  return out;
}

/**
 * experience_entries rows for every local guest log. Every field the guest typed is kept:
 * organization, activity type, supervisor, and moment = reflection || notes.
 * The local id is reused as the row id (when it is a UUID; always, in practice) so a retry after a half-finished run
 * cannot insert the same session twice.
 */
export function buildMigrationRows(userId: string, logs: LocalActivityLog[], reflections: LocalReflection[]) {
  const reflectionByLog = reflectionTextByLog(reflections);
  return logs.map((log) => ({
    id: UUID.test(log.id) ? log.id : crypto.randomUUID(),
    user_id: userId,
    opportunity_id: null as string | null,
    custom_organization_name: log.custom_organization_name?.trim() || null,
    activity_type: log.activity_type || "other",
    supervisor_name: log.supervisor_name?.trim() || null,
    hours: Number(log.hours) || 0,
    entry_date: log.session_date,
    moment: reflectionByLog.get(log.id) || log.notes?.trim() || null,
  }));
}

let inFlight: Promise<void> | null = null;

async function migrateLocalLogs(userId: string): Promise<void> {
  try {
    const localLogs = localSelect<LocalActivityLog>(TABLES.ACTIVITY_LOGS);
    const localReflections = localSelect<LocalReflection>(TABLES.REFLECTIONS);
    if (!localLogs.length) return;

    const rows = buildMigrationRows(userId, localLogs, localReflections);
    // ignoreDuplicates: a row that already landed (earlier run, other tab) is skipped, never doubled.
    const { error } = await supabase.from("experience_entries").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
    if (error) {
      console.error("Failed to migrate guest activity logs:", error);
      return; // keep the local data; the next sign-in tries again
    }

    // Only after a successful insert: remove what was moved.
    for (const log of localLogs) localDelete(TABLES.ACTIVITY_LOGS, log.id);
    const moved = new Set(localLogs.map((l) => l.id));
    for (const r of localReflections) if (moved.has(r.activity_log_id)) localDelete(TABLES.REFLECTIONS, r.id);

    toast.success(`Moved ${rows.length} ${rows.length === 1 ? "session" : "sessions"} from this browser into your account.`);
  } catch (error) {
    console.error("Error during guest data migration:", error);
  }
}

/**
 * Move local guest data (hour tracker + reflections) into the signed-in user's account.
 *
 * - Runs whenever local guest logs exist at sign-in (no per-user "already done" flag: hours logged as a guest
 *   after an earlier sign-in still move).
 * - Local rows are deleted only after the insert succeeds, and calls are overlap-safe (one run at a time).
 * - Marks guest->account conversions so onboarding stays silent for the new account.
 */
export async function migrateGuestDataToUser(
  userId: string,
  options?: { convertedFromGuest?: boolean }
): Promise<void> {
  if (!userId) return;

  if (options?.convertedFromGuest) {
    clearGuestTutorialPending();
    await supabase
      .from("profiles")
      .update({ dashboard_tutorial_complete: true })
      .eq("id", userId);
  }

  if (!inFlight) {
    inFlight = migrateLocalLogs(userId).finally(() => {
      inFlight = null;
    });
  }
  await inFlight;
}
