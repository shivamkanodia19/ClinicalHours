import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface BentoCardProps {
  title?: ReactNode;
  /** Short line under the title (meta, muted). */
  description?: ReactNode;
  /** Right side of the header: a text link or one small secondary button. */
  action?: ReactNode;
  children: ReactNode;
  /**
   * "plain" (default): a section with a heading and no box. Put lists inside a RowList.
   * "card": white panel with a 1px border. Only the hours summary should use it.
   */
  variant?: "plain" | "card";
  className?: string;
  bodyClassName?: string;
  id?: string;
}

/** Dashboard block: Hanken heading, optional action, then content. No icon tiles, no shadows. */
export function BentoCard({
  title,
  description,
  action,
  children,
  variant = "plain",
  className,
  bodyClassName,
  id,
}: BentoCardProps) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn(
        "flex min-w-0 scroll-mt-24 flex-col",
        variant === "card" && "rounded-lg border border-border bg-surface p-6",
        className,
      )}
    >
      {(title || action) && (
        <header className="mb-3 flex items-baseline justify-between gap-4">
          <div className="min-w-0">
            {title && (
              <h2 id={headingId} className="font-sans text-h4 font-semibold text-foreground">
                {title}
              </h2>
            )}
            {description && <p className="mt-0.5 text-meta text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="shrink-0 text-ui">{action}</div>}
        </header>
      )}
      <div className={cn("min-w-0 flex-1", bodyClassName)}>{children}</div>
    </section>
  );
}
