import type { ReactNode } from "react";
import { AlertCircle, DatabaseZap } from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { analyticsErrorMessage, isBackendMissing } from "@/lib/analytics/api";
import { InfoTip } from "./InfoTip";

interface ReportCardProps {
  title: ReactNode;
  /** Exact definition shown in the (i) tooltip. */
  info?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Highlight (e.g. AI assistants). */
  tone?: "default" | "accent";
  id?: string;
}

/** Bordered panel with a header row; the building block of every report. */
export function ReportCard({
  title,
  info,
  description,
  actions,
  children,
  className,
  bodyClassName,
  tone = "default",
  id,
}: ReportCardProps) {
  return (
    <section
      id={id}
      className={cn(
        "flex min-w-0 flex-col rounded-2xl border bg-card shadow-elev-sm",
        tone === "accent" ? "border-primary/30 bg-primary/[0.03]" : "border-border",
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h2 className="font-display text-base font-semibold tracking-tight text-foreground">{title}</h2>
            {info && <InfoTip label={`About ${typeof title === "string" ? title : "this report"}`}>{info}</InfoTip>}
          </div>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
      <div className={cn("min-w-0 flex-1 px-5 pb-5 pt-4", bodyClassName)}>{children}</div>
    </section>
  );
}

interface QueryLike<T> {
  data: T | undefined;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
}

interface ReportStateProps<T> {
  query: QueryLike<T>;
  skeleton?: ReactNode;
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  children: (data: T) => ReactNode;
}

/** Renders skeleton / error / empty / data for a report body. */
export function ReportState<T>({ query, skeleton, isEmpty, empty, children }: ReportStateProps<T>) {
  if (query.isLoading && query.data === undefined) {
    return <>{skeleton ?? <BodySkeleton />}</>;
  }
  if (query.isError && query.data === undefined) {
    return <ReportError error={query.error} onRetry={() => query.refetch()} />;
  }
  if (query.data === undefined) return <>{skeleton ?? <BodySkeleton />}</>;
  if (isEmpty?.(query.data)) {
    return <>{empty ?? <EmptyNote>No data in this range.</EmptyNote>}</>;
  }
  return <>{children(query.data)}</>;
}

export function BodySkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-5" style={{ width: `${92 - i * 11}%` }} />
      ))}
    </div>
  );
}

export function EmptyNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        "rounded-xl border border-dashed border-border-strong bg-surface/50 px-4 py-6 text-center text-sm text-muted-foreground",
        className,
      )}
    >
      {children}
    </p>
  );
}

export function ReportError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const missing = isBackendMissing(error);
  const Icon = missing ? DatabaseZap : AlertCircle;
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border-strong bg-surface/50 px-4 py-6 text-center">
      <Icon className={cn("h-5 w-5", missing ? "text-warning" : "text-destructive")} aria-hidden="true" />
      <p className="text-sm text-muted-foreground">
        {missing ? "Waiting for the analytics migration." : analyticsErrorMessage(error)}
      </p>
      {!missing && onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
