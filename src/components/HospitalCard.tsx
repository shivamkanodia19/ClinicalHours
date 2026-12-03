import { memo } from "react";
import { Link } from "react-router-dom";
import { Bookmark, BookmarkCheck, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Opportunity } from "@/types";
import {
  hoursChip,
  displayName,
  formatLocation,
  formatChecked,
  formatDistance,
  opportunityPath,
  typeLabel,
} from "@/components/opportunities/opportunityUtils";
import { statusChip } from "@/components/opportunities/listingStatus";
import { tagBase } from "@/components/dashboard/types";

interface HospitalCardProps {
  opportunity: Opportunity;
  /** 0-based position in the result list (sent with the view event). */
  position?: number;
  isSaved: boolean;
  isSavedLoading?: boolean;
  isSaving?: boolean;
  isActive?: boolean;
  onToggleSave: (id: string) => void;
  onHover?: (id: string | null) => void;
}

/**
 * One search result, rendered as a divided row (spec 6.2). Render it inside a `<ul>` RowList.
 * The name link is stretched over the row, so the whole row opens the detail page; the save
 * button sits above it and never triggers navigation.
 */
export const HospitalCard = memo(function HospitalCard({
  opportunity: opp,
  position,
  isSaved,
  isSavedLoading = false,
  isSaving = false,
  isActive = false,
  onToggleSave,
  onHover,
}: HospitalCardProps) {
  const hours = hoursChip(opp.hours_required);
  const distance = formatDistance(opp.distance);
  const checked = formatChecked(opp.last_verified_at);
  const rated = (opp.review_count ?? 0) > 0 && opp.avg_rating != null;
  const chip = statusChip(opp.app_status);
  const reqs = (opp.requirements ?? []).filter(Boolean).slice(0, 2);

  return (
    <li
      id={`opp-${opp.id}`}
      className={cn(
        "group relative flex items-start gap-3 px-4 py-3 transition-[background-color] duration-150",
        "[content-visibility:auto] [contain-intrinsic-size:auto_5.5rem]",
        isSaved
          ? "bg-primary-soft shadow-[inset_2px_0_0_hsl(var(--primary))]"
          : isActive
            ? "bg-accent"
            : "hover:bg-accent focus-within:bg-accent",
      )}
      onMouseEnter={onHover ? () => onHover(opp.id) : undefined}
      onMouseLeave={onHover ? () => onHover(null) : undefined}
    >
      <div className="min-w-0 flex-1">
        <h3 className="m-0 font-sans text-h4 font-semibold leading-snug text-foreground">
          <Link
            to={opportunityPath(opp)}
            state={{ from: "list", position }}
            className="decoration-1 underline-offset-[0.16em] after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
          >
            {displayName(opp.name)}
          </Link>
        </h3>

        <p className="mt-0.5 text-meta text-muted-foreground">
          <span className="text-indigo">{typeLabel(opp.type)}</span>
          {opp.location && <> · {formatLocation(opp.location, opp.state_code)}</>}
          {distance && <> · <span className="tabular-nums">{distance}</span></>}
        </p>

        {(chip || hours || reqs.length > 0 || rated || checked) && (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground">
            {chip && <span className={cn(tagBase, chip.cls)}>{chip.label}</span>}
            {hours && (
              <span className="tabular-nums">{hours}</span>
            )}
            {reqs.map((r) => (
              <span key={r} className="max-w-[14rem] truncate">
                {r}
              </span>
            ))}
            {rated && (
              <span className="tabular-nums">
                {Number(opp.avg_rating).toFixed(1)}
                <span className="sr-only"> out of 5</span> rating ({opp.review_count})
              </span>
            )}
            {checked && <span className="tabular-nums">{checked}</span>}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => onToggleSave(opp.id)}
        disabled={isSavedLoading || isSaving}
        aria-pressed={isSaved}
        aria-label={isSaved ? `Remove ${displayName(opp.name)} from saved` : `Save ${displayName(opp.name)}`}
        className={cn(
          "relative z-10 -mr-1 inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-meta font-medium transition-[background-color,color] duration-150",
          "disabled:opacity-60",
          isSaved ? "text-primary hover:bg-primary/10" : "text-muted-foreground hover:bg-surface hover:text-foreground",
        )}
      >
        {isSaving ? (
          <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.75} />
        ) : isSaved ? (
          <BookmarkCheck className="h-5 w-5" strokeWidth={1.75} />
        ) : (
          <Bookmark className="h-5 w-5" strokeWidth={1.75} />
        )}
        <span aria-hidden="true">{isSaving ? (isSaved ? "Saving" : "Removing") : isSaved ? "Saved" : "Save"}</span>
      </button>
    </li>
  );
});

/** Loading placeholder with the same geometry as a result row. Render inside a RowList. */
export function HospitalCardSkeleton() {
  return (
    <li className="flex items-start gap-3 px-4 py-3" aria-hidden="true">
      <div className="flex-1 space-y-2">
        <div className="skeleton-shimmer h-4 w-2/3 rounded-sm" />
        <div className="skeleton-shimmer h-3 w-1/3 rounded-sm" />
        <div className="skeleton-shimmer h-3 w-1/2 rounded-sm" />
      </div>
      <div className="skeleton-shimmer h-5 w-5 rounded-sm" />
    </li>
  );
}
