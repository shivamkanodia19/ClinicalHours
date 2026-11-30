import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SectionProps {
  children: ReactNode;
  id?: string;
  className?: string;
  /** Vertical rhythm: "sm" 2.5/3.5rem, "md" 4/6rem (default), "lg" 5/8rem. */
  spacing?: "none" | "sm" | "md" | "lg";
  /** Wrap children in the site container (default false: PageShell usually already contains). */
  contained?: boolean;
  /** Top hairline divider. */
  divider?: boolean;
  as?: "section" | "div";
  "aria-labelledby"?: string;
}

const SPACING = {
  none: "",
  sm: "py-10 md:py-14",
  md: "py-16 md:py-24",
  lg: "py-20 md:py-32",
} as const;

/** Vertical page section with consistent spacing. */
export function Section({
  children,
  id,
  className,
  spacing = "md",
  contained = false,
  divider = false,
  as: Tag = "section",
  ...rest
}: SectionProps) {
  return (
    <Tag
      id={id}
      aria-labelledby={rest["aria-labelledby"]}
      className={cn("relative scroll-mt-24", SPACING[spacing], divider && "border-t border-border", className)}
    >
      {contained ? <div className="container">{children}</div> : children}
    </Tag>
  );
}

interface SectionHeadingProps {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  /** Right-side slot (e.g. "View all" link). Ignored when centered. */
  action?: ReactNode;
  align?: "left" | "center";
  /** Heading level (default h2). */
  as?: "h2" | "h3";
  id?: string;
  className?: string;
}

/** h2 + optional eyebrow/description for a Section. */
export function SectionHeading({
  title,
  description,
  eyebrow,
  action,
  align = "left",
  as: H = "h2",
  id,
  className,
}: SectionHeadingProps) {
  const centered = align === "center";
  return (
    <div
      className={cn(
        "mb-8 flex flex-col gap-4 md:mb-12",
        centered ? "items-center text-center" : action && "sm:flex-row sm:items-end sm:justify-between",
        className,
      )}
    >
      <div className={cn("max-w-2xl", centered && "mx-auto")}>
        {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
        <H
          id={id}
          className={cn(
            "font-display font-semibold tracking-tight text-foreground",
            H === "h2" ? "text-2xl sm:text-3xl md:text-4xl" : "text-xl sm:text-2xl",
          )}
        >
          {title}
        </H>
        {description && <p className="mt-3 text-base text-muted-foreground sm:text-lg">{description}</p>}
      </div>
      {!centered && action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export default Section;
