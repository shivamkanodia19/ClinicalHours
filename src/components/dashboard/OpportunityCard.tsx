import { Clock, ExternalLink, MoreHorizontal, NotebookPen, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import HospitalLogo from "@/components/HospitalLogo";
import { cn } from "@/lib/utils";
import { ALL_STATUSES, type Opportunity, type OpportunityStatus, deadlineLabel, daysUntil, statusColors, typeLabel } from "./types";

interface OpportunityCardProps {
  opp: Opportunity;
  onOpen: (opp: Opportunity) => void;
  onStatusChange: (id: string, status: OpportunityStatus) => void;
  onRemove: (id: string) => void;
}

/** Compact saved-opportunity card used in the dashboard mini-kanban. */
export function OpportunityCard({ opp, onOpen, onStatusChange, onRemove }: OpportunityCardProps) {
  const dl = deadlineLabel(opp.deadline);
  const urgent = opp.deadline ? daysUntil(opp.deadline) <= 3 : false;

  return (
    <article
      className={cn(
        "group relative rounded-xl border border-border bg-surface-raised/60 p-3 transition-colors hover:border-border-strong hover:bg-surface-raised",
        opp.status === "Archived" && "opacity-70",
      )}
    >
      <div className="flex items-start gap-2.5">
        <HospitalLogo logoUrl={opp.logo_url} hospitalName={opp.name} size="sm" className="shrink-0" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium leading-snug text-foreground">
            <button
              type="button"
              onClick={() => onOpen(opp)}
              className="line-clamp-2 text-left after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
            >
              {opp.name}
            </button>
          </h3>
          {opp.location && <p className="mt-0.5 truncate text-xs text-muted-foreground">{opp.location}</p>}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="relative z-10 -mr-1 -mt-1 h-7 w-7 shrink-0 text-muted-foreground"
              aria-label={`Actions for ${opp.name}`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onSelect={() => onOpen(opp)}>
              <NotebookPen className="mr-2 h-4 w-4" /> Details, hours and notes
            </DropdownMenuItem>
            {opp.website && (
              <DropdownMenuItem asChild>
                <a href={opp.website} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="mr-2 h-4 w-4" /> Visit website
                </a>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Status</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={opp.status} onValueChange={(v) => onStatusChange(opp.id, v as OpportunityStatus)}>
              {ALL_STATUSES.map((s) => (
                <DropdownMenuRadioItem key={s} value={s}>
                  {s}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onRemove(opp.id)} className="text-destructive focus:text-destructive">
              <Trash2 className="mr-2 h-4 w-4" /> Remove from tracker
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 font-medium", statusColors[opp.status])}>
          {opp.status}
        </span>
        <span className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-muted-foreground">
          {typeLabel(opp.type)}
        </span>
        {dl && (
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5",
              urgent ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-border text-muted-foreground",
            )}
          >
            {dl}
          </span>
        )}
        {opp.hoursLogged > 0 && (
          <span className="ml-auto inline-flex items-center gap-1 tabular-nums text-muted-foreground">
            <Clock className="h-3 w-3" aria-hidden /> {opp.hoursLogged}h
          </span>
        )}
      </div>
    </article>
  );
}
