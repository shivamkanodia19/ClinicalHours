import { useMemo } from "react";
import { Link } from "react-router-dom";
import { BentoCard } from "./BentoCard";
import { formatHours, hoursThisWeek } from "./goals";
import { type HourEntry } from "./types";
import { mergeComingUp, nextUpcoming, snoozeOneWeek } from "./dashboardValue";
import { useTrackerActions } from "@/components/tracker/useTrackerData";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatShortDate, toISODate, type TrackerRow } from "@/lib/tracker/rows";
import { cn } from "@/lib/utils";

interface ThisWeekCardProps {
  entries: HourEntry[];
  /** Saved sites and the student's own clinics (shared tracker query). */
  trackerRows: TrackerRow[];
  trackerLoading?: boolean;
  className?: string;
}

const DAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function ThisWeekCard({ entries, trackerRows, trackerLoading, className }: ThisWeekCardProps) {
  const days = useMemo(() => hoursThisWeek(entries), [entries]);
  const total = days.reduce((a, b) => a + b, 0);
  const max = Math.max(4, ...days);
  const todayIdx = (new Date().getDay() + 6) % 7;

  const today = toISODate(new Date());
  const upcoming = useMemo(() => mergeComingUp(trackerRows, today, 4), [trackerRows, today]);
  // After "+1 week" a follow-up can land past the window above: say when the next one is instead of "Nothing due".
  const next = useMemo(() => (upcoming.length === 0 ? nextUpcoming(trackerRows, today) : null), [upcoming.length, trackerRows, today]);
  const { updateCell } = useTrackerActions();
  const act = (u: (typeof upcoming)[number], value: string) => {
    const row = trackerRows.find((r) => r.key === u.rowKey);
    if (row) void updateCell(row, u.kind === "deadline" ? "deadline" : "followUp", value);
  };

  return (
    <BentoCard title="This week" className={className}>
      <div className="flex items-end justify-between gap-4 border-y border-border py-4">
        <p className="text-ui text-muted-foreground">
          <span className="block text-h3 font-semibold text-foreground tabular-nums">{formatHours(total)} hrs</span>
          logged since Monday
        </p>
        <ol className="flex h-14 items-end gap-1.5" aria-label="Hours by day this week">
          {days.map((h, i) => (
            <li key={i} className="flex flex-col items-center gap-1">
              <span
                className={cn("w-3 rounded-sm", h > 0 ? "bg-brand-coral" : "bg-sand-soft", i === todayIdx && h === 0 && "bg-sand")}
                style={{ height: `${Math.max(4, (h / max) * 40)}px` }}
                title={`${DAY_NAMES[i]}: ${formatHours(h)} hrs`}
              />
              <span className={cn("text-[11px] leading-none", i === todayIdx ? "font-semibold text-foreground" : "text-muted-foreground")}>
                <span aria-hidden="true">{DAY_LABELS[i]}</span>
                <span className="sr-only">
                  {DAY_NAMES[i]} {formatHours(h)} hours
                </span>
              </span>
            </li>
          ))}
        </ol>
      </div>

      <h3 className="mt-4 text-ui font-semibold text-foreground">Coming up</h3>
      {trackerLoading ? (
        <div className="mt-2 space-y-2" aria-busy="true" aria-label="Loading what is coming up">
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      ) : upcoming.length === 0 ? (
        next ? (
          <p className="mt-1 text-ui text-muted-foreground">
            Next: <span className="tabular-nums">{formatShortDate(next.date)}</span> ·{" "}
            <Link to={`/tracker?q=${encodeURIComponent(next.name)}`} className="text-foreground hover:underline">
              {next.name}
            </Link>
          </p>
        ) : (
          <p className="mt-1 text-ui text-muted-foreground">Nothing due. Add a follow-up date to any saved place.</p>
        )
      ) : (
        <ul className="mt-1 divide-y divide-border">
          {upcoming.map((u) => (
            <li key={u.id} className="py-2 text-ui">
              <div className="flex items-baseline justify-between gap-3">
                <Link to={`/tracker?q=${encodeURIComponent(u.name)}`} className="min-w-0 truncate text-foreground hover:underline">
                  {u.name}
                </Link>
                <span
                  className={cn(
                    "shrink-0 text-meta",
                    u.overdue ? "font-medium text-destructive" : u.kind === "deadline" && u.days <= 3 ? "font-medium text-warning" : "text-muted-foreground",
                  )}
                >
                  {u.label}{" "}
                  <span className="tabular-nums">· {formatShortDate(u.date)}</span>
                </span>
              </div>
              <div className="mt-1 flex gap-1">
                <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-meta" aria-label={`Mark ${u.name} done`} onClick={() => act(u, "")}>
                  Done
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-meta"
                  aria-label={`Push ${u.name} back one week`}
                  onClick={() => act(u, snoozeOneWeek(u.date, today))}
                >
                  +1 week
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </BentoCard>
  );
}
