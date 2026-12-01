import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { STATUS_LANES, countByStatus, formatShortDate, isOverdue, toISODate, upcomingDates } from "@/lib/tracker/rows";
import { cn } from "@/lib/utils";
import { useTrackerRows } from "./useTrackerData";

/** Compact dashboard widget: counts per lane, next 3 dates, link to /tracker. */
export default function TrackerSummaryCard({ className }: { className?: string }) {
  const { rows, signedIn, isLoading } = useTrackerRows();
  const box = cn("rounded-lg border border-border bg-surface px-4 py-3", className);

  if (!signedIn) {
    return (
      <div className={box}>
        <p className="text-ui text-muted-foreground">
          <Link to="/auth?redirect=/tracker" className="link font-medium">Sign in</Link> to track where you've applied.
        </p>
      </div>
    );
  }
  if (isLoading) {
    return (
      <div className={box}>
        <Skeleton className="h-5 w-2/3" />
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <div className={cn(box, "flex items-center justify-between gap-3")}>
        <p className="text-ui text-muted-foreground">Nothing tracked yet.</p>
        <Link to="/tracker" className="link inline-flex items-center gap-1 text-ui font-medium">
          Start your tracker <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    );
  }

  const counts = countByStatus(rows);
  const today = toISODate(new Date());
  const upcoming = upcomingDates(rows, 3);
  return (
    <section className={box} aria-label="Application tracker summary">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-sans text-h4 font-semibold text-foreground">Tracker</h2>
        <Link to="/tracker" className="link inline-flex items-center gap-1 text-ui font-medium">
          Open <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
      <dl className="mt-2 grid grid-cols-4 gap-2">
        {STATUS_LANES.map((lane) => (
          <div key={lane.key}>
            <dt className="text-meta text-muted-foreground">{lane.label}</dt>
            <dd className="font-sans text-h4 font-semibold tabular-nums text-foreground">
              {lane.statuses.reduce((n, s) => n + counts[s], 0)}
            </dd>
          </div>
        ))}
      </dl>
      {upcoming.length > 0 && (
        <ul className="mt-2 space-y-0.5 border-t border-border pt-2">
          {upcoming.map((u) => {
            const late = u.date < today && (u.kind === "deadline" || isOverdue(u.row, today));
            return (
              <li key={`${u.row.key}-${u.kind}`} className="flex items-baseline justify-between gap-2 text-ui">
                <span className="truncate">
                  {u.row.name} <span className="text-muted-foreground">{u.kind}</span>
                </span>
                <span className={cn("shrink-0 tabular-nums", late ? "font-medium text-destructive" : "text-muted-foreground")}>
                  {formatShortDate(u.date)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export { TrackerSummaryCard };
