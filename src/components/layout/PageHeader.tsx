import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  /** The page's h1. Say a real thing: "Your hours", "Hospitals in Austin that take volunteers". */
  title: ReactNode;
  /** One-sentence lead under the title (body-lg, muted). */
  description?: ReactNode;
  /**
   * Deprecated. Paper Ledger has no eyebrow labels. If passed, it renders as small muted
   * sentence-case text above the title (like a breadcrumb), never uppercase.
   */
  eyebrow?: ReactNode;
  /** Right-aligned actions (one primary at most). Stack under the title on mobile. */
  actions?: ReactNode;
  /** Slot above the title, e.g. <Breadcrumbs />. */
  breadcrumbs?: ReactNode;
  /** "page" = h1 scale (default). "hero" = display scale, Home only. "app" = Hanken h1 for app pages (Dashboard). */
  size?: "page" | "hero" | "app";
  align?: "left" | "center";
  className?: string;
}

/** The single h1 block at the top of a page. Serif title + plain lead. */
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
        "mb-8 flex flex-col gap-4 md:mb-12",
        !centered && actions && "md:flex-row md:items-end md:justify-between",
        centered && "items-center text-center",
        className,
      )}
    >
      <div className="min-w-0 max-w-[60ch]">
        {breadcrumbs && <div className="mb-4 text-meta text-muted-foreground">{breadcrumbs}</div>}
        {eyebrow && !breadcrumbs && <p className="mb-2 text-meta text-muted-foreground">{eyebrow}</p>}
        <h1
          className={cn(
            "text-foreground",
            size === "hero" && "font-display text-display font-medium",
            size === "page" && "font-display text-[1.875rem] font-medium leading-[1.1] tracking-[-0.022em] sm:text-h1",
            size === "app" && "font-sans text-[1.75rem] font-semibold leading-[1.15] tracking-[-0.02em] sm:text-h2",
          )}
        >
          {title}
        </h1>
        {description && (
          <p className={cn("mt-3 text-body-lg text-muted-foreground", centered && "mx-auto")}>{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export default PageHeader;
