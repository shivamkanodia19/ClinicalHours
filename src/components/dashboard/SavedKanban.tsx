import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/layout/EmptyState";
import { RowList } from "@/components/layout/RowList";
import { BentoCard } from "./BentoCard";
import { OpportunityCard } from "./OpportunityCard";
import { KANBAN_LANES, type Opportunity, type OpportunityStatus } from "./types";
import { cn } from "@/lib/utils";

interface SavedKanbanProps {
  opportunities: Opportunity[];
  onOpen: (opp: Opportunity) => void;
  onStatusChange: (id: string, status: OpportunityStatus) => void;
  onRemove: (id: string) => void;
  className?: string;
}

const LIMIT = 5;

/**
 * Saved places as a status list (was a mini kanban). A filter row with counts per stage,
 * then one row per place with its status tag and an actions menu.
 */
export function SavedKanban({ opportunities, onOpen, onStatusChange, onRemove, className }: SavedKanbanProps) {
  const [lane, setLane] = useState<string>("all");
  const [expanded, setExpanded] = useState(false);

  const lanes = useMemo(
    () => KANBAN_LANES.map((l) => ({ ...l, items: opportunities.filter((o) => l.statuses.includes(o.status)) })),
    [opportunities],
  );

  const rows = useMemo(() => {
    if (lane !== "all") return lanes.find((l) => l.key === lane)?.items ?? [];
    // Keep lane order: interested, applied, active, closed.
    return lanes.flatMap((l) => l.items);
  }, [lane, lanes]);

  const visible = expanded ? rows : rows.slice(0, LIMIT);

  return (
    <BentoCard
      id="tracker"
      title="Saved places"
      description={opportunities.length > 0 ? `${opportunities.length} saved. Change a status from the menu on each row.` : undefined}
      className={className}
      action={
        opportunities.length > 0 ? (
          <Link to="/opportunities" className="link">
            Find more places
          </Link>
        ) : undefined
      }
    >
      {opportunities.length === 0 ? (
        <EmptyState
          title="Nothing saved yet"
          description="Save a few hospitals, clinics or hospices you'd like to call. You can track each one from interested to applied to active here."
          action={
            <Button asChild variant="outline">
              <Link to="/opportunities">Browse places near you</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div role="group" aria-label="Filter saved places by stage" className="mb-3 flex flex-wrap gap-x-4 gap-y-1 border-b border-border text-ui">
            {[{ key: "all", label: "All", count: opportunities.length }, ...lanes.map((l) => ({ key: l.key, label: l.label, count: l.items.length }))].map(
              (t) => (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={lane === t.key}
                  onClick={() => {
                    setLane(t.key);
                    setExpanded(false);
                  }}
                  className={cn(
                    "-mb-px border-b-2 py-2 font-medium transition-[color,border-color] duration-150",
                    lane === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t.label} <span className="tabular-nums text-muted-foreground">{t.count}</span>
                </button>
              ),
            )}
          </div>

          {rows.length === 0 ? (
            <p className="py-4 text-ui text-muted-foreground">Nothing at this stage right now.</p>
          ) : (
            <RowList aria-label="Saved places">
              {visible.map((opp) => (
                <OpportunityCard key={opp.id} opp={opp} onOpen={onOpen} onStatusChange={onStatusChange} onRemove={onRemove} />
              ))}
            </RowList>
          )}

          {rows.length > LIMIT && (
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => setExpanded((v) => !v)}>
              {expanded ? "Show fewer" : `Show all ${rows.length}`}
            </Button>
          )}
        </>
      )}
    </BentoCard>
  );
}
