import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * DataLabel: JetBrains Mono 11px uppercase (spec 2, Oxide rule).
 * ONLY for true data labels: "Total hours", "Min age", "Hours/week". Write the text in sentence
 * case; CSS uppercases it. Never use it as a section eyebrow or above a headline.
 */
export function DataLabel({
  children,
  className,
  as: Tag = "span",
}: {
  children: ReactNode;
  className?: string;
  as?: "span" | "dt" | "p" | "div" | "th";
}) {
  return <Tag className={cn("data-label", className)}>{children}</Tag>;
}

export default DataLabel;
