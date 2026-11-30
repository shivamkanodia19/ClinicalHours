import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  /** Primary/secondary buttons. */
  action?: ReactNode;
  /** "card" = bordered dashed panel (default); "plain" = no border. */
  variant?: "card" | "plain";
  size?: "sm" | "md";
  className?: string;
}

/** Friendly zero-data / no-results state. Always offer a next step via `action`. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  variant = "card",
  size = "md",
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        size === "sm" ? "gap-2 px-4 py-8" : "gap-3 px-6 py-14",
        variant === "card" && "rounded-2xl border border-dashed border-border-strong bg-surface/50",
        className,
      )}
    >
      {Icon && (
        <div
          className={cn(
            "mb-1 flex items-center justify-center rounded-xl border border-border bg-surface-raised text-brand-soft shadow-elev-sm",
            size === "sm" ? "h-9 w-9" : "h-11 w-11",
          )}
        >
          <Icon className={size === "sm" ? "h-4 w-4" : "h-5 w-5"} aria-hidden="true" />
        </div>
      )}
      <h3 className={cn("font-display font-semibold text-foreground", size === "sm" ? "text-base" : "text-lg")}>
        {title}
      </h3>
      {description && <p className="max-w-md text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-3 flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  );
}

export default EmptyState;
