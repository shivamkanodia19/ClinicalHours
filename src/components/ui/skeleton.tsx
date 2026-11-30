import { cn } from "@/lib/utils";

/** Flat sunken block with a 1.2s opacity pulse (spec 6.11). No shimmer gradient. */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("skeleton-shimmer rounded-sm", className)} {...props} />;
}

export { Skeleton };
