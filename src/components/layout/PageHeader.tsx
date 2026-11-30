import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Small uppercase label above the title. */
  eyebrow?: ReactNode;
  /** Right-aligned actions (buttons). Stack under the title on mobile. */
  actions?: ReactNode;
  /** Slot above the eyebrow, e.g. <Breadcrumbs />. */
  breadcrumbs?: ReactNode;
  /** "page" = h1 (default). "hero" = larger h1 for landing pages. */
  size?: "page" | "hero";
  align?: "left" | "center";
  className?: string;
}

/** The single h1 block at the top of a page. */
export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  breadcrumbs,
  size = "page",
  align = "left",
  className,
}: PageHeaderProps) {
  const centered = align === "center";
  return (
    <header
      className={cn(
        "mb-8 flex flex-col gap-5 md:mb-10",
        !centered && actions && "md:flex-row md:items-end md:justify-between",
        centered && "items-center text-center",
        className,
      )}
    >
      <div className={cn("min-w-0", centered ? "max-w-3xl" : "max-w-3xl")}>
        {breadcrumbs && <div className="mb-4">{breadcrumbs}</div>}
        {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
        <h1
          className={cn(
            "font-display font-bold text-foreground",
            size === "hero"
              ? "text-4xl leading-[1.05] tracking-tightest sm:text-5xl md:text-6xl"
              : "text-3xl leading-tight tracking-tight sm:text-4xl",
          )}
        >
          {title}
        </h1>
        {description && (
          <p
            className={cn(
              "mt-3 text-muted-foreground",
              size === "hero" ? "text-lg sm:text-xl" : "text-base sm:text-lg",
              centered && "mx-auto",
            )}
          >
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export default PageHeader;
