import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Visually-hidden live label so screen readers know content is loading. */
function LoadingLabel({ label = "Loading" }: { label?: string }) {
  return (
    <span className="sr-only" role="status" aria-live="polite">
      {label}…
    </span>
  );
}

/** Placeholder matching the fixed top nav (no real links). */
export function NavSkeleton() {
  return (
    <div className="fixed inset-x-0 top-0 z-40 h-nav border-b border-border glass">
      <div className="container flex h-full items-center justify-between">
        <Skeleton className="h-6 w-32" />
        <div className="hidden items-center gap-6 md:flex">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-16" />
        </div>
        <Skeleton className="h-9 w-24 rounded-[0.625rem]" />
      </div>
    </div>
  );
}

/** A generic card: optional media, title, two text lines, footer chips. */
export function CardSkeleton({ media = false, className }: { media?: boolean; className?: string }) {
  return (
    <div className={cn("rounded-2xl border border-border bg-card p-5 shadow-elev-sm", className)}>
      {media && <Skeleton className="-mx-5 -mt-5 mb-5 aspect-[16/9] rounded-b-none rounded-t-2xl" />}
      <div className="flex items-start gap-3">
        <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-5/6" />
      </div>
      <div className="mt-5 flex gap-2">
        <Skeleton className="h-6 w-16 rounded-full" />
        <Skeleton className="h-6 w-20 rounded-full" />
      </div>
    </div>
  );
}

/** Responsive grid of CardSkeletons. */
export function CardGridSkeleton({
  count = 6,
  media = false,
  className,
}: {
  count?: number;
  media?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>
      <LoadingLabel />
      {Array.from({ length: count }).map((_, i) => (
        <CardSkeleton key={i} media={media} />
      ))}
    </div>
  );
}

/** Rows with avatar + two lines + trailing value (lists, tables on mobile). */
export function ListSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("divide-y divide-border rounded-2xl border border-border bg-card", className)}>
      <LoadingLabel />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 p-4">
          <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
          <Skeleton className="h-6 w-14 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Table with header row. */
export function TableSkeleton({ rows = 6, cols = 4, className }: { rows?: number; cols?: number; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-border bg-card", className)}>
      <LoadingLabel />
      <div className="flex gap-4 border-b border-border bg-surface-raised/50 px-4 py-3">
        {Array.from({ length: cols }).map((_, i) => (
          <Skeleton key={i} className="h-3 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4 border-b border-border px-4 py-4 last:border-0">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className={cn("h-3.5 flex-1", c === 0 && "max-w-[40%]")} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Row of KPI stat tiles. */
export function StatSkeleton({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-4 lg:grid-cols-4", className)}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-border bg-card p-5">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-3 h-7 w-24" />
          <Skeleton className="mt-3 h-3 w-16" />
        </div>
      ))}
    </div>
  );
}

/** Page title + description placeholder (matches PageHeader). */
export function PageHeaderSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("mb-8 space-y-3 md:mb-10", className)}>
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-9 w-2/3 max-w-md" />
      <Skeleton className="h-4 w-full max-w-lg" />
    </div>
  );
}

/**
 * Full-page loading shell: nav placeholder + header + card grid.
 * Used as the route-level Suspense fallback and by route guards. Same frame as PageShell,
 * so swapping to real content causes no layout jump.
 */
export function PageSkeleton({ variant = "grid" }: { variant?: "grid" | "list" | "detail" }) {
  return (
    <div className="relative isolate min-h-dvh bg-background">
      <NavSkeleton />
      <div className="container pb-24 pt-[calc(var(--nav-height)+1.5rem)] md:pt-[calc(var(--nav-height)+2.5rem)]">
        <PageHeaderSkeleton />
        {variant === "grid" && <CardGridSkeleton count={6} />}
        {variant === "list" && <ListSkeleton rows={6} />}
        {variant === "detail" && (
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <div className="space-y-4">
              <Skeleton className="aspect-[16/7] w-full rounded-2xl" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-4/5" />
            </div>
            <CardSkeleton />
          </div>
        )}
      </div>
    </div>
  );
}
