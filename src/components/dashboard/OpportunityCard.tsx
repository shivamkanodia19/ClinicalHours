import { ExternalLink, MoreHorizontal, NotebookPen, Trash2 } from "lucide-react";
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
import { Row } from "@/components/layout/RowList";
import { cn } from "@/lib/utils";
import { ALL_STATUSES, type Opportunity, type OpportunityStatus, deadlineLabel, daysUntil, statusColors, tagBase, typeLabel } from "./types";

interface OpportunityCardProps {
  opp: Opportunity;
  onOpen: (opp: Opportunity) => void;
  onStatusChange: (id: string, status: OpportunityStatus) => void;
  onRemove: (id: string) => void;
}

/** One saved place as a row: name, type and city, deadline and hours, status tag, actions menu. */
export function OpportunityCard({ opp, onOpen, onStatusChange, onRemove }: OpportunityCardProps) {
  const dl = deadlineLabel(opp.deadline);
  const urgent = opp.deadline ? daysUntil(opp.deadline) <= 3 : false;
  const hasMeta = Boolean(dl) || opp.hoursLogged > 0;

  return (
    <Row
      title={opp.name}
      onClick={() => onOpen(opp)}
      description={
        <>
          <span className="text-indigo">{typeLabel(opp.type)}</span>
          {opp.location && <> · {opp.location}</>}
        </>
      }
      meta={
        hasMeta ? (
          <>
            {dl && <span className={cn(urgent && "font-medium text-warning")}>{dl}</span>}
            {opp.hoursLogged > 0 && <span className="tabular-nums">{opp.hoursLogged} hrs logged</span>}
          </>
        ) : undefined
      }
      className={cn(opp.status === "Archived" && "[&_p]:text-muted-foreground")}
      trailing={
        <>
          <span className={cn(tagBase, statusColors[opp.status])}>{opp.status}</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label={`Actions for ${opp.name}`}>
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
              <DropdownMenuLabel className="text-meta font-medium text-muted-foreground">Status</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={opp.status} onValueChange={(v) => onStatusChange(opp.id, v as OpportunityStatus)}>
                {ALL_STATUSES.map((s) => (
                  <DropdownMenuRadioItem key={s} value={s}>
                    {s}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onRemove(opp.id)} className="text-destructive focus:text-destructive">
                <Trash2 className="mr-2 h-4 w-4" /> Remove from saved
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    />
  );
}
