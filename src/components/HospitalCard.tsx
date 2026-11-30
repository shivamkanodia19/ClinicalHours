import { memo } from "react";
import { Link } from "react-router-dom";
import { Bookmark, BookmarkCheck, Clock, MapPin, Navigation2, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Opportunity } from "@/types";
import HospitalLogo from "@/components/HospitalLogo";
import {
  cleanHours,
  formatDistance,
  opportunityPath,
  typeBadgeClass,
  typeLabel,
} from "@/components/opportunities/opportunityUtils";

interface HospitalCardProps {
  opportunity: Opportunity;
  /** 0-based position in the result list (sent with the view event). */
  position?: number;
  isSaved: boolean;
  isSavedLoading?: boolean;
  isSaving?: boolean;
  isActive?: boolean;
  hasDirectApply?: boolean;
  onToggleSave: (id: string) => void;
  onHover?: (id: string | null) => void;
}

/**
 * Search result card. The whole card links to the detail page; the save button is a
 * separate control so it never triggers navigation.
 */
export const HospitalCard = memo(function HospitalCard({
  opportunity: opp,
  position,
  isSaved,
  isSavedLoading = false,
  isSaving = false,
  isActive = false,
  hasDirectApply = false,
  onToggleSave,
  onHover,
}: HospitalCardProps) {
  const hours = cleanHours(opp.hours_required);
  const distance = formatDistance(opp.distance);
  const rated = (opp.review_count ?? 0) > 0 && opp.avg_rating != null;
  const reqs = (opp.requirements ?? []).filter(Boolean).slice(0, 2);

  return (
    <article
      id={`opp-${opp.id}`}
      className={cn(
        "group relative rounded-2xl border bg-card p-4 shadow-elev-sm transition-colors duration-200 sm:p-5",
        "[content-visibility:auto] [contain-intrinsic-size:auto_9rem]",
        isActive ? "border-primary/50 bg-surface-raised" : "border-border hover:border-border-strong hover:bg-surface-raised",
      )}
      onMouseEnter={onHover ? () => onHover(opp.id) : undefined}
      onMouseLeave={onHover ? () => onHover(null) : undefined}
    >
      <div className="flex gap-3.5">
        <HospitalLogo logoUrl={opp.logo_url ?? null} hospitalName={opp.name} size="md" className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-3 pr-10">
            <h3 className="min-w-0 font-display text-base font-semibold leading-snug text-foreground sm:text-lg">
              <Link
                to={opportunityPath(opp)}
                state={{ from: "list", position }}
                className="rounded-sm after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
              >
                {opp.name}
              </Link>
            </h3>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{opp.location}</span>
            </span>
            {distance && (
              <span className="inline-flex items-center gap-1 text-brand-soft tabular-nums">
                <Navigation2 className="h-3 w-3" aria-hidden="true" />
                {distance}
              </span>
            )}
            {rated && (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Star className="h-3.5 w-3.5 fill-warning text-warning" aria-hidden="true" />
                <span className="text-foreground">{Number(opp.avg_rating).toFixed(1)}</span>
                <span className="sr-only">out of 5,</span>
                <span>({opp.review_count})</span>
              </span>
            )}
          </div>

          {opp.description && (
            <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{opp.description}</p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium", typeBadgeClass(opp.type))}>
              {typeLabel(opp.type)}
            </span>
            {hours && (
              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-raised px-2.5 py-0.5 text-xs text-muted-foreground">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {hours}
              </span>
            )}
            {reqs.map((r) => (
              <span key={r} className="inline-flex max-w-[12rem] items-center truncate rounded-full border border-border bg-surface-raised px-2.5 py-0.5 text-xs text-muted-foreground">
                {r}
              </span>
            ))}
            {hasDirectApply && (
              <span className="inline-flex items-center rounded-full border border-success/25 bg-success/10 px-2.5 py-0.5 text-xs font-medium text-success">
                Apply on ClinicalHours
              </span>
            )}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onToggleSave(opp.id)}
        disabled={isSavedLoading || isSaving}
        aria-pressed={isSaved}
        aria-label={isSaved ? `Remove ${opp.name} from saved` : `Save ${opp.name}`}
        title={isSaved ? "Saved" : "Save"}
        className={cn(
          "absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-[0.625rem] border transition-colors sm:right-4 sm:top-4",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
          isSaved
            ? "border-primary/30 bg-primary/15 text-brand-soft hover:bg-primary/20"
            : "border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground",
        )}
      >
        {isSaved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
      </button>
    </article>
  );
});

export function HospitalCardSkeleton() {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-elev-sm sm:p-5" aria-hidden="true">
      <div className="flex gap-3.5">
        <div className="skeleton-shimmer h-12 w-12 shrink-0 rounded-lg" />
        <div className="flex-1 space-y-2.5">
          <div className="skeleton-shimmer h-4 w-2/3 rounded" />
          <div className="skeleton-shimmer h-3 w-1/3 rounded" />
          <div className="skeleton-shimmer h-3 w-full rounded" />
          <div className="flex gap-1.5 pt-1">
            <div className="skeleton-shimmer h-5 w-16 rounded-full" />
            <div className="skeleton-shimmer h-5 w-24 rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
