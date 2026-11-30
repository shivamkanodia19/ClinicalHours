import type { ReactNode } from "react";
import type { Variants } from "motion/react";

type RevealTag = "div" | "section" | "li" | "ul" | "article" | "header" | "span";

interface RevealProps {
  children: ReactNode;
  className?: string;
  /** Ignored. Kept for compatibility with older call sites. */
  variants?: Variants;
  /** Ignored. Kept for compatibility. */
  delay?: number;
  as?: RevealTag;
  /** Ignored. Kept for compatibility. */
  immediate?: boolean;
  id?: string;
}

/**
 * Paper Ledger has no scroll reveals (spec section 9). <Reveal> renders its element as-is, fully
 * opaque, with no animation. (Even a short CSS fade can sit at partial opacity while a tab is in
 * the background or during a screenshot, which is the washed-out card bug.)
 */
export function Reveal({ children, className, as = "div", id }: RevealProps) {
  const Tag = as;
  return (
    <Tag id={id} className={className}>
      {children}
    </Tag>
  );
}

interface RevealGroupProps extends Omit<RevealProps, "variants" | "delay"> {
  /** Ignored. Kept for compatibility. */
  gap?: number;
}

/** Plain wrapper (no stagger). */
export function RevealGroup({ children, className, as = "div", id }: RevealGroupProps) {
  const Tag = as;
  return (
    <Tag id={id} className={className}>
      {children}
    </Tag>
  );
}

/** Plain element. The group already faded in. */
export function RevealItem({
  children,
  className,
  as = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: RevealTag;
  variants?: Variants;
}) {
  const Tag = as;
  return <Tag className={className}>{children}</Tag>;
}
