import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { DataLabel } from "./DataLabel";

/**
 * Stat: a number with a label (spec 6.12). Numbers are always tabular.
 *
 *   <Stat value="62" label="Total hours" size="hero" />        // Fraunces 48-60px, mono label under
 *   <StatRow>
 *     <Stat value="8" label="This month" />                    // Hanken 600 + meta label
 *     <Stat value="40" label="Verified" />
 *   </StatRow>
 *
 * No stat cards with icons. Only show numbers you can back up.
 */
export function Stat({
  value,
  label,
  size = "inline",
  className,
}: {
  value: ReactNode;
  label: ReactNode;
  /** "hero": big serif number (Dashboard / Tracker total only). "inline": secondary stat. */
  size?: "hero" | "inline";
  className?: string;
}) {
  if (size === "hero") {
    return (
      <div className={cn("flex flex-col", className)}>
        <span className="font-display text-5xl font-medium leading-none tracking-[-0.025em] text-foreground tabular-nums md:text-6xl">
          {value}
        </span>
        <DataLabel className="mt-2">{label}</DataLabel>
      </div>
    );
  }
  return (
    <div className={cn("flex flex-col", className)}>
      <span className="text-h3 font-semibold text-foreground tabular-nums">{value}</span>
      <span className="text-meta text-muted-foreground">{label}</span>
    </div>
  );
}

/** Inline row of secondary stats separated by 1px vertical dividers. */
export function StatRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start gap-y-3 [&>*+*]:border-l [&>*+*]:border-border [&>*]:px-6 [&>*:first-child]:pl-0", className)}>
      {children}
    </div>
  );
}

export default Stat;
