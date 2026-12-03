import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatShortDate, isOverdue, statusBreakdown, toISODate, upcomingDates } from "@/lib/tracker/rows";
import { cn } from "@/lib/utils";
import { loggedPlacesLine, untrackedHoursPlaces } from "@/lib/tracker/untracked";
import { useTrackerActions, useTrackerRows } from "./useTrackerData";

/** Compact dashboard widget: counts per lane, next 3 dates, link to /tracker. */
export default function TrackerSummaryCard({ className }: { className?: string }) {
  const { rows, hourLogs, signedIn, isLoading, isError, refetch } = useTrackerRows();
  const actions = useTrackerActions();
  const [adding, setAdding] = useState(false);
  // Places with hours that are not in the tracker (imported or typed): never say "Nothing tracked yet" next to a hours total.
  const untracked = untrackedHoursPlaces(hourLogs, rows);
  const addAll = async () => {
    setAdding(true);
    for (const p of untracked) await actions.addCustom(p.name);
    setAdding(false);
  };
  const addAllPrompt = untracked.length > 0 && (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <p className="text-ui text-muted-foreground">
        {loggedPlacesLine(untracked.length)} Add {untracked.length === 1 ? "it" : "them"} to your tracker to track applications.
      </p>
      <Button size="sm" variant="secondary" onClick={() => void addAll()} disabled={adding}>
        {adding ? "Adding…" : "Add all"}
      </Button>
    </div>
  );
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
  if (isError) {
    return (
      <div className={box}>
        <p className="text-ui text-muted-foreground">
          Couldn't load your saved places.{" "}
          <button type="button" className="link" onClick={() => void refetch()}>
            Try again
          </button>
        </p>
      </div>
    );
  }
  if (rows.length === 0 && untracked.length > 0) return <div className={box}>{addAllPrompt}</div>;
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

  const breakdown = statusBreakdown(rows);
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
      <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-2" aria-label="Places by status">
        {breakdown.map(({ status, count }) => (
          <div key={status}>
            <dt className="text-meta text-muted-foreground">{status}</dt>
            <dd className="font-sans text-h4 font-semibold tabular-nums text-foreground">{count}</dd>
          </div>
        ))}
      </dl>
      {untracked.length > 0 && <div className="mt-2 border-t border-border pt-2">{addAllPrompt}</div>}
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
