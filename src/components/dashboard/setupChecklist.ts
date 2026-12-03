export const SETUP_STEP_LABELS = ["add your city or school", "save a place", "log your first shift", "start your journal"] as const;

export interface SetupProgress {
  done: number;
  total: number;
  /** Lower-case names of the steps still open, in checklist order. */
  remaining: string[];
  complete: boolean;
}

/** Progress of the four-step setup checklist: location, first save, first shift, first journal entry. */
export function setupProgress(flags: [boolean, boolean, boolean, boolean]): SetupProgress {
  const remaining = SETUP_STEP_LABELS.filter((_, i) => !flags[i]);
  return { done: flags.length - remaining.length, total: flags.length, remaining: [...remaining], complete: remaining.length === 0 };
}

export interface SetupFacts {
  hasLocation: boolean;
  savedCount: number;
  totalHours: number;
  /** journal_entries rows only. Notes on logged hours are not journal entries. */
  journalCount: number;
}

/** The four flags in checklist order. The journal step needs a real journal entry, never logged hours. */
export function setupFlags(f: SetupFacts): [boolean, boolean, boolean, boolean] {
  return [f.hasLocation, f.savedCount > 0, f.totalHours > 0, f.journalCount > 0];
}

/** "2 of 4 setup steps done. Left: log your first shift and start your journal." */
export function setupSummary(p: SetupProgress): string {
  if (p.complete) return `All ${p.total} setup steps done.`;
  const left = p.remaining.length === 1 ? p.remaining[0] : `${p.remaining.slice(0, -1).join(", ")} and ${p.remaining[p.remaining.length - 1]}`;
  return `${p.done} of ${p.total} setup steps done. Left: ${left}.`;
}
