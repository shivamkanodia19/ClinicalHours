import { Navigate, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAdminCheck } from "@/hooks/useAdminCheck";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

/** Neutral app-frame skeleton while auth/admin status resolves (no spinner, no layout jump). */
function AdminSkeleton() {
  return (
    <div className="flex min-h-dvh bg-background" aria-busy="true">
      <span className="sr-only" role="status" aria-live="polite">
        Loading…
      </span>
      <div className="hidden w-60 shrink-0 space-y-3 border-r border-border p-4 md:block">
        <Skeleton className="h-7 w-36" />
        <div className="space-y-2 pt-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      </div>
      <div className="flex-1 space-y-6 px-4 py-8 sm:px-6">
        <Skeleton className="h-11 w-full rounded-2xl" />
        <Skeleton className="h-9 w-56" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    </div>
  );
}

export function AdminOnlyRoute({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const { isAdmin, isLoading: adminLoading, error: adminError } = useAdminCheck();
  const location = useLocation();
  const queryClient = useQueryClient();

  if (authLoading || adminLoading) {
    return <AdminSkeleton />;
  }

  if (!user) {
    return <Navigate to="/auth" replace state={{ from: location }} />;
  }

  // A failed check is not "not an admin". Let them retry instead of sending them away.
  if (adminError && !isAdmin) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center" role="alert">
        <p className="text-body text-foreground">Couldn&apos;t check your access. Try again.</p>
        <Button onClick={() => void queryClient.invalidateQueries({ queryKey: ["admin-check"] })}>Try again</Button>
      </div>
    );
  }

  if (!isAdmin) {
    return <Navigate to="/" replace state={{ from: location }} />;
  }

  return <>{children}</>;
}
