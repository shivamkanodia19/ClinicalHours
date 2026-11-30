import { Skeleton } from "@/components/ui/skeleton";

/** Mirrors the two-column dashboard so data arriving causes no layout jump. */
export function DashboardSkeleton() {
  return (
    <div className="grid gap-12 lg:grid-cols-12 lg:gap-8" aria-busy="true" aria-label="Loading your dashboard">
      <div className="space-y-12 lg:col-span-8">
        <div className="rounded-lg border border-border bg-surface p-6">
          <Skeleton className="mb-6 h-4 w-40" />
          <div className="flex items-center gap-8">
            <Skeleton className="h-[136px] w-[136px] shrink-0 rounded-full" />
            <div className="flex-1 space-y-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-4" />
              ))}
            </div>
          </div>
        </div>
        <div>
          <Skeleton className="mb-4 h-4 w-32" />
          <div className="divide-y divide-border rounded-lg border border-border bg-surface">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="space-y-2 px-4 py-3">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="space-y-12 lg:col-span-4">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="space-y-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-3/5" />
          </div>
        ))}
      </div>
    </div>
  );
}
