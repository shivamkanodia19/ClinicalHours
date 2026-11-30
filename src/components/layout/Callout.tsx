import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Callout (spec 6.15).
 *   variant="inset" (default): GOV.UK inset text. 4px left rule, no background, no icon.
 *   variant="info": tip box. Pale info background, 4px info rule.
 *   variant="warning": GOV.UK warning text. A bold "!" in a circle plus bold text.
 */
export function Callout({
  children,
  variant = "inset",
  title,
  className,
}: {
  children: ReactNode;
  variant?: "inset" | "info" | "warning";
  title?: ReactNode;
  className?: string;
}) {
  if (variant === "warning") {
    return (
      <div className={cn("flex items-start gap-3 py-1", className)} role="note">
        <span
          aria-hidden="true"
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-ui font-bold text-background"
        >
          !
        </span>
        <div className="font-semibold text-foreground">
          <span className="sr-only">Warning: </span>
          {title && <p className="mb-1">{title}</p>}
          {children}
        </div>
      </div>
    );
  }
  return (
    <div className={cn(variant === "info" ? "callout-info" : "inset-text", "text-body text-foreground", className)}>
      {title && <p className="mb-1 font-semibold">{title}</p>}
      {children}
    </div>
  );
}

export default Callout;
