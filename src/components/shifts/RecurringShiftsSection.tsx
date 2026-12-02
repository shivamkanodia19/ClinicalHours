import { useState } from "react";
import { toast as sonner } from "sonner";
import { CalendarPlus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { formatHours } from "@/components/dashboard/goals";
import { displayName } from "@/components/opportunities/opportunityUtils";
import { downloadWeeklyShiftIcs } from "@/lib/calendar";
import { firstOnOrAfter, localDate, timeLabel, weekdayPlural } from "@/lib/pendingShifts";
import { deleteSchedule, updateSchedule, type ShiftSchedule } from "@/lib/shiftSchedules";
import { SITE_URL } from "@/lib/site";
import { trackFeature } from "@/lib/tracking";
import { offerUndo } from "@/lib/undoRemove";
import { cn } from "@/lib/utils";

interface Props {
  schedules: ShiftSchedule[];
  onAdd: () => void;
  onEdit: (s: ShiftSchedule) => void;
  onChanged: () => void | Promise<void>;
}

/** "Recurring shifts" on the Hours page: list, add, pause, edit, end, and a calendar alert for each. */
export function RecurringShiftsSection({ schedules, onAdd, onEdit, onChanged }: Props) {
  const { user } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const today = localDate();
  const ended = (s: ShiftSchedule) => !!s.ends_on && s.ends_on < today;
  const live = schedules.filter((s) => !ended(s));
  const past = schedules.filter(ended);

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
      const endsOn = today < s.starts_on ? s.starts_on : today;
      if (!user || !(await updateSchedule(user.id, s.id, { ends_on: endsOn }))) {
        sonner.error("Couldn't save that. Try again in a moment.");
        return;
      }
      trackFeature("hours", "schedule_ended");
      offerUndo(
        `Ended the weekly shift at ${displayName(s.organization_name) || s.organization_name}.`,
        async () => {
          const ok = !!user && (await updateSchedule(user.id, s.id, { ends_on: s.ends_on }));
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
    trackFeature("hours", "schedule_calendar_download");
    downloadWeeklyShiftIcs({
      id: s.id,
      place: displayName(s.organization_name) || s.organization_name,
      weekday: s.weekday,
      firstDate: firstOnOrAfter(s.starts_on > today ? s.starts_on : today, s.weekday),
      startTime: s.start_time,
      hours: s.hours,
      untilDate: s.ends_on,
      logUrl: `${SITE_URL}/hours?confirm=1`,
    });
  };

  const row = (s: ShiftSchedule, isEnded: boolean) => (
    <li key={s.id} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <p className={cn("min-w-0 text-ui", (s.paused || isEnded) && "text-muted-foreground")}>
        <span className="font-medium text-foreground">{weekdayPlural(s.weekday)}</span> ·{" "}
        <span className="font-medium text-foreground">{displayName(s.organization_name) || s.organization_name}</span> ·{" "}
        <span className="tabular-nums">{formatHours(s.hours)} hrs</span>
        {s.start_time ? <> · {timeLabel(s.start_time)}</> : null}
        {isEnded ? <> · Ended</> : s.paused ? <> · Paused</> : null}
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
            <button type="button" className="link" disabled={busy === s.id} onClick={() => void end(s)}>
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
          <p className="mt-2 text-meta text-muted-foreground">The calendar link adds a weekly event that reminds you to log the shift when it ends.</p>
        </>
      )}
    </section>
  );
}
