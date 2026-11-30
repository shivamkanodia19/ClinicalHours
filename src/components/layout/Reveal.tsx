import type { ReactNode } from "react";
import { motion, useReducedMotion, type Variants } from "motion/react";
import { VIEWPORT, canObserve, fadeUp, stagger } from "@/lib/motion";

type RevealTag = "div" | "section" | "li" | "ul" | "article" | "header" | "span";

interface RevealProps {
  children: ReactNode;
  className?: string;
  /** Variants to use (default fadeUp). */
  variants?: Variants;
  /** Seconds to delay the reveal. */
  delay?: number;
  as?: RevealTag;
  /** Animate on mount instead of when scrolled into view (use for above-the-fold). */
  immediate?: boolean;
  id?: string;
}

/**
 * Fades + rises content once when it enters the viewport.
 * Renders statically (fully visible) under reduced motion or without IntersectionObserver.
 */
export function Reveal({ children, className, variants = fadeUp, delay = 0, as = "div", immediate, id }: RevealProps) {
  const reduce = useReducedMotion();
  const Tag = motion[as];

  if (reduce || (!immediate && !canObserve())) {
    const Static = as;
    return (
      <Static className={className} id={id}>
        {children}
      </Static>
    );
  }

  const trigger = immediate ? { animate: "visible" } : { whileInView: "visible", viewport: VIEWPORT };

  return (
    <Tag
      id={id}
      className={className}
      initial="hidden"
      {...trigger}
      variants={variants}
      transition={delay ? { delay } : undefined}
    >
      {children}
    </Tag>
  );
}

interface RevealGroupProps extends Omit<RevealProps, "variants" | "delay"> {
  /** Seconds between children. */
  gap?: number;
}

/** Staggers its <RevealItem> children. */
export function RevealGroup({ children, className, as = "div", gap = 0.06, immediate, id }: RevealGroupProps) {
  const reduce = useReducedMotion();
  const Tag = motion[as];

  if (reduce || (!immediate && !canObserve())) {
    const Static = as;
    return (
      <Static className={className} id={id}>
        {children}
      </Static>
    );
  }

  const trigger = immediate ? { animate: "visible" } : { whileInView: "visible", viewport: VIEWPORT };

  return (
    <Tag id={id} className={className} initial="hidden" {...trigger} variants={stagger(gap)}>
      {children}
    </Tag>
  );
}

/** Child of <RevealGroup>. Inherits the parent's hidden/visible state. */
export function RevealItem({
  children,
  className,
  as = "div",
  variants = fadeUp,
}: {
  children: ReactNode;
  className?: string;
  as?: RevealTag;
  variants?: Variants;
}) {
  const reduce = useReducedMotion();
  if (reduce || !canObserve()) {
    const Static = as;
    return <Static className={className}>{children}</Static>;
  }
  const Tag = motion[as];
  return (
    <Tag className={className} variants={variants}>
      {children}
    </Tag>
  );
}
