import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useOpportunities } from "@/hooks/useOpportunities";
import { BentoCard } from "./BentoCard";

interface RecommendedStripProps {
  savedOpportunityIds: Set<string>;
  /** Returns true when saved. Undefined = saving not available (guest). */
  onSave?: (id: string) => Promise<boolean> | void;
  className?: string;
}

/** Matches `opportunities.slug`: partner clinic that accepts applications on ClinicalHours. */
const FEATURED_SLUG = "bcs-free-health-clinic";

export function RecommendedStrip({ savedOpportunityIds, onSave, className }: RecommendedStripProps) {
  const { opportunities, loading } = useOpportunities({
    userLocation: null,
    filterType: "all",
    searchTerm: "",
    pageSize: 20,
  });
  const [justSaved, setJustSaved] = useState<Set<string>>(() => new Set());

  const display = useMemo(() => {
    const unsaved = opportunities.filter((o) => !savedOpportunityIds.has(o.id));
    const rated = unsaved
      .filter((o) => (o.avg_rating ?? 0) > 0)
      .sort((a, b) => (b.avg_rating ?? 0) - (a.avg_rating ?? 0))
      .slice(0, 3);
    return rated.length >= 2 ? rated : unsaved.slice(0, 3);
  }, [opportunities, savedOpportunityIds]);

  const handleSave = async (id: string) => {
    if (!onSave) return;
    const ok = await onSave(id);
    if (ok !== false) setJustSaved((prev) => new Set(prev).add(id));
  };

  return (
    <BentoCard
      title="A few places to start with"
      className={className}
      action={
        <Link to="/opportunities" className="link">
          Browse all
        </Link>
      }
    >
      <ul className="divide-y divide-border border-y border-border">
        <li className="py-2.5">
          <Link to={`/opportunities/${FEATURED_SLUG}`} className="text-ui font-semibold text-foreground hover:underline">
            BCS Free Health Clinic
          </Link>
          <p className="text-meta text-muted-foreground">
            <span className="text-indigo">Free clinic</span> · College Station, TX · You can apply on ClinicalHours
          </p>
        </li>

        {loading
          ? Array.from({ length: 3 }).map((_, i) => (
              <li key={i} className="space-y-1.5 py-2.5" aria-hidden="true">
                <Skeleton className="h-3.5 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </li>
            ))
          : display.map((opp) => {
              const saved = savedOpportunityIds.has(opp.id) || justSaved.has(opp.id);
              return (
                <li key={opp.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link
                      to={opp.slug ? `/opportunities/${opp.slug}` : `/opportunities?q=${encodeURIComponent(opp.name)}`}
                      className="line-clamp-1 text-ui font-semibold text-foreground hover:underline"
                    >
                      {opp.name}
                    </Link>
                    <p className="truncate text-meta text-muted-foreground">
                      {opp.location}
                      {opp.avg_rating != null && opp.avg_rating > 0 && (
                        <>
                          {" "}
                          · <span className="tabular-nums">{opp.avg_rating.toFixed(1)} of 5</span>
                        </>
                      )}
                    </p>
                  </div>
                  {onSave && (
                    <Button
                      size="sm"
                      variant={saved ? "ghost" : "outline"}
                      className="shrink-0"
                      disabled={saved}
                      onClick={() => void handleSave(opp.id)}
                      aria-label={saved ? `${opp.name} saved` : `Save ${opp.name}`}
                    >
                      {saved && <Check className="mr-1 h-3.5 w-3.5" aria-hidden="true" />}
                      {saved ? "Saved" : "Save"}
                    </Button>
                  )}
                </li>
              );
            })}
      </ul>
      {!loading && display.length === 0 && (
        <p className="mt-2 text-ui text-muted-foreground">You've saved all of these. The map has plenty more.</p>
      )}
    </BentoCard>
  );
}
