import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SectionProps {
  children: ReactNode;
  id?: string;
  className?: string;
  /** Vertical rhythm: "sm" 48px, "md" 64/96px (Home sections, default), "lg" 96/128px. */
  spacing?: "none" | "sm" | "md" | "lg";
  /** Wrap children in the site container (default false: PageShell usually already contains). */
  contained?: boolean;
  /** Top hairline divider. */
  divider?: boolean;
  /** "sunken" puts the section on --surface-sunken (proof bands, footers). */
  tone?: "default" | "sunken";
  as?: "section" | "div";
  "aria-labelledby"?: string;
}

const SPACING = {
  none: "",
  sm: "py-12",
  md: "py-16 md:py-24",
  lg: "py-24 md:py-32",
} as const;

/** Vertical page section with consistent spacing. */
export function Section({
  children,
  id,
  className,
  spacing = "md",
  contained = false,
  divider = false,
  tone = "default",
  as: Tag = "section",
  ...rest
}: SectionProps) {
  return (
    <Tag
      id={id}
      aria-labelledby={rest["aria-labelledby"]}
      className={cn(
        "relative scroll-mt-24",
        SPACING[spacing],
        divider && "border-t border-border",
        tone === "sunken" && "bg-surface-sunken",
        className,
      )}
    >
      {contained ? <div className="container">{children}</div> : children}
    </Tag>
  );
}

interface SectionHeadingProps {
  /** Sentence case, states a fact: "Hospitals near you that take first-time volunteers". */
  title: ReactNode;
  /** One line under the title (body-lg, muted). */
  description?: ReactNode;
  /** Deprecated and ignored. Paper Ledger has no eyebrow labels. */
  eyebrow?: ReactNode;
  /** Right-side text link at the baseline, e.g. <Link className="link">See all 412 in Texas</Link>. */
  action?: ReactNode;
  align?: "left" | "center";
  /** Heading level (default h2, Fraunces). h3 renders in Hanken 600. */
  as?: "h2" | "h3";
  id?: string;
  className?: string;
}

/** Section title + optional description and right-side action link (spec 6.1). */
export function SectionHeading({
  title,
  description,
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
        "mb-8 flex flex-col gap-3",
        centered ? "items-center text-center" : action && "sm:flex-row sm:items-end sm:justify-between sm:gap-6",
        className,
      )}
    >
      <div className={cn("max-w-[60ch]", centered && "mx-auto")}>
        <H
          id={id}
          className={cn(
            "text-foreground",
            H === "h2"
              ? "font-display text-[1.5rem] font-medium leading-[1.15] tracking-[-0.02em] sm:text-h2"
              : "font-sans text-h3 font-semibold",
          )}
        >
          {title}
        </H>
        {description && <p className="mt-2 text-body-lg text-muted-foreground">{description}</p>}
      </div>
      {!centered && action && <div className="shrink-0 text-ui">{action}</div>}
    </div>
  );
}

export default Section;
