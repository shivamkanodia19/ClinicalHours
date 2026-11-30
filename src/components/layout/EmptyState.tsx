import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  /** Optional small line icon. Shown plain (no tile), in muted color. */
  icon?: LucideIcon;
  /** A plain sentence: "No hours logged yet". */
  title: ReactNode;
  /** One short line suggesting the next step. */
  description?: ReactNode;
  /** One primary action, maybe one secondary. */
  action?: ReactNode;
  /** "card" = sunken area with a dashed outline (default). "plain" = no box. */
  variant?: "card" | "plain";
  size?: "sm" | "md";
  /** "left" (default) or "center". Centered is for full-page empty views like a saved list. */
  align?: "left" | "center";
  /** Heading level for the title. Use "h2" when the empty state sits right under the page h1. */
  headingLevel?: "h2" | "h3";
  className?: string;
}

/** Plain empty / zero-results state (spec 6.11). Always offer a next step via `action`. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  variant = "card",
  size = "md",
  align = "left",
  headingLevel = "h3",
  className,
}: EmptyStateProps) {
  const centered = align === "center";
  const Heading = headingLevel;
  return (
    <div
      className={cn(
        "flex flex-col",
        centered ? "items-center text-center" : "items-start text-left",
        size === "sm" ? "gap-1.5 px-4 py-6" : "gap-2 px-6 py-12",
        variant === "card" && "rounded-lg border border-dashed border-border-strong bg-surface-sunken",
        className,
      )}
    >
      {Icon && <Icon className="mb-1 h-6 w-6 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />}
      <Heading className="font-sans text-h4 font-semibold text-foreground">{title}</Heading>
      {description && <p className="max-w-[52ch] text-ui text-muted-foreground">{description}</p>}
      {action && (
        <div className={cn("mt-3 flex flex-wrap items-center gap-2", centered && "justify-center")}>{action}</div>
      )}
    </div>
  );
}

export default EmptyState;
