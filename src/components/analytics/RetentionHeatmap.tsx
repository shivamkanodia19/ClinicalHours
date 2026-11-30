import { useMemo } from "react";
import type { RetentionCell } from "@/lib/analytics/api";
import { fmtDate, fmtInt, fmtPct } from "@/lib/analytics/format";
import { cn } from "@/lib/utils";
import { EmptyNote } from "./ReportCard";

interface RetentionHeatmapProps {
  cells: RetentionCell[];
  weeks: number;
}

/**
 * Cohort x week grid. Single-hue sequential fill (teal alpha) with the
 * percentage printed in every cell, so color is never the only encoding.
 */
export function RetentionHeatmap({ cells, weeks }: RetentionHeatmapProps) {
  const { cohorts, maxOffset } = useMemo(() => {
    const byWeek = new Map<string, { size: number; cells: Map<number, RetentionCell> }>();
    let maxOff = 0;
    for (const c of cells) {
      const entry = byWeek.get(c.cohort_week) ?? { size: c.cohort_size, cells: new Map() };
      entry.cells.set(c.week_offset, c);
      byWeek.set(c.cohort_week, entry);
      maxOff = Math.max(maxOff, c.week_offset);
    }
    const list = [...byWeek.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
    return { cohorts: list, maxOffset: Math.min(maxOff, weeks - 1) };
  }, [cells, weeks]);

  if (cohorts.length === 0) return <EmptyNote>No student signups in the selected weeks.</EmptyNote>;

  const offsets = Array.from({ length: maxOffset + 1 }, (_, i) => i);

  // Weighted average retention per week offset (only cohorts old enough).
  const avg = offsets.map((o) => {
    let active = 0;
    let size = 0;
    for (const [, c] of cohorts) {
      const cell = c.cells.get(o);
      if (cell) {
        active += cell.active_users;
        size += cell.cohort_size;
      }
    }
    return size > 0 ? active / size : null;
  });

  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[40rem] border-separate border-spacing-[2px] text-xs">
        <caption className="sr-only">Weekly signup cohorts by percentage of students active in each week since signup</caption>
        <thead>
          <tr className="text-muted-foreground">
            <th scope="col" className="sticky left-0 z-[1] bg-card px-2 py-1.5 text-left font-medium">
              Cohort (week of)
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">
              Students
            </th>
            {offsets.map((o) => (
              <th key={o} scope="col" className="px-1 py-1.5 text-center font-medium tabular-nums">
                W{o}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className="sticky left-0 z-[1] bg-card px-2 py-1.5 text-left font-medium text-foreground">
              Average
            </th>
            <td className="px-2 text-right tabular-nums text-muted-foreground">
              {fmtInt(cohorts.reduce((n, [, c]) => n + c.size, 0))}
            </td>
            {avg.map((v, i) => (
              <td key={i} className="rounded-md px-1 py-1.5 text-center font-medium tabular-nums text-foreground">
                {i === 0 ? "100%" : fmtPct(v, 0)}
              </td>
            ))}
          </tr>
          {cohorts.map(([week, c]) => (
            <tr key={week}>
              <th scope="row" className="sticky left-0 z-[1] whitespace-nowrap bg-card px-2 py-1.5 text-left font-normal text-foreground">
                {fmtDate(week)}
              </th>
              <td className="px-2 text-right tabular-nums text-muted-foreground">{fmtInt(c.size)}</td>
              {offsets.map((o) => {
                const cell = c.cells.get(o);
                if (!cell) return <td key={o} aria-label="Not yet reached" />;
                const r = cell.retention ?? 0;
                const alpha = o === 0 ? 0.55 : 0.06 + Math.min(1, r / 0.6) * 0.6;
                return (
                  <td
                    key={o}
                    title={`${fmtInt(cell.active_users)} of ${fmtInt(cell.cohort_size)} active in week ${o}`}
                    className={cn("h-8 rounded-md px-1 text-center tabular-nums", r >= 0.3 || o === 0 ? "text-foreground" : "text-muted-foreground")}
                    style={{ backgroundColor: `hsl(var(--chart-1) / ${alpha.toFixed(3)})` }}
                  >
                    {fmtPct(r, 0)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default RetentionHeatmap;
