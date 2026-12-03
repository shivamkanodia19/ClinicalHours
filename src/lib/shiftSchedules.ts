/**
 * Everything that reads or writes shift_schedules and shift_skips (migration 20261214000200_shift_schedules.sql),
 * plus the experience_entries writes that confirming a shift makes. One module, so the dependency on the migration
 * is in one place: when the tables do not exist yet, `fetchSchedules` resolves null and the UI hides the feature.
 * The Hours page and the dashboard keep working either way.
 */
import { supabase } from "@/integrations/supabase/client";
import { normalizeCareLevel, type CareLevel } from "@/lib/path";
import { addDaysISO } from "@/lib/tracker/rows";
import type { PendingShift, ShiftEntryLike, ShiftScheduleLike } from "@/lib/pendingShifts";
import { PENDING_WINDOW_DAYS, isShiftLogged } from "@/lib/pendingShifts";

export interface ShiftSchedule extends ShiftScheduleLike {
  user_id: string;
  created_at: string;
}

export interface ShiftScheduleInput {
  opportunity_id: string | null;
  organization_name: string;
  activity_type: string;
  care_level: CareLevel | null;
  weekday: number;
  start_time: string | null;
  hours: number;
  starts_on: string;
  ends_on: string | null;
}

type DbError = { code?: string; message?: string } | null | undefined;

/** True when the error means the table is not in the database yet (migration not applied). */
export function isMissingTable(error: DbError): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /does not exist|schema cache|Could not find the table/i.test(error.message ?? "")
  );
}

const roundHours = (n: number) => Math.round(n * 100) / 100;

/** Returns an error message, or "" when the schedule can be saved. */
export function validateScheduleInput(i: Pick<ShiftScheduleInput, "organization_name" | "weekday" | "hours" | "starts_on" | "ends_on">): string {
  const name = i.organization_name.trim();
  if (!name) return "Pick or type the place.";
  if (name.length > 200) return "Place names can be up to 200 characters.";
  if (!(i.weekday >= 0 && i.weekday <= 6)) return "Pick a day of the week.";
  if (!Number.isFinite(i.hours) || i.hours <= 0) return "Enter hours greater than 0.";
  if (i.hours > 24) return "A shift can't be more than 24 hours.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.starts_on)) return "Enter a start date.";
  if (i.ends_on && i.ends_on < i.starts_on) return "The end date can't be before the start date.";
  return "";
}

function toSchedule(row: Record<string, unknown>): ShiftSchedule {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    opportunity_id: (row.opportunity_id as string | null) ?? null,
    organization_name: String(row.organization_name ?? ""),
    activity_type: String(row.activity_type ?? "clinical_volunteering"),
    care_level: normalizeCareLevel(row.care_level as string | null),
    weekday: Number(row.weekday),
    start_time: (row.start_time as string | null) ?? null,
    hours: Number(row.hours),
    starts_on: String(row.starts_on).slice(0, 10),
    ends_on: row.ends_on ? String(row.ends_on).slice(0, 10) : null,
    paused: !!row.paused,
    created_at: String(row.created_at ?? ""),
  };
}

let availability: boolean | null = null;

/** Remembered answer to "do the tables exist?" for this page session. Null until a read has answered. */
export function shiftTablesKnown(): boolean | null {
  return availability;
}

/**
 * The student's schedules, or null when the feature is unavailable (tables missing). Other errors throw, so a
 * network blip does not look like "no schedules" and does not mark the feature unavailable.
 */
export async function fetchSchedules(userId: string): Promise<ShiftSchedule[] | null> {
  const { data, error } = await supabase.from("shift_schedules").select("*").eq("user_id", userId).order("created_at", { ascending: true });
  if (error) {
    if (isMissingTable(error)) {
      availability = false;
      return null;
    }
    throw error;
  }
  availability = true;
  return (data ?? []).map((r) => toSchedule(r as Record<string, unknown>));
}

/** True when the shift tables are there. Used before offering a deep link, so a button never leads nowhere. */
export async function shiftFeatureAvailable(userId: string): Promise<boolean> {
  if (availability != null) return availability;
  try {
    return (await fetchSchedules(userId)) !== null;
  } catch {
    return false;
  }
}

export async function fetchSkips(scheduleIds: string[]): Promise<Array<{ schedule_id: string; shift_date: string }>> {
  if (scheduleIds.length === 0) return [];
  const { data, error } = await supabase.from("shift_skips").select("schedule_id, shift_date").in("schedule_id", scheduleIds);
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  return (data ?? []).map((r) => ({ schedule_id: r.schedule_id, shift_date: String(r.shift_date).slice(0, 10) }));
}

/** Entries in the pending window (plus a week), with the saved place's name for entries linked to one. */
export async function fetchRecentEntries(userId: string, today: string): Promise<ShiftEntryLike[]> {
  const since = addDaysISO(today, -(PENDING_WINDOW_DAYS + 7));
  const { data, error } = await supabase
    .from("experience_entries")
    .select("opportunity_id, entry_date, custom_organization_name, source_schedule_id, source_shift_date, opportunities:opportunity_id (name)")
    .eq("user_id", userId)
    .gte("entry_date", since);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    opportunity_id: r.opportunity_id,
    entry_date: String(r.entry_date).slice(0, 10),
    organization: r.custom_organization_name || (r.opportunities as { name?: string } | null)?.name || null,
    source_schedule_id: r.source_schedule_id,
    source_shift_date: r.source_shift_date ? String(r.source_shift_date).slice(0, 10) : null,
  }));
}

export async function createSchedule(userId: string, input: ShiftScheduleInput): Promise<ShiftSchedule | null> {
  const { data, error } = await supabase
    .from("shift_schedules")
    .insert({
      user_id: userId,
      opportunity_id: input.opportunity_id,
      organization_name: input.organization_name.trim(),
      activity_type: input.activity_type,
      care_level: input.care_level,
      weekday: input.weekday,
      start_time: input.start_time || null,
      hours: roundHours(input.hours),
      starts_on: input.starts_on,
      ends_on: input.ends_on,
    })
    .select("*")
    .single();
  if (error || !data) return null;
  availability = true;
  return toSchedule(data as Record<string, unknown>);
}

export async function updateSchedule(userId: string, id: string, patch: Partial<ShiftScheduleInput> & { paused?: boolean }): Promise<boolean> {
  const row: Record<string, unknown> = { ...patch };
  if (typeof patch.organization_name === "string") row.organization_name = patch.organization_name.trim();
  if (typeof patch.hours === "number") row.hours = roundHours(patch.hours);
  if ("start_time" in patch) row.start_time = patch.start_time || null;
  const { data, error } = await supabase.from("shift_schedules").update(row).eq("id", id).eq("user_id", userId).select("id");
  return !error && !!data && data.length > 0;
}

export async function deleteSchedule(userId: string, id: string): Promise<boolean> {
  const { error } = await supabase.from("shift_schedules").delete().eq("id", id).eq("user_id", userId);
  return !error;
}

export async function recordSkip(scheduleId: string, date: string): Promise<boolean> {
  const { error } = await supabase.from("shift_skips").upsert({ schedule_id: scheduleId, shift_date: date }, { onConflict: "schedule_id,shift_date", ignoreDuplicates: true });
  return !error;
}

export async function removeSkip(scheduleId: string, date: string): Promise<boolean> {
  const { error } = await supabase.from("shift_skips").delete().eq("schedule_id", scheduleId).eq("shift_date", date);
  return !error;
}

/** Postgres unique_violation: the shift was already confirmed (another tab or device got there first). */
const UNIQUE_VIOLATION = "23505";

/**
 * Creates one experience entry per confirmed shift (the schedule's place, type, tag and hours; `hours` overrides).
 * Returns the new entry ids in input order, or null when nothing was saved.
 */
export async function confirmShifts(
  userId: string,
  shifts: Array<{ shift: PendingShift; hours?: number }>,
): Promise<{ ids: string[]; duplicates: number } | null> {
  if (shifts.length === 0) return { ids: [], duplicates: 0 };
  // Look again right before inserting: another tab or device may have confirmed the same shift a moment ago.
  const dates = shifts.map((x) => x.shift.date).sort();
  const { data: existing, error: lookupError } = await supabase
    .from("experience_entries")
    .select("opportunity_id, entry_date, custom_organization_name, source_schedule_id, source_shift_date, opportunities:opportunity_id (name)")
    .eq("user_id", userId)
    .gte("entry_date", dates[0])
    .lte("entry_date", dates[dates.length - 1]);
  if (lookupError) return null;
  const entries: ShiftEntryLike[] = (existing ?? []).map((r) => ({
    opportunity_id: r.opportunity_id,
    entry_date: String(r.entry_date).slice(0, 10),
    organization: r.custom_organization_name || (r.opportunities as { name?: string } | null)?.name || null,
    source_schedule_id: r.source_schedule_id,
    source_shift_date: r.source_shift_date ? String(r.source_shift_date).slice(0, 10) : null,
  }));
  const fresh = shifts.filter(({ shift }) => !isShiftLogged(shift, entries));
  const duplicates = shifts.length - fresh.length;
  if (fresh.length === 0) return { ids: [], duplicates };
  const rows = fresh.map(({ shift, hours }) => ({
    id: crypto.randomUUID(),
    user_id: userId,
    opportunity_id: shift.opportunity_id,
    custom_organization_name: shift.opportunity_id ? null : shift.organization_name,
    activity_type: shift.activity_type,
    care_level: shift.care_level,
    entry_date: shift.date,
    hours: roundHours(hours ?? shift.hours),
    source_schedule_id: shift.scheduleId,
    source_shift_date: shift.date,
  }));
  // The lookup above is only a shortcut. The guarantee is the unique index on (user_id, source_schedule_id,
  // source_shift_date): a concurrent confirm fails with 23505, which means "already confirmed", not an error.
  // (upsert/onConflict is not used: PostgREST cannot name a partial unique index as the conflict target.)
  const { error } = await supabase.from("experience_entries").insert(rows);
  if (!error) return { ids: rows.map((r) => r.id), duplicates };
  if (error.code !== UNIQUE_VIOLATION) return null;
  // A batch insert is all-or-nothing, so retry row by row to keep the rows that are not duplicates.
  const ids: string[] = [];
  let raced = 0;
  for (const row of rows) {
    const { error: rowError } = await supabase.from("experience_entries").insert(row);
    if (!rowError) ids.push(row.id);
    else if (rowError.code === UNIQUE_VIOLATION) raced++;
    else return ids.length > 0 ? { ids, duplicates: duplicates + raced } : null;
  }
  return { ids, duplicates: duplicates + raced };
}

export async function deleteEntries(userId: string, ids: string[]): Promise<boolean> {
  if (ids.length === 0) return true;
  const { error } = await supabase.from("experience_entries").delete().in("id", ids).eq("user_id", userId);
  return !error;
}

/** The one line about a shift becomes the entry's note (experience_entries.moment), the same field the journal lists. */
export async function saveShiftNote(userId: string, entryId: string, text: string): Promise<boolean> {
  const note = text.trim().slice(0, 2000);
  if (!note) return false;
  const { data, error } = await supabase.from("experience_entries").update({ moment: note }).eq("id", entryId).eq("user_id", userId).select("id");
  return !error && !!data && data.length > 0;
}

/** /hours deep link that opens the "Recurring shift" form for a place. */
export function scheduleHref(place: { opportunityId: string | null; name: string }): string {
  const q = new URLSearchParams({ schedule: "1", src: "tracker_accepted" });
  if (place.opportunityId) q.set("opp", place.opportunityId);
  else q.set("org", place.name.slice(0, 150));
  return `/hours?${q.toString()}`;
}
