import { Link } from "react-router-dom";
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
      className={className}
      action={
        <Link to="/hours" className="link">
          {reflections.length > 0 ? "See all" : "Go to your log"}
        </Link>
      }
    >
      {reflections.length === 0 ? (
        <p className="text-ui text-muted-foreground">
          None yet. After a shift, write two or three sentences about one patient or moment. You'll use them for
          your Most Meaningful essays.{" "}
          <Link to="/hours?log=1" className="link">
            Log a shift with a note
          </Link>
        </p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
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
