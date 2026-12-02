import { useMemo } from "react";
import { BentoCard } from "./BentoCard";
import { formatHours, hoursThisWeek } from "./goals";
import { type HourEntry } from "./types";
import { mergeComingUp } from "./dashboardValue";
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

  const upcoming = useMemo(() => mergeComingUp(trackerRows, toISODate(new Date()), 4), [trackerRows]);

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
        <p className="mt-1 text-ui text-muted-foreground">
          Nothing due in the next two weeks. You can set a follow-up date on any saved place or clinic in your tracker.
        </p>
      ) : (
        <ul className="mt-1 divide-y divide-border">
          {upcoming.map((u) => (
            <li key={u.id} className="flex items-baseline justify-between gap-3 py-2 text-ui">
              <span className="min-w-0 truncate text-foreground">{u.name}</span>
              <span className={cn("shrink-0 text-meta", u.kind === "deadline" && u.days <= 3 ? "font-medium text-warning" : "text-muted-foreground")}>
                {u.label} <span className="tabular-nums">· {formatShortDate(u.date)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </BentoCard>
  );
}
