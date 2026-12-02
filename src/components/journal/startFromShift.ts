import type { JournalInput } from "./useJournal";

export interface ShiftSite {
  label: string;
  opportunity_id: string | null;
  tracker_item_id: string | null;
}

export interface ShiftStart {
  site: string | null;
  date: string;
  hours?: number | null;
}

/** The fields "Start from a shift you logged" fills in: the shift's date, place and hours. */
export function inputFromShift(shift: ShiftStart, sites: ShiftSite[]): Pick<JournalInput, "entry_date" | "hours" | "experience_label" | "opportunity_id" | "tracker_item_id"> {
  const match = sites.find((s) => s.label.toLowerCase() === (shift.site ?? "").toLowerCase());
  return {
    entry_date: shift.date,
    hours: shift.hours ?? null,
    experience_label: match?.label ?? shift.site,
    opportunity_id: match?.opportunity_id ?? null,
    tracker_item_id: match?.tracker_item_id ?? null,
  };
}
