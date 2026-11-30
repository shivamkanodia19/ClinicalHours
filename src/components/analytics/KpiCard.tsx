import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { pctChange } from "@/lib/analytics/format";
import { InfoTip } from "./InfoTip";

interface KpiCardProps {
  label: string;
  value: string;
  current: number | null;
  previous: number | null;
  previousLabel?: string;
  definition: ReactNode;
  /** Secondary line under the value, e.g. "412 entries". */
  sub?: ReactNode;
  loading?: boolean;
  /** Format for the previous value in the comparison line. */
  formatPrevious?: (n: number | null) => string;
  /** For rates: show the change in percentage points instead of relative %. */
  deltaMode?: "relative" | "points";
}

export function KpiCard({
  label,
  value,
  current,
  previous,
  previousLabel = "previous period",
  definition,
  sub,
  loading,
  formatPrevious,
  deltaMode = "relative",
}: KpiCardProps) {
  let delta: number | null;
  let deltaText: string;
  if (deltaMode === "points") {
    delta = current !== null && previous !== null ? current - previous : null;
    deltaText = delta === null ? "—" : `${delta >= 0 ? "+" : ""}${(delta * 100).toFixed(1)} pts`;
  } else {
    delta = pctChange(current, previous);
    deltaText = delta === null ? "—" : `${delta >= 0 ? "+" : ""}${(delta * 100).toFixed(Math.abs(delta) < 0.1 ? 1 : 0)}%`;
  }
  const flat = delta !== null && Math.abs(delta) < 0.005;
  const up = delta !== null && !flat && delta > 0;
  const Icon = delta === null || flat ? Minus : up ? ArrowUpRight : ArrowDownRight;

  return (
    <div className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-4 shadow-elev-sm">
      <div className="flex items-center gap-1">
        <p className="truncate text-sm text-muted-foreground">{label}</p>
        <InfoTip label={`How ${label} is calculated`}>{definition}</InfoTip>
      </div>
      {loading ? (
        <>
          <Skeleton className="mt-2 h-8 w-24" />
          <Skeleton className="mt-3 h-4 w-32" />
        </>
      ) : (
        <>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums tracking-tight text-foreground sm:text-[1.75rem]">
            {value}
          </p>
          {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
          <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-3 text-xs">
            <span
              className={cn(
                "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium tabular-nums",
                delta === null || flat
                  ? "bg-surface-overlay text-muted-foreground"
                  : up
                    ? "bg-success/10 text-success"
                    : "bg-destructive/10 text-destructive",
              )}
            >
              <Icon className="h-3 w-3" aria-hidden="true" />
              <span>{deltaText}</span>
              <span className="sr-only">{delta === null ? "no comparison available" : up ? "increase" : flat ? "no change" : "decrease"}</span>
            </span>
            <span className="text-muted-foreground">
              vs {formatPrevious ? formatPrevious(previous) : previous ?? "—"} {previousLabel}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

export default KpiCard;
