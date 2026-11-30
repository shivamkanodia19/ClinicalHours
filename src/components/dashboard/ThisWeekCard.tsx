import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Bell, CalendarClock, CalendarDays, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BentoCard } from "./BentoCard";
import { formatHours, hoursThisWeek } from "./goals";
import { type HourEntry, type Opportunity, daysUntil, deadlineLabel } from "./types";
import { cn } from "@/lib/utils";

interface ThisWeekCardProps {
  entries: HourEntry[];
  opportunities: Opportunity[];
  className?: string;
}

const DAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function ThisWeekCard({ entries, opportunities, className }: ThisWeekCardProps) {
  const days = useMemo(() => hoursThisWeek(entries), [entries]);
  const total = days.reduce((a, b) => a + b, 0);
  const max = Math.max(4, ...days);
  const todayIdx = (new Date().getDay() + 6) % 7;

  const upcoming = useMemo(() => {
    const items: { id: string; name: string; label: string; kind: "deadline" | "reminder"; days: number }[] = [];
    for (const o of opportunities) {
      if (o.deadline) {
        const d = daysUntil(o.deadline);
        if (d >= 0 && d <= 21) items.push({ id: `${o.id}-d`, name: o.name, label: deadlineLabel(o.deadline) ?? "", kind: "deadline", days: d });
      }
      if (o.reminder_date) {
        const d = daysUntil(o.reminder_date);
        if (d >= 0 && d <= 14)
          items.push({
            id: `${o.id}-r`,
            name: o.name,
            label: d === 0 ? "Follow up today" : d === 1 ? "Follow up tomorrow" : `Follow up in ${d} days`,
            kind: "reminder",
            days: d,
          });
      }
    }
    return items.sort((a, b) => a.days - b.days).slice(0, 3);
  }, [opportunities]);

  return (
    <BentoCard
      title="This week"
      icon={CalendarDays}
      className={className}
      action={
        <Button asChild size="sm" variant="outline" className="h-8 gap-1.5">
          <Link to="/hours?log=1">
            <Plus className="h-3.5 w-3.5" aria-hidden /> Log hours
          </Link>
        </Button>
      }
    >
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="font-display text-3xl font-bold tabular-nums text-foreground">
            {formatHours(total)}
            <span className="ml-1 text-sm font-normal text-muted-foreground">hrs</span>
          </p>
          <p className="text-xs text-muted-foreground">logged since Monday</p>
        </div>
        <ol className="flex h-16 items-end gap-1.5" aria-label="Hours by day this week">
          {days.map((h, i) => (
            <li key={i} className="flex flex-col items-center gap-1">
              <span
                className={cn(
                  "w-3 rounded-sm sm:w-4",
                  h > 0 ? "bg-primary" : "bg-surface-raised",
                  i === todayIdx && h === 0 && "bg-border-strong",
                )}
                style={{ height: `${Math.max(6, (h / max) * 48)}px` }}
                title={`${DAY_NAMES[i]}: ${formatHours(h)} hrs`}
              />
              <span className={cn("text-[10px]", i === todayIdx ? "font-semibold text-foreground" : "text-muted-foreground")}>
                {DAY_LABELS[i]}
                <span className="sr-only">
                  {" "}
                  {DAY_NAMES[i]} {formatHours(h)} hours
                </span>
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-5 border-t border-border pt-4">
        <p className="mb-2 text-xs font-medium text-muted-foreground">Coming up</p>
        {upcoming.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No deadlines or follow-ups in the next two weeks. Set reminders from any saved opportunity.
          </p>
        ) : (
          <ul className="space-y-2">
            {upcoming.map((u) => (
              <li key={u.id} className="flex items-center gap-3 text-sm">
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border",
                    u.kind === "deadline" ? "border-warning/30 bg-warning/10 text-warning" : "border-info/30 bg-info/10 text-info",
                  )}
                >
                  {u.kind === "deadline" ? <CalendarClock className="h-3.5 w-3.5" aria-hidden /> : <Bell className="h-3.5 w-3.5" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1 truncate text-foreground">{u.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{u.label}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </BentoCard>
  );
}
