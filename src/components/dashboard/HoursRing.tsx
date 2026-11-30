import { HOUR_TYPE_STROKE, hourTypeLabel } from "./hourTypes";
import { formatHours } from "./goals";

interface HoursRingProps {
  /** [activity_type, hours] pairs, largest first. */
  segments: [string, number][];
  total: number;
  size?: number;
  /** Show the total in the middle. Turn off when a big Stat sits next to the ring. */
  showTotal?: boolean;
  className?: string;
}

const R = 52;
const C = 2 * Math.PI * R;
const GAP = 2; // px of circumference between segments

/**
 * The hours ring (spec 8): the logo swirl's colors as arcs, one per kind of hours.
 * Decorative graphic; the same numbers are always shown as text next to it.
 */
export function HoursRing({
  segments,
  total,
  size = 152,
  showTotal = true,
  className,
}: HoursRingProps) {
  let offset = 0;
  const multi = segments.filter(([, h]) => h > 0).length > 1;
  return (
    <div className={className} style={{ width: size, height: size }}>
      <div className="relative h-full w-full">
        <svg
          viewBox="0 0 120 120"
          className="h-full w-full -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx="60"
            cy="60"
            r={R}
            fill="none"
            stroke="hsl(var(--sand-soft))"
            strokeWidth="10"
          />
          {total > 0 &&
            segments.map(([type, hrs]) => {
              const len = (hrs / total) * C;
              const dash = Math.max(len - (multi ? GAP : 0), 0);
              const el = (
                <circle
                  key={type}
                  cx="60"
                  cy="60"
                  r={R}
                  fill="none"
                  stroke={HOUR_TYPE_STROKE[type] ?? "hsl(var(--border-strong))"}
                  strokeWidth="10"
                  strokeDasharray={`${dash} ${C - dash}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += len;
              return el;
            })}
        </svg>
        {showTotal && (
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-display text-4xl font-medium leading-none tracking-[-0.025em] text-foreground tabular-nums">
              {formatHours(total)}
            </span>
            <span className="mt-1 text-meta text-muted-foreground">hours</span>
          </div>
        )}
      </div>
      <span className="sr-only">
        {formatHours(total)} hours in total:{" "}
        {segments
          .map(([t, h]) => `${hourTypeLabel(t)} ${formatHours(h)}`)
          .join(", ")}
      </span>
    </div>
  );
}
