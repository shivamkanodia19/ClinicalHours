import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Plus, Sparkles, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import HospitalLogo from "@/components/HospitalLogo";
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
      title="Recommended"
      icon={Sparkles}
      className={className}
      action={
        <Button asChild variant="ghost" size="sm" className="h-8 gap-1 text-muted-foreground">
          <Link to="/opportunities">
            Explore <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </Button>
      }
    >
      <Link
        to={`/opportunities/${FEATURED_SLUG}`}
        className="mb-3 flex items-center gap-3 rounded-xl border border-primary/25 bg-primary/[0.07] p-3 transition-colors hover:bg-primary/[0.12]"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">BCS Free Health Clinic</p>
          <p className="truncate text-xs text-muted-foreground">College Station, TX · Apply directly on ClinicalHours</p>
        </div>
        <ArrowRight className="h-4 w-4 shrink-0 text-brand-soft" aria-hidden />
      </Link>

      {loading ? (
        <ul className="space-y-2.5" aria-busy="true">
          {Array.from({ length: 3 }).map((_, i) => (
            <li key={i} className="flex items-center gap-3">
              <Skeleton className="h-8 w-8 rounded-lg" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </li>
          ))}
        </ul>
      ) : display.length === 0 ? (
        <p className="text-sm text-muted-foreground">You've saved every suggestion. Explore the map for more.</p>
      ) : (
        <ul className="divide-y divide-border">
          {display.map((opp) => {
            const saved = savedOpportunityIds.has(opp.id) || justSaved.has(opp.id);
            return (
              <li key={opp.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <HospitalLogo logoUrl={opp.logo_url ?? null} hospitalName={opp.name} size="sm" className="shrink-0" />
                <div className="min-w-0 flex-1">
                  <Link
                    to={opp.slug ? `/opportunities/${opp.slug}` : `/opportunities?q=${encodeURIComponent(opp.name)}`}
                    className="line-clamp-1 text-sm font-medium text-foreground hover:text-brand-soft"
                  >
                    {opp.name}
                  </Link>
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="truncate">{opp.location}</span>
                    {opp.avg_rating != null && opp.avg_rating > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-0.5">
                        <Star className="h-3 w-3 fill-warning text-warning" aria-hidden />
                        {opp.avg_rating.toFixed(1)}
                      </span>
                    )}
                  </p>
                </div>
                {onSave && (
                  <Button
                    size="sm"
                    variant={saved ? "secondary" : "outline"}
                    className="h-8 shrink-0 gap-1 px-2.5 text-xs"
                    disabled={saved}
                    onClick={() => void handleSave(opp.id)}
                    aria-label={saved ? `${opp.name} saved` : `Save ${opp.name}`}
                  >
                    {saved ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Plus className="h-3.5 w-3.5" aria-hidden />}
                    {saved ? "Saved" : "Save"}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </BentoCard>
  );
}
