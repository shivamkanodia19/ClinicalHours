import type { FunnelStep } from "@/lib/analytics/api";
import { fmtInt, fmtPct, safeRatio } from "@/lib/analytics/format";
import { EmptyNote } from "./ReportCard";

interface FunnelBarsProps {
  steps: FunnelStep[];
  caption: string;
}

/**
 * Horizontal funnel: bar length = share of the first step. Each row prints
 * the count, % of the first step and conversion from the previous step.
 */
export function FunnelBars({ steps, caption }: FunnelBarsProps) {
  if (steps.length === 0 || steps[0].count === 0) {
    return <EmptyNote>No activity in this range.</EmptyNote>;
  }
  const top = steps[0].count;

  return (
    <ol className="space-y-3" aria-label={caption}>
      {steps.map((s, i) => {
        const ofTop = safeRatio(s.count, top);
        const prev = i > 0 ? steps[i - 1].count : null;
        const step = prev !== null ? safeRatio(s.count, prev) : null;
        return (
          <li key={s.key} className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
              <span className="text-foreground">
                <span className="mr-2 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                {s.label}
              </span>
              <span className="flex items-baseline gap-3 tabular-nums">
                <span className="font-medium text-foreground">{fmtInt(s.count)}</span>
                <span className="w-14 text-right text-xs text-muted-foreground">{fmtPct(ofTop, ofTop !== null && ofTop < 0.1 ? 1 : 0)}</span>
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-overlay" aria-hidden="true">
              <div
                className="h-full rounded-full bg-[hsl(var(--chart-1))]"
                style={{ width: `${Math.max(ofTop ? ofTop * 100 : 0, s.count > 0 ? 1 : 0)}%` }}
              />
            </div>
            {step !== null && (
              <p className="text-xs text-muted-foreground">
                {fmtPct(step)} of the previous step
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export default FunnelBars;
