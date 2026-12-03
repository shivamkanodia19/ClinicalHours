/**
 * Two-tab edit safety for one hours entry. An edit is saved with a guard on the row's updated_at as it was when the
 * edit began; if another tab (or device) saved in the meantime the guarded update matches no rows. This tells the
 * three outcomes apart so the student is asked instead of silently overwriting (or losing) the newer edit.
 */
export type EditOutcome = "saved" | "changed_elsewhere" | "deleted";

/**
 * @param updatedRows rows the guarded update changed
 * @param guarded     true when the update carried the updated_at guard
 * @param stillExists after an unmatched guarded update: whether the row can still be read (null when not checked)
 */
export function editOutcome(updatedRows: number, guarded: boolean, stillExists: boolean | null): EditOutcome {
  if (updatedRows > 0) return "saved";
  if (guarded && stillExists) return "changed_elsewhere";
  return "deleted";
}

/**
 * The guard for one open edit, as a small state machine (pure, so it can be tested without a database).
 *
 *  - `stamp` is the updated_at the next save is guarded on.
 *  - `conflict` is set after a guarded save found the row changed elsewhere; it holds the newest updated_at that was read.
 *
 * Both ways out of a conflict end on the same fresh stamp, so neither can raise the same warning twice:
 *  - Reload: the form is refilled from the newest row and guarded on its updated_at.
 *  - Save anyway: the form's values are saved guarded on that same fresh updated_at, once. (If a third write lands in
 *    between, that is a new conflict with a new stamp, which is the right thing to ask about.)
 */
export interface EditGuard {
  stamp: string | null;
  conflict: { latest: string } | null;
}

export const beginEdit = (stamp: string | null): EditGuard => ({ stamp, conflict: null });

/** A guarded save matched nothing and the row still exists; `latest` is the row's updated_at as just read. */
export const conflictFound = (g: EditGuard, latest: string): EditGuard => ({ ...g, conflict: { latest } });

/** Reload: take the newest row. Returns the guard for the refreshed form. */
export function reloadFromLatest(g: EditGuard): EditGuard {
  return g.conflict ? { stamp: g.conflict.latest, conflict: null } : g;
}

/** Save anyway: the guard to save the current form values with. Same stamp Reload would use. */
export function saveAnyway(g: EditGuard): EditGuard {
  return reloadFromLatest(g);
}

/** After a successful guarded save the row has a new updated_at (null when it could not be read: save unguarded next time). */
export const savedWith = (stamp: string | null): EditGuard => ({ stamp, conflict: null });
