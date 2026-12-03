import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast as sonner } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { formatHours, hoursPhrase } from "@/components/dashboard/goals";
import { displayName } from "@/components/opportunities/opportunityUtils";
import { localDate, shiftDateLabel, type PendingShift } from "@/lib/pendingShifts";
import { confirmShifts, deleteEntries, recordSkip, removeSkip, saveShiftNote } from "@/lib/shiftSchedules";
import { trackFeature } from "@/lib/tracking";
import { offerUndo } from "@/lib/undoRemove";
import { MAX_SESSION_HOURS } from "@/lib/hourLogValidation";
import { useShifts } from "./useShifts";

const DISMISS_KEY = "ch_shifts_card_dismissed";

function dismissedToday(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === localDate();
  } catch {
    return false;
  }
}
function setDismissed(on: boolean) {
  try {
    if (on) window.localStorage.setItem(DISMISS_KEY, localDate());
    else window.localStorage.removeItem(DISMISS_KEY);
  } catch {
    /* storage can be blocked; the card just stays open */
  }
}

interface JustConfirmed {
  entryId: string;
  label: string;
}

/**
 * "Shifts to confirm": the recurring shifts that have happened and are not logged yet. One tap confirms a shift (it
 * becomes an ordinary hours entry). Never blocks anything, and collapses to one line when set aside for the day.
 */
export function ShiftsToConfirmCard({ onChanged }: { onChanged?: () => void }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { available, loadFailed, pending, refresh } = useShifts();
  const [params, setParams] = useSearchParams();
  const [dismissed, setDismissedState] = useState(dismissedToday);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [changing, setChanging] = useState<{ key: string; value: string } | null>(null);
  const [justConfirmed, setJustConfirmed] = useState<JustConfirmed[]>([]);
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});
  const root = useRef<HTMLElement>(null);

  // /hours?confirm=1 (the calendar alert) opens the card and scrolls to it.
  useEffect(() => {
    if (params.get("confirm") !== "1" || !available) return;
    setDismissed(false);
    setDismissedState(false);
    root.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    const next = new URLSearchParams(params);
    next.delete("confirm");
    setParams(next, { replace: true });
  }, [params, setParams, available]);

  const changed = useCallback(async () => {
    await refresh();
    void qc.invalidateQueries({ queryKey: ["tracker"] });
    void qc.invalidateQueries({ queryKey: ["journal"] });
    onChanged?.();
  }, [refresh, qc, onChanged]);

  const withBusy = async (keys: string[], fn: () => Promise<void>) => {
    setBusy((b) => new Set([...b, ...keys]));
    try {
      await fn();
    } finally {
      setBusy((b) => {
        const n = new Set(b);
        keys.forEach((k) => n.delete(k));
        return n;
      });
    }
  };

  const label = (p: PendingShift, hours = p.hours) => `${hoursPhrase(hours)} at ${displayName(p.organization_name) || p.organization_name}`;

  const confirmOne = (p: PendingShift, hours?: number) =>
    withBusy([p.key], async () => {
      if (!user) return;
      const res = await confirmShifts(user.id, [{ shift: p, hours }]);
      if (!res) {
        sonner.error("Couldn't confirm that shift. Try again in a moment.");
        return;
      }
      if (res.ids.length === 0) {
        // Another tab or device already logged this shift.
        setChanging(null);
        sonner.message("That shift was already confirmed, maybe in another tab.");
        await changed();
        return;
      }
      const ids = res.ids;
      trackFeature("hours", "shift_confirmed", { changed_hours: hours != null && hours !== p.hours });
      setChanging(null);
      setJustConfirmed((j) => [...j, { entryId: ids[0], label: `${shiftDateLabel(p.date)} · ${label(p, hours)}` }]);
      offerUndo(
        `Confirmed ${label(p, hours)} on ${shiftDateLabel(p.date)}.`,
        async () => {
          const ok = await deleteEntries(user.id, ids);
          if (ok) setJustConfirmed((j) => j.filter((x) => x.entryId !== ids[0]));
          await changed();
          return ok;
        },
        { done: "Shift un-confirmed", failed: "Couldn't undo that. Delete it from your hours list." },
      );
      await changed();
    });

  const confirmAll = () =>
    withBusy(
      pending.map((p) => p.key),
      async () => {
        if (!user) return;
        const batch = [...pending];
        const res = await confirmShifts(user.id, batch.map((shift) => ({ shift })));
        if (!res) {
          sonner.error("Couldn't confirm those shifts. Try again in a moment.");
          return;
        }
        const ids = res.ids;
        if (ids.length === 0) {
          sonner.message("Those shifts were already confirmed, maybe in another tab.");
          await changed();
          return;
        }
        trackFeature("hours", "confirm_all", { count: ids.length });
        offerUndo(
          `Confirmed ${ids.length} ${ids.length === 1 ? "shift" : "shifts"}.`,
          async () => {
            const ok = await deleteEntries(user.id, ids);
            await changed();
            return ok;
          },
          { done: "Shifts un-confirmed", failed: "Couldn't undo that. Delete them from your hours list." },
        );
        await changed();
      },
    );

  const skip = (p: PendingShift) =>
    withBusy([p.key], async () => {
      if (!(await recordSkip(p.scheduleId, p.date))) {
        sonner.error("Couldn't save that. Try again in a moment.");
        return;
      }
      trackFeature("hours", "shift_skipped");
      offerUndo(
        `Skipped ${shiftDateLabel(p.date)} at ${displayName(p.organization_name) || p.organization_name}.`,
        async () => {
          const ok = await removeSkip(p.scheduleId, p.date);
          await changed();
          return ok;
        },
        { done: "Shift is back on your list" },
      );
      await changed();
    });

  /** "Dismiss these": skips every unconfirmed shift of a schedule the student has ended, in one tap, with Undo. */
  const dismissEnded = () => {
    const batch = pending.filter((p) => p.ended);
    return withBusy(
      batch.map((p) => p.key),
      async () => {
        const results = await Promise.all(batch.map((p) => recordSkip(p.scheduleId, p.date)));
        const done = batch.filter((_, i) => results[i]);
        if (done.length < batch.length) sonner.error("Couldn't dismiss all of them. Try again in a moment.");
        if (done.length === 0) return;
        trackFeature("hours", "ended_shifts_dismissed", { count: done.length });
        offerUndo(
          `Dismissed ${done.length} ${done.length === 1 ? "shift" : "shifts"} from ended schedules.`,
          async () => {
            const back = await Promise.all(done.map((p) => removeSkip(p.scheduleId, p.date)));
            await changed();
            return back.every(Boolean);
          },
          { done: "Shifts are back on your list" },
        );
        await changed();
      },
    );
  };

  const saveNote = (j: JustConfirmed) =>
    withBusy([j.entryId], async () => {
      if (!user) return;
      const text = noteDraft[j.entryId] ?? "";
      if (!text.trim()) return;
      if (!(await saveShiftNote(user.id, j.entryId, text))) {
        sonner.error("Couldn't save that note. Try again in a moment.");
        return;
      }
      trackFeature("hours", "shift_note_added");
      setJustConfirmed((l) => l.filter((x) => x.entryId !== j.entryId));
      sonner.success("Saved to your journal log");
      void qc.invalidateQueries({ queryKey: ["journal"] });
      onChanged?.();
    });

  if (available && loadFailed && pending.length === 0 && justConfirmed.length === 0) {
    return (
      <p role="status" className="rounded-lg border border-border bg-surface px-4 py-2.5 text-ui text-muted-foreground">
        Couldn't check your weekly shifts.{" "}
        <button type="button" className="link font-medium" onClick={() => void refresh()}>
          Retry
        </button>
      </p>
    );
  }
  if (!available || (pending.length === 0 && justConfirmed.length === 0)) return null;

  // Set aside for the day: one quiet line, still one tap away.
  if (dismissed && justConfirmed.length === 0) {
    return (
      <section ref={root} aria-label="Shifts to confirm" className="rounded-lg border border-border bg-surface px-4 py-2.5 text-ui">
        <span className="text-foreground">
          {pending.length} {pending.length === 1 ? "shift" : "shifts"} to confirm
        </span>{" "}
        <button
          type="button"
          className="link font-medium"
          onClick={() => {
            setDismissed(false);
            setDismissedState(false);
          }}
        >
          Show
        </button>
      </section>
    );
  }

  return (
    <section ref={root} aria-labelledby="shifts-title" className="rounded-lg border border-primary/30 bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="shifts-title" className="text-lg font-semibold text-foreground">
          Shifts to confirm
        </h2>
        <div className="flex flex-wrap items-baseline gap-3">
          {pending.some((p) => p.ended) && (
            <button type="button" className="link text-meta" disabled={pending.some((p) => p.ended && busy.has(p.key))} onClick={() => void dismissEnded()}>
              Dismiss {pending.every((p) => p.ended) ? "these" : "the ones from ended schedules"}
            </button>
          )}
          {pending.length > 2 && (
            <Button size="sm" disabled={pending.some((p) => busy.has(p.key))} onClick={() => void confirmAll()}>
              Confirm all {pending.length}
            </Button>
          )}
          <button
            type="button"
            className="link text-meta"
            onClick={() => {
              setDismissed(true);
              setDismissedState(true);
            }}
          >
            Not now
          </button>
        </div>
      </div>

      <ul className="mt-2 divide-y divide-border">
        {justConfirmed.map((j) => (
          <li key={j.entryId} className="py-3">
            <p className="text-ui text-foreground">Confirmed: {j.label}</p>
            <form
              className="mt-2 flex flex-col gap-2 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                void saveNote(j);
              }}
            >
              <label className="sr-only" htmlFor={`note-${j.entryId}`}>
                Anything you want to remember from this shift?
              </label>
              <Input
                id={`note-${j.entryId}`}
                value={noteDraft[j.entryId] ?? ""}
                maxLength={2000}
                placeholder="Anything you want to remember from this shift?"
                onChange={(e) => setNoteDraft((d) => ({ ...d, [j.entryId]: e.target.value }))}
              />
              <div className="flex gap-2">
                <Button type="submit" size="sm" variant="secondary" disabled={!(noteDraft[j.entryId] ?? "").trim() || busy.has(j.entryId)}>
                  Save
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setJustConfirmed((l) => l.filter((x) => x.entryId !== j.entryId))}>
                  Skip
                </Button>
              </div>
            </form>
          </li>
        ))}

        {pending.map((p) => {
          const isBusy = busy.has(p.key);
          const editing = changing?.key === p.key;
          return (
            <li key={p.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="min-w-0 text-ui text-foreground">
                <span className="tabular-nums">{shiftDateLabel(p.date)}</span> · <span className="font-medium">{displayName(p.organization_name) || p.organization_name}</span> ·{" "}
                <span className="tabular-nums">{formatHours(p.hours)} hrs</span>
                {p.ended ? <span className="text-muted-foreground"> · from a schedule you ended</span> : p.paused ? <span className="text-muted-foreground"> · paused schedule</span> : null}
              </p>
              {editing ? (
                <form
                  className="flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const h = parseFloat(changing.value);
                    if (!Number.isFinite(h) || h <= 0 || h > MAX_SESSION_HOURS) {
                      sonner.error(`Enter hours between 0 and ${MAX_SESSION_HOURS}.`);
                      return;
                    }
                    void confirmOne(p, h);
                  }}
                >
                  <label className="sr-only" htmlFor={`hrs-${p.key}`}>
                    Hours for {shiftDateLabel(p.date)}
                  </label>
                  <Input
                    id={`hrs-${p.key}`}
                    className="h-9 w-24"
                    type="number"
                    inputMode="decimal"
                    min="0.25"
                    max={MAX_SESSION_HOURS}
                    step="0.25"
                    autoFocus
                    value={changing.value}
                    onChange={(e) => setChanging({ key: p.key, value: e.target.value })}
                  />
                  <Button type="submit" size="sm" disabled={isBusy}>
                    Confirm
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setChanging(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button size="sm" disabled={isBusy} onClick={() => void confirmOne(p)}>
                    Confirm
                  </Button>
                  <Button size="sm" variant="outline" disabled={isBusy} onClick={() => setChanging({ key: p.key, value: String(p.hours) })}>
                    Change hours
                  </Button>
                  <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => void skip(p)}>
                    Didn't go
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
