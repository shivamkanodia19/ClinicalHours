import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

/**
 * RowList: a bordered container with divided rows (spec 6.2, Primer bordered box).
 * Use it instead of a grid of identical cards for listings, saved places, tools and guides.
 *
 *   <RowList aria-label="Hospitals in Austin">
 *     <Row
 *       title="Dell Seton Medical Center"
 *       to="/opportunities/dell-seton"
 *       description="Hospital · Austin, TX · 3.2 mi"
 *       meta={<>Volunteer · Shadowing <span className="tabular-nums">Min age 18</span></>}
 *       trailing={<SaveButton />}
 *     />
 *   </RowList>
 */
export function RowList({
  children,
  className,
  as: Tag = "ul",
  ...rest
}: {
  children: ReactNode;
  className?: string;
  as?: "ul" | "ol" | "div";
  "aria-label"?: string;
  "aria-labelledby"?: string;
}) {
  return (
    <Tag
      className={cn("divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface", className)}
      {...rest}
    >
      {children}
    </Tag>
  );
}

interface RowProps {
  /** Row title (Hanken 600, h4 scale). Underlines on row hover when the row is a link. */
  title: ReactNode;
  /** Internal route. Makes the whole row a link (via a stretched title link). */
  to?: string;
  /** External URL alternative to `to`. Opens in a new tab. */
  href?: string;
  onClick?: () => void;
  /** One short line under the title (meta, muted). Put category text in text-indigo here. */
  description?: ReactNode;
  /** Second meta line for data: tags, min age, last checked. Use tabular-nums for numbers. */
  meta?: ReactNode;
  /** Right side: a Save icon button, a chevron, a number, or one status Badge. Stays clickable. */
  trailing?: ReactNode;
  /** Saved/selected state: primary-soft background and a 2px left bar. */
  selected?: boolean;
  /** Rendered element. Use "div" inside RowList as="div". */
  as?: "li" | "div";
  className?: string;
  /** Heading level for the title, when rows sit under a section heading. Default none (span). */
  titleAs?: "h3" | "h4" | "span";
  /** DOM id, e.g. for scrolling a list row into view from a map marker. */
  id?: string;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

/**
 * One row in a RowList. The title link is stretched over the row so the whole row is clickable,
 * while anything in `trailing` (relative z-10) stays its own button.
 */
export function Row({
  title,
  to,
  href,
  onClick,
  description,
  meta,
  trailing,
  selected = false,
  as: Tag = "li",
  className,
  titleAs: T = "span",
  id,
  onMouseEnter,
  onMouseLeave,
}: RowProps) {
  const interactive = Boolean(to || href || onClick);
  const titleClass =
    "text-h4 font-semibold text-foreground decoration-1 underline-offset-[0.16em] group-hover:underline focus-visible:outline-none";
  const stretch = "after:absolute after:inset-0 after:content-['']";

  let titleNode: ReactNode = title;
  if (to) {
    titleNode = (
      <Link to={to} className={cn(titleClass, stretch)}>
        {title}
      </Link>
    );
  } else if (href) {
    titleNode = (
      <a href={href} target="_blank" rel="noopener noreferrer" className={cn(titleClass, stretch)}>
        {title}
      </a>
    );
  } else if (onClick) {
    titleNode = (
      <button type="button" onClick={onClick} className={cn(titleClass, stretch, "text-left")}>
        {title}
      </button>
    );
  } else {
    titleNode = <span className="text-h4 font-semibold text-foreground">{title}</span>;
  }

  return (
    <Tag
      id={id}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={cn(
        "group relative flex items-start gap-4 px-4 py-3 transition-[background-color] duration-150",
        interactive && "hover:bg-accent focus-within:bg-accent",
        selected && "bg-primary-soft shadow-[inset_2px_0_0_hsl(var(--primary))] hover:bg-primary-soft",
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        <T className="m-0 font-sans text-h4">{titleNode}</T>
        {description && <p className="mt-0.5 text-meta text-muted-foreground">{description}</p>}
        {meta && (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground">{meta}</div>
        )}
      </div>
      {trailing && <div className="relative z-10 flex shrink-0 items-center gap-2 self-center">{trailing}</div>}
    </Tag>
  );
}

export default RowList;
