import Papa from "papaparse";
import { safeCell } from "@/lib/tracker/csv";

export interface HoursCsvRow {
  entry_date: string;
  organization: string;
  activity_type: string | null;
  hours: number | null;
  supervisor_name: string | null;
  care_level?: string | null;
  moment: string | null;
}

/** Plain account export of logged hours. Text cells that start with = + - @ are neutralized (formula injection). */
export function hoursRowsToCsv(rows: HoursCsvRow[]): string {
  const data = [...rows]
    .sort((a, b) => a.entry_date.localeCompare(b.entry_date))
    .map((r) => [
      r.entry_date,
      safeCell(r.organization),
      r.activity_type ?? "",
      r.care_level ? r.care_level.toUpperCase() : "",
      r.hours == null ? "" : String(r.hours),
      safeCell(r.supervisor_name ?? ""),
      safeCell(r.moment ?? ""),
    ]);
  return Papa.unparse({ fields: ["Date", "Organization", "Activity", "Care level", "Hours", "Supervisor", "Notes"], data });
}
