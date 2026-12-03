import { useState } from "react";
import type { TrackerRow } from "@/lib/tracker/rows";
import { untrackedTypedHours } from "@/lib/tracker/nextStep";
import { formatHours } from "@/components/dashboard/goals";

/**
 * Under the Hours cell of an own-clinic row. Names the two parts of the row's total (logged + typed "prior" hours)
 * and, for typed hours, offers to make them real: one explicit click creates one experience entry.
 */
export function TypedHoursNote({ row, onConvert }: { row: TrackerRow; onConvert?: (row: TrackerRow) => Promise<boolean> }) {
  const [busy, setBusy] = useState(false);
  if (row.kind !== "custom") return null;
  const typed = untrackedTypedHours(row);
  const logged = row.loggedHours ?? 0;
  if (!typed && !logged) return null;
  return (
    <span className="block px-2 text-meta text-muted-foreground">
      {logged > 0 && (
        <span className="block text-right tabular-nums">
          + {formatHours(logged)} logged
        </span>
      )}
      {typed > 0 && onConvert && (
        <span className="block">
          {formatHours(typed)} hours here aren't in your total yet.{" "}
          <button
            type="button"
            className="link font-medium"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void onConvert(row).finally(() => setBusy(false));
            }}
          >
            Add to my hours
          </button>
        </span>
      )}
    </span>
  );
}
