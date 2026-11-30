import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * Paper Ledger tags (spec 6.7): small rectangular, pale background with dark same-hue text.
 * Color carries meaning only. At most one per row or card.
 *   success  "Accepting volunteers"   warning "Waitlist"   destructive "Closed"   premium "Premium"
 * Category/type is NOT a badge: write it as plain text-indigo in the meta line.
 * Older variant names (default, soft, indigo, secondary, outline) map to quiet neutral tags.
 */
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-meta font-medium [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary-soft text-primary",
        soft: "bg-primary-soft text-primary",
        secondary: "bg-muted text-foreground",
        outline: "border border-border-strong text-foreground",
        destructive: "bg-destructive-soft text-destructive",
        success: "bg-success-soft text-success",
        warning: "bg-warning-soft text-warning",
        premium: "bg-premium-soft text-premium",
        indigo: "bg-indigo-soft text-indigo",
        info: "bg-info-soft text-info",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
