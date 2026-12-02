import { toast } from "sonner";

/** How long an Undo stays on offer. The removed row is held in memory (in the toast's closure) for this long. */
export const UNDO_MS = 10_000;

const filled = (v: unknown) => typeof v === "string" ? v.trim() !== "" : v != null;

/**
 * True when a saved_opportunities row holds nothing the student typed or changed: status still "Saved" and no
 * notes, dates, contact or role. Removing such a row loses nothing, so it needs no Undo.
 */
export function isBareSavedRow(row: Record<string, unknown>): boolean {
  const status = typeof row.status === "string" ? row.status.trim() : "";
  if (status !== "" && status !== "Saved") return false;
  return !["notes", "deadline", "reminder_date", "applied_on", "last_contact_date", "contact_name", "contact_email", "role_title"].some((k) => filled(row[k]));
}

/** Undo window for a bare saved row on the listing page, where Undo is cheap and expected. */
export const LISTING_UNDO_MS = 6_000;

/**
 * How long Undo stays on offer after an unsave, or null for none. A row with work on it always gets UNDO_MS. A bare "Saved" row gets
 * LISTING_UNDO_MS where `alwaysUndo` is set (the listing page) and no Undo anywhere else (nothing is lost).
 */
export function undoWindowMs(rowIsBare: boolean, alwaysUndo: boolean): number | null {
  if (!rowIsBare) return UNDO_MS;
  return alwaysUndo ? LISTING_UNDO_MS : null;
}

/** Same test for a student's own clinic row (tracker_items). */
export function isBareCustomRow(row: Record<string, unknown>): boolean {
  const status = typeof row.status === "string" ? row.status.trim() : "";
  if (status !== "" && status !== "Saved") return false;
  return !["notes", "deadline", "follow_up_on", "applied_on", "contact_name", "contact_email", "role_title", "hours", "location", "website"].some((k) => filled(row[k]));
}

/** Drops joined objects (e.g. `opportunities`) so the row can be inserted back as it was. */
export function insertableRow(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).filter(([, v]) => !(v && typeof v === "object" && !Array.isArray(v))));
}

/**
 * Toast with an Undo button. `restore` runs once if the student taps Undo within `duration` (default UNDO_MS); it
 * resolves true when the change is reversed, false (or throws) when it could not be.
 */
export function offerUndo(
  message: string,
  restore: () => Promise<boolean>,
  opts: { duration?: number; done?: string; failed?: string } = {},
): void {
  const failed = opts.failed ?? "Couldn't undo that. Add it again from your tracker.";
  toast(message, {
    duration: opts.duration ?? UNDO_MS,
    action: {
      label: "Undo",
      onClick: () => {
        void restore()
          .then((ok) => (ok ? toast.success(opts.done ?? "Restored") : toast.error(failed)))
          .catch(() => toast.error(failed));
      },
    },
  });
}
