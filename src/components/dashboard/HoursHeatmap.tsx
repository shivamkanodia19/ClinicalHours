import { useEffect, useMemo, useRef } from "react";
import { cn } from "@/lib/utils";
import { formatHours, startOfWeek } from "./goals";
import { type HourEntry, parseDay } from "./types";

interface HoursHeatmapProps {
  entries: HourEntry[];
  /** Number of weeks to show, ending with the current week. */
  weeks?: number;
  className?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** One hue ramp (logo coral), sand-soft for empty days. Data only. */
const LEVELS = ["bg-sand-soft", "bg-brand-coral/30", "bg-brand-coral/55", "bg-brand-coral/80", "bg-primary"];

function level(h: number) {
  if (h <= 0) return 0;
  if (h < 2) return 1;
  if (h < 4) return 2;
  if (h < 7) return 3;
  return 4;
}

function key(d: Date) {
  return d.toLocaleDateString("en-CA");
}

/** GitHub-style calendar heatmap of hours per day (columns = weeks, Monday first). */
export function HoursHeatmap({ entries, weeks = 26, className }: HoursHeatmapProps) {
  const { columns, months, activeDays } = useMemo(() => {
    const byDay = new Map<string, number>();
    for (const e of entries) {
      const k = key(parseDay(e.date));
      byDay.set(k, (byDay.get(k) ?? 0) + e.hours);
    }
    const start = new Date(startOfWeek().getTime() - (weeks - 1) * 7 * DAY_MS);
    const todayKey = key(new Date());
    const cols: { date: Date; k: string; hours: number; future: boolean }[][] = [];
    const monthLabels: { col: number; label: string }[] = [];
    let active = 0;
    for (let w = 0; w < weeks; w++) {
      const col = [];
      for (let d = 0; d < 7; d++) {
        const date = new Date(start);
        date.setDate(start.getDate() + w * 7 + d);
        const k = key(date);
        const hours = byDay.get(k) ?? 0;
        if (hours > 0) active++;
        col.push({ date, k, hours, future: k > todayKey });
        if (date.getDate() === 1 || (w === 0 && d === 0)) {
          monthLabels.push({ col: w, label: date.toLocaleDateString("en-US", { month: "short" }) });
        }
      }
      cols.push(col);
    }
    return { columns: cols, months: monthLabels, activeDays: active };
  }, [entries, weeks]);

  // On a narrow screen the grid is wider than the card: start at the newest weeks so the last column is never the clipped one.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [columns.length]);

  return (
    <div className={cn("min-w-0", className)}>
      <div ref={scroller} className="overflow-x-auto scrollbar-none">
        <div className="inline-block">
          <div className="relative mb-1.5 h-4 text-[11px] text-muted-foreground" aria-hidden>
            {months.map((m, i) =>
              // Skip a label that would collide with the previous one.
              i > 0 && m.col - months[i - 1].col < 3 ? null : (
                <span key={`${m.col}-${m.label}`} className="absolute" style={{ left: `${m.col * 14}px` }}>
                  {m.label}
                </span>
              ),
            )}
          </div>
          <div className="flex gap-[3px]" role="img" aria-label={`Hours logged per day over the last ${weeks} weeks: ${activeDays} active days`}>
            {columns.map((col, ci) => (
              <div key={ci} className="flex flex-col gap-[3px]">
                {col.map((cell) => (
                  <span
                    key={cell.k}
                    className={cn("h-[11px] w-[11px] rounded-[2px]", cell.future ? "bg-transparent" : LEVELS[level(cell.hours)])}
                    title={
                      cell.future
                        ? undefined
                        : `${cell.date.toLocaleDateString("en-US", { month: "short", day: "numeric" })}: ${formatHours(cell.hours)} hrs`
                    }
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between text-meta text-muted-foreground">
        <span className="tabular-nums">
          {activeDays} active {activeDays === 1 ? "day" : "days"}
        </span>
        <span className="flex items-center gap-1" aria-hidden>
          Less
          {LEVELS.map((l) => (
            <span key={l} className={cn("h-[10px] w-[10px] rounded-[2px]", l)} />
          ))}
          More
        </span>
      </div>
    </div>
  );
}
