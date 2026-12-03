import Papa from "papaparse";
import { safeCell } from "@/lib/tracker/csv";
import { hourTypeLabel } from "@/components/dashboard/hourTypes";
import { parseImportedTotal } from "@/lib/import/hoursImport";
import { CARE_LEVELS, normalizeCareLevel } from "@/lib/path";

/** One logged entry as the export needs it. `organization` is the place exactly as stored (including "Unspecified place"). */
export interface HoursExportRow {
  entry_date: string;
  organization: string;
  activity_type: string | null;
  hours: number | null;
  supervisor_name: string | null;
  care_level?: string | null;
  /** The note as stored. An imported total carries its period here ("Imported total for Jan 1, 2026 to Feb 28, 2026"). */
  notes: string | null;
}

export interface HoursCsvOptions {
  /** Adds a column with the application service's own category name (header text given), e.g. "AMCAS experience type". */
  categoryHeader?: string;
  /** Category cell for a row; only used with categoryHeader. */
  category?: (r: HoursExportRow) => string;
  /** Adds the PCE/HCE column. */
  careColumn?: boolean;
}

/**
 * The columns the Import hours dialog reads back. A total for a period is written as its last day in Date plus
 * "Period start" and "Period end", so it re-imports as a total, not as one 120-hour day. The place is written as stored
 * and the note unchanged; text cells that start with = + - @ are neutralized (formula injection) and the importer undoes that.
 */
export function hoursToCsv(rows: HoursExportRow[], opts: HoursCsvOptions = {}): string {
  const fields = [
    "Date",
    "Organization",
    "Activity",
    ...(opts.categoryHeader ? [opts.categoryHeader] : []),
    ...(opts.careColumn ? ["Care level"] : []),
    "Hours",
    "Supervisor",
    "Notes",
    "Period start",
    "Period end",
  ];
  const data = [...rows]
    .sort((a, b) => a.entry_date.localeCompare(b.entry_date))
    .map((r) => {
      const period = parseImportedTotal(r.notes);
      const level = normalizeCareLevel(r.care_level);
      return [
        r.entry_date,
        safeCell(r.organization),
        hourTypeLabel(r.activity_type),
        ...(opts.categoryHeader ? [opts.category ? opts.category(r) : ""] : []),
        ...(opts.careColumn ? [level ? CARE_LEVELS.find((c) => c.key === level)?.label ?? level : ""] : []),
        r.hours == null ? "" : String(r.hours),
        safeCell(r.supervisor_name ?? ""),
        safeCell(r.notes ?? ""),
        period?.start ?? "",
        period ? period.end : "",
      ];
    });
  return Papa.unparse({ fields, data });
}

/** Plain account export of logged hours (Settings, before deleting an account). Same columns the importer reads. */
export function hoursRowsToCsv(rows: Array<Omit<HoursExportRow, "notes"> & { moment: string | null }>): string {
  return hoursToCsv(
    rows.map(({ moment, ...r }) => ({ ...r, notes: moment })),
    { careColumn: true },
  );
}
