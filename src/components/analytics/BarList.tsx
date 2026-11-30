import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fmtInt } from "@/lib/analytics/format";
import { EmptyNote } from "./ReportCard";

export interface BarListColumn<R> {
  key: string;
  label: string;
  value: (row: R) => number | null;
  format?: (n: number | null) => string;
  /** Hide below the sm breakpoint. */
  hideOnMobile?: boolean;
}

interface BarListProps<R> {
  rows: R[];
  rowKey: (row: R) => string;
  label: (row: R) => ReactNode;
  /** Column whose value drives the bar length (first column by default). */
  barColumn?: string;
  columns: BarListColumn<R>[];
  labelHeader?: string;
  limit?: number;
  empty?: ReactNode;
  caption?: string;
  highlight?: (row: R) => boolean;
}

/**
 * Ranked table with an in-row magnitude bar (single hue). Values are always
 * printed, so the bar is never the only carrier of the number.
 */
export function BarList<R>({
  rows,
  rowKey,
  label,
  barColumn,
  columns,
  labelHeader = "Name",
  limit,
  empty,
  caption,
  highlight,
}: BarListProps<R>) {
  const shown = typeof limit === "number" ? rows.slice(0, limit) : rows;
  if (shown.length === 0) return <>{empty ?? <EmptyNote>No data in this range.</EmptyNote>}</>;

  const barCol = columns.find((c) => c.key === barColumn) ?? columns[0];
  const max = Math.max(1, ...shown.map((r) => barCol.value(r) ?? 0));

  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full border-separate border-spacing-y-1 text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th scope="col" className="px-1 pb-1 text-left font-medium">
              {labelHeader}
            </th>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn("w-16 px-1 pb-1 text-right font-medium sm:w-20", c.hideOnMobile && "hidden sm:table-cell")}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => {
            const v = barCol.value(r) ?? 0;
            const pct = Math.max(2, (v / max) * 100);
            return (
              <tr key={rowKey(r)} className="group">
                <th scope="row" className="relative px-1 py-0 text-left font-normal">
                  <div className="relative flex h-8 min-w-[9rem] items-center overflow-hidden rounded-md">
                    <div
                      className={cn(
                        "absolute inset-y-0 left-0 rounded-md transition-colors",
                        highlight?.(r) ? "bg-[hsl(var(--chart-1)/0.32)]" : "bg-[hsl(var(--chart-1)/0.16)] group-hover:bg-[hsl(var(--chart-1)/0.24)]",
                      )}
                      style={{ width: `${pct}%` }}
                      aria-hidden="true"
                    />
                    <span className="relative z-[1] truncate px-2 text-foreground">{label(r)}</span>
                  </div>
                </th>
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn("px-1 text-right tabular-nums text-foreground", c.hideOnMobile && "hidden sm:table-cell", c !== columns[0] && "text-muted-foreground")}
                  >
                    {(c.format ?? fmtInt)(c.value(r))}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default BarList;
