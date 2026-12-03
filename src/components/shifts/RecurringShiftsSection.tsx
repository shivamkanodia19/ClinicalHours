import { useState } from "react";
import { toast as sonner } from "sonner";
import { CalendarPlus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { formatHours } from "@/components/dashboard/goals";
import { displayName } from "@/components/opportunities/opportunityUtils";
import { downloadWeeklyShiftIcs } from "@/lib/calendar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { firstOnOrAfter, isScheduleEnded, localDate, shiftDateLabel, timeLabel, weekdayPlural, type PendingShift } from "@/lib/pendingShifts";
import { createSchedule, deleteSchedule, updateSchedule, type ShiftSchedule } from "@/lib/shiftSchedules";
import { SITE_URL } from "@/lib/site";
import { trackFeature } from "@/lib/tracking";
import { offerUndo } from "@/lib/undoRemove";
import { cn } from "@/lib/utils";

interface Props {
  schedules: ShiftSchedule[];
  onAdd: () => void;
  onEdit: (s: ShiftSchedule) => void;
  onChanged: () => void | Promise<void>;
  /** Shifts waiting for confirmation: a paused schedule says how many of its earlier shifts are still on that list. */
  pending?: PendingShift[];
}

/** "Recurring shifts" on the Hours page: list, add, pause, edit, end, and a calendar alert for each. */
export function RecurringShiftsSection({ schedules, onAdd, onEdit, onChanged, pending = [] }: Props) {
  const { user } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState<ShiftSchedule | null>(null);
  const today = localDate();
  const ended = (s: ShiftSchedule) => isScheduleEnded(s, today);
  const live = schedules.filter((s) => !ended(s));
  const past = schedules.filter(ended);
  const dueCount = (s: ShiftSchedule) => pending.filter((p) => p.scheduleId === s.id).length;

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  const setPaused = (s: ShiftSchedule, paused: boolean) =>
    run(s.id, async () => {
      if (!user || !(await updateSchedule(user.id, s.id, { paused }))) {
        sonner.error("Couldn't save that. Try again in a moment.");
        return;
      }
      trackFeature("hours", paused ? "schedule_paused" : "schedule_resumed");
      await onChanged();
    });

  const end = (s: ShiftSchedule) =>
    run(s.id, async () => {
      const name = displayName(s.organization_name) || s.organization_name;
      if (!user) return;
      if (s.starts_on > today) {
        // Not started yet: an end date can't be before the start date, so ending it removes it. Undo puts it back.
        if (!(await deleteSchedule(user.id, s.id))) {
          sonner.error("Couldn't save that. Try again in a moment.");
          return;
        }
        trackFeature("hours", "schedule_ended", { not_started: true });
        offerUndo(
          `Ended the weekly shift at ${name}.`,
          async () => {
            const back = await createSchedule(user.id, {
              opportunity_id: s.opportunity_id,
              organization_name: s.organization_name,
              activity_type: s.activity_type,
              care_level: s.care_level,
              weekday: s.weekday,
              start_time: s.start_time,
              hours: s.hours,
              starts_on: s.starts_on,
              ends_on: s.ends_on,
            });
            await onChanged();
            return !!back;
          },
          { done: "Weekly shift is back" },
        );
        await onChanged();
        return;
      }
      if (!(await updateSchedule(user.id, s.id, { ends_on: today }))) {
        sonner.error("Couldn't end that shift. Try again in a moment.");
        return;
      }
      trackFeature("hours", "schedule_ended");
      offerUndo(
        `Ended the weekly shift at ${name}. It moved to Ended below.`,
        async () => {
          const ok = await updateSchedule(user.id, s.id, { ends_on: s.ends_on });
          await onChanged();
          return ok;
        },
        { done: "Weekly shift is back" },
      );
      await onChanged();
    });

  const remove = (s: ShiftSchedule) =>
    run(s.id, async () => {
      if (!window.confirm(`Remove this weekly shift at ${s.organization_name}? Hours you already logged stay.`)) return;
      if (!user || !(await deleteSchedule(user.id, s.id))) {
        sonner.error("Couldn't remove that. Try again in a moment.");
        return;
      }
      trackFeature("hours", "schedule_removed");
      await onChanged();
    });

  const calendar = (s: ShiftSchedule) => {
    const ok = downloadWeeklyShiftIcs({
      id: s.id,
      place: displayName(s.organization_name) || s.organization_name,
      weekday: s.weekday,
      firstDate: firstOnOrAfter(s.starts_on > today ? s.starts_on : today, s.weekday),
      startTime: s.start_time,
      hours: s.hours,
      untilDate: s.ends_on,
      logUrl: `${SITE_URL}/hours?confirm=1`,
    });
    if (ok) trackFeature("hours", "schedule_calendar_download");
    else sonner.message("This weekly shift has ended, so there is nothing to add to your calendar.");
  };

  const row = (s: ShiftSchedule, isEnded: boolean) => (
    <li key={s.id} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <p className={cn("min-w-0 text-ui", (s.paused || isEnded) && "text-muted-foreground")}>
        <span className="font-medium text-foreground">{weekdayPlural(s.weekday)}</span> ·{" "}
        <span className="font-medium text-foreground">{displayName(s.organization_name) || s.organization_name}</span> ·{" "}
        <span className="tabular-nums">{formatHours(s.hours)} hrs</span>
        {s.start_time ? <> · {timeLabel(s.start_time)}</> : null}
        {isEnded ? <> · Ended{s.ends_on ? ` ${shiftDateLabel(s.ends_on)}` : ""}</> : s.paused ? <> · Paused</> : null}
        {!isEnded && s.paused && dueCount(s) > 0 ? (
          <span className="block text-meta">
            Paused. {dueCount(s)} earlier {dueCount(s) === 1 ? "shift" : "shifts"} still to confirm, above.
          </span>
        ) : null}
        {!isEnded && !s.start_time ? <span className="block text-meta">No start time: the calendar event is set for 5:00 PM.</span> : null}
      </p>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-meta">
        {!isEnded && (
          <>
            <button type="button" className="link" disabled={busy === s.id} onClick={() => void setPaused(s, !s.paused)}>
              {s.paused ? "Resume" : "Pause"}
            </button>
            <button type="button" className="link" onClick={() => onEdit(s)}>
              Edit
            </button>
            <button type="button" className="link" disabled={busy === s.id} onClick={() => setConfirmEnd(s)}>
              End
            </button>
            {!s.paused && (
              <button type="button" className="link inline-flex items-center gap-1" onClick={() => calendar(s)} aria-label={`Add ${weekdayPlural(s.weekday)} at ${s.organization_name} to your calendar`}>
                <CalendarPlus className="h-3.5 w-3.5" aria-hidden /> Calendar
              </button>
            )}
          </>
        )}
        {isEnded && (
          <button type="button" className="link" disabled={busy === s.id} onClick={() => void remove(s)}>
            Remove
          </button>
        )}
      </div>
    </li>
  );

  return (
    <section aria-labelledby="recurring-title">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 id="recurring-title" className="font-sans text-h4 font-semibold text-foreground">
          Recurring shifts
        </h2>
        <Button variant="outline" size="sm" onClick={onAdd}>
          <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add a weekly shift
        </Button>
      </div>
      {schedules.length === 0 ? (
        <p className="text-ui text-muted-foreground">Same place every week? Set it once and confirm each shift with one tap.</p>
      ) : (
        <>
          {live.length > 0 && <ul className="divide-y divide-border rounded-lg border border-border bg-surface">{live.map((s) => row(s, false))}</ul>}
          {past.length > 0 && (
            <details className="mt-3 rounded-lg border border-border bg-surface">
              <summary className="cursor-pointer px-4 py-2.5 text-ui text-muted-foreground">Ended ({past.length})</summary>
              <ul className="divide-y divide-border border-t border-border">{past.map((s) => row(s, true))}</ul>
            </details>
          )}
          {live.some((s) => !s.paused) && (
            <p className="mt-2 text-meta text-muted-foreground">The calendar link adds a weekly event that reminds you to log the shift when it ends.</p>
          )}
        </>
      )}
      <AlertDialog open={!!confirmEnd} onOpenChange={(o) => !o && setConfirmEnd(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>End this weekly shift?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmEnd ? `${weekdayPlural(confirmEnd.weekday)} at ${displayName(confirmEnd.organization_name) || confirmEnd.organization_name} stops showing up to confirm. Hours you already logged stay, and you can undo this right after. Past shifts you haven't confirmed yet stay on your list, marked as from an ended schedule, until you confirm or dismiss them.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const s = confirmEnd;
                setConfirmEnd(null);
                if (s) void end(s);
              }}
            >
              End it
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
