import { trackFeature } from "@/lib/tracking";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Skeleton } from "@/components/ui/skeleton";
import { DirectoryStatusChip, DirectoryStatusProvider } from "@/components/tracker/DirectoryStatus";
import { useTrackerActions, useTrackerRows } from "@/components/tracker/useTrackerData";
import { SavedNextStep } from "@/components/stickiness/SavedNextStep";
import { BentoCard } from "./BentoCard";
import { formatHours } from "./goals";
import { pickSavedPlaces } from "./dashboardValue";

/** The student's saved places (max 3): whether each is taking volunteers, and a one-click way to log hours there. */
export function SavedPlacesCard({ className }: { className?: string }) {
  const { rows, signedIn, isLoading, isError, refetch } = useTrackerRows();
  const { updateCell } = useTrackerActions();
  const places = useMemo(() => pickSavedPlaces(rows, 3), [rows]);
  const slugs = useMemo(() => places.map((p) => p.slug), [places]);
  // Every live saved place (the card skips closed-out ones), so "Showing 3 of 4" agrees with the Tracker's own count.
  const total = useMemo(() => pickSavedPlaces(rows, Infinity).length, [rows]);
  const allSaved = useMemo(() => rows.filter((r) => r.kind === "clinicalhours").length, [rows]);

  if (!signedIn) return null;

  if (isLoading) {
    return (
      <BentoCard title="Your saved places" className={className}>
        <div className="divide-y divide-border rounded-md border border-border bg-surface" aria-busy="true" aria-label="Loading your saved places">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-1.5 px-3 py-2.5">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-1/4" />
            </div>
          ))}
        </div>
      </BentoCard>
    );
  }

  if (isError) {
    return (
      <BentoCard title="Your saved places" className={className}>
        <p className="text-ui text-muted-foreground">
          Couldn't load your saved places.{" "}
          <button type="button" className="link" onClick={() => void refetch()}>
            Try again
          </button>
        </p>
      </BentoCard>
    );
  }

  // Nothing saved yet: the next-step card and "Openings near you" already cover this.
  if (places.length === 0) return null;

  return (
    <BentoCard
      title="Your saved places"
      className={className}
      action={
        <Link to="/tracker" className="link text-meta">
          See all in Tracker{allSaved > places.length ? ` (${allSaved})` : ""}
        </Link>
      }
    >
      <DirectoryStatusProvider slugs={slugs}>
        {total > places.length && (
          <p className="mb-1.5 text-meta text-muted-foreground">
            Showing {places.length} of {total}, the ones you've been most active at.
          </p>
        )}
        <ul className="divide-y divide-border rounded-md border border-border bg-surface">
          {places.map((p) => (
            <li key={p.key} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5">
              <div className="min-w-0 flex-1 basis-40">
                {p.slug ? (
                  <Link to={`/opportunities/${p.slug}`} className="block truncate text-ui font-medium text-foreground hover:underline">
                    {p.name}
                  </Link>
                ) : (
                  <span className="block truncate text-ui font-medium text-foreground">{p.name}</span>
                )}
                <p className="text-meta text-muted-foreground">
                  {p.status}
                  {p.hours ? ` · ${formatHours(p.hours)} hrs logged` : " · No hours logged yet"}
                </p>
                <SavedNextStep row={p} updateCell={updateCell} />
              </div>
              <DirectoryStatusChip slug={p.slug} />
              <Link
                to={`/hours?log=1&opp=${encodeURIComponent(p.opportunityId ?? "")}`}
                className="link shrink-0 text-ui font-medium"
                onClick={() => trackFeature("dashboard", "log_hours_here")}
              >
                Log hours here<span className="sr-only"> at {p.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </DirectoryStatusProvider>
    </BentoCard>
  );
}

export default SavedPlacesCard;
