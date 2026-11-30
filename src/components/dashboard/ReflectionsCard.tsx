import { Link } from "react-router-dom";
import { ArrowRight, NotebookPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/layout/EmptyState";
import { BentoCard } from "./BentoCard";
import { ReflectionBlock } from "./ReflectionBlock";
import type { Reflection } from "./types";

interface ReflectionsCardProps {
  reflections: Reflection[];
  onDelete?: (id: string) => void;
  className?: string;
}

export function ReflectionsCard({ reflections, onDelete, className }: ReflectionsCardProps) {
  return (
    <BentoCard
      title="Recent reflections"
      icon={NotebookPen}
      className={className}
      action={
        <Button asChild variant="ghost" size="sm" className="h-8 gap-1 text-muted-foreground">
          <Link to="/hours">
            Journal <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </Button>
      }
    >
      {reflections.length === 0 ? (
        <EmptyState
          size="sm"
          variant="plain"
          icon={NotebookPen}
          title="No reflections yet"
          description="A few sentences after each shift becomes your AMCAS Most Meaningful material later."
          action={
            <Button asChild size="sm" variant="outline">
              <Link to="/hours?log=1">Log a session</Link>
            </Button>
          }
        />
      ) : (
        <ul className="space-y-2.5">
          {reflections.slice(0, 3).map((r) => (
            <li key={r.id}>
              <ReflectionBlock reflection={r} onDelete={onDelete} />
            </li>
          ))}
        </ul>
      )}
    </BentoCard>
  );
}
