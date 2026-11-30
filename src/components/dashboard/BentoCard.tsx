import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface BentoCardProps {
  title?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}

/** Shared dashboard panel: hairline surface, consistent header row. */
export function BentoCard({ title, icon: Icon, action, children, className, bodyClassName, id }: BentoCardProps) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn("surface flex min-w-0 flex-col rounded-2xl p-5 shadow-elev-sm sm:p-6", className)}
    >
      {(title || action) && (
        <header className="mb-4 flex items-center justify-between gap-3">
          {title && (
            <h2 id={headingId} className="flex items-center gap-2 text-sm font-semibold text-foreground">
              {Icon && <Icon className="h-4 w-4 text-brand-soft" aria-hidden="true" />}
              {title}
            </h2>
          )}
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className={cn("min-w-0 flex-1", bodyClassName)}>{children}</div>
    </section>
  );
}
