/** Shared journal types and limits. Mirrors public.journal_entries constraints. */

export const AMCAS_LIMIT = 700;
export const AMCAS_MEANINGFUL_LIMIT = 1325;
export const MAX_MEANINGFUL = 3;

/** Character limit that applies to an entry: 700 normally, 1,325 for Most Meaningful. */
export const bodyLimit = (mostMeaningful: boolean) => (mostMeaningful ? AMCAS_MEANINGFUL_LIMIT : AMCAS_LIMIT);

/** How many characters (trimmed, as counted for AMCAS) the body is over its limit; 0 when within it. */
export function overLimitBy(body: string, mostMeaningful: boolean): number {
  return Math.max(0, body.trim().length - bodyLimit(mostMeaningful));
}
export const MAX_IMPORT_ENTRIES = 500;
export const MAX_TITLE = 200;
export const MAX_BODY = 20000;
export const MAX_LABEL = 200;

export const PRESET_TAGS = [
  "Patient interaction",
  "Teamwork",
  "Leadership",
  "Empathy",
  "Challenge",
  "Growth",
  "Shadowing",
  "Research",
] as const;

export type JournalSource = "web" | "import_paste" | "import_text" | "import_docx" | "import_csv";

/** An entry not yet saved (parsed from an import or typed in the composer). */
export interface JournalDraft {
  /** YYYY-MM-DD */
  entry_date: string;
  title: string;
  body: string;
  experience_label: string | null;
  hours: number | null;
  tags: string[];
  /** Set only by imports of our own exports (CSV column / Markdown meta line). */
  is_most_meaningful?: boolean;
}

/** A saved entry (subset of the table row used by the UI and exports). */
export interface JournalEntry {
  id: string;
  entry_date: string;
  title: string | null;
  body: string;
  experience_label: string | null;
  opportunity_id: string | null;
  tracker_item_id: string | null;
  hours: number | null;
  tags: string[];
  is_most_meaningful: boolean;
  source?: string;
  created_at?: string;
}

/** Entry shape the pure export helpers need. */
export type ExportableEntry = Pick<
  JournalEntry,
  "entry_date" | "title" | "body" | "experience_label" | "hours" | "tags" | "is_most_meaningful"
>;
