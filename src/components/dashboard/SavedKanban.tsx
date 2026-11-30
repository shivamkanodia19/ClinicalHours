import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/layout/EmptyState";
import { BentoCard } from "./BentoCard";
import { OpportunityCard } from "./OpportunityCard";
import { KANBAN_LANES, type Opportunity, type OpportunityStatus } from "./types";

interface SavedKanbanProps {
  opportunities: Opportunity[];
  onOpen: (opp: Opportunity) => void;
  onStatusChange: (id: string, status: OpportunityStatus) => void;
  onRemove: (id: string) => void;
  className?: string;
}

const LANE_LIMIT = 4;

export function SavedKanban({ opportunities, onOpen, onStatusChange, onRemove, className }: SavedKanbanProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const lanes = useMemo(
    () => KANBAN_LANES.map((lane) => ({ ...lane, items: opportunities.filter((o) => lane.statuses.includes(o.status)) })),
    [opportunities],
  );

  return (
    <BentoCard
      id="tracker"
      title="Saved opportunities"
      icon={Bookmark}
      className={className}
      action={
        opportunities.length > 0 ? (
          <Button asChild variant="ghost" size="sm" className="h-8 text-muted-foreground">
            <Link to="/opportunities">Find more</Link>
          </Button>
        ) : undefined
      }
    >
      {opportunities.length === 0 ? (
        <EmptyState
          size="sm"
          icon={Compass}
          title="Nothing saved yet"
          description="Save hospitals, clinics and hospices you're interested in, then move them from Interested to Applied to Active."
          action={
            <Button asChild size="sm">
              <Link to="/opportunities">Explore opportunities</Link>
            </Button>
          }
        />
      ) : (
        <div className="-mx-5 overflow-x-auto px-5 pb-1 scrollbar-none sm:-mx-6 sm:px-6">
          <div className="grid min-w-[720px] grid-cols-4 gap-3 lg:min-w-0">
            {lanes.map((lane) => (
              <div key={lane.key} className="flex min-w-0 flex-col rounded-xl bg-background/40 p-2" aria-label={`${lane.label} lane`}>
                <div className="mb-2 flex items-center justify-between px-1">
                  <h3 className="text-xs font-medium text-muted-foreground">{lane.label}</h3>
                  <span className="rounded-full bg-surface-raised px-1.5 text-[11px] tabular-nums text-muted-foreground">
                    {lane.items.length}
                  </span>
                </div>
                {lane.items.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border px-2 py-4 text-center text-[11px] text-muted-foreground">
                    Empty
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {(expanded.has(lane.key) ? lane.items : lane.items.slice(0, LANE_LIMIT)).map((opp) => (
                      <li key={opp.id}>
                        <OpportunityCard opp={opp} onOpen={onOpen} onStatusChange={onStatusChange} onRemove={onRemove} />
                      </li>
                    ))}
                  </ul>
                )}
                {lane.items.length > LANE_LIMIT && (
                  <button
                    type="button"
                    onClick={() =>
                      setExpanded((prev) => {
                        const next = new Set(prev);
                        if (next.has(lane.key)) next.delete(lane.key);
                        else next.add(lane.key);
                        return next;
                      })
                    }
                    className="mt-2 rounded-md px-1 py-1 text-left text-[11px] font-medium text-brand-soft hover:underline"
                  >
                    {expanded.has(lane.key) ? "Show less" : `Show ${lane.items.length - LANE_LIMIT} more`}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </BentoCard>
  );
}
