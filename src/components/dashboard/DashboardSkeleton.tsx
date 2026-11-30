import { Skeleton } from "@/components/ui/skeleton";

function Panel({ className, rows = 3 }: { className?: string; rows?: number }) {
  return (
    <div className={`surface rounded-2xl p-5 sm:p-6 ${className ?? ""}`}>
      <Skeleton className="mb-5 h-4 w-32" />
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className="h-4" style={{ width: `${90 - i * 15}%` }} />
        ))}
      </div>
    </div>
  );
}

/** Mirrors the bento grid so data arriving causes no layout jump. */
export function DashboardSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-12" aria-busy="true" aria-label="Loading your dashboard">
      <div className="surface rounded-2xl p-5 sm:p-6 lg:col-span-7">
        <Skeleton className="mb-5 h-4 w-28" />
        <div className="flex items-center gap-6">
          <Skeleton className="h-[132px] w-[132px] shrink-0 rounded-full" />
          <div className="grid flex-1 grid-cols-2 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-3 w-12" />
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>
        </div>
      </div>
      <Panel className="lg:col-span-5" rows={4} />
      <div className="surface rounded-2xl p-5 sm:p-6 lg:col-span-12">
        <Skeleton className="mb-5 h-4 w-40" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      </div>
      <Panel className="lg:col-span-5" />
      <Panel className="lg:col-span-7" />
    </div>
  );
}
