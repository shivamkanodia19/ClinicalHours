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
