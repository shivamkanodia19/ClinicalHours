import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type Reflection, parseDay } from "./types";

interface ReflectionBlockProps {
  reflection: Reflection;
  onDelete?: (id: string) => void;
}

export function ReflectionBlock({ reflection, onDelete }: ReflectionBlockProps) {
  const [confirming, setConfirming] = useState(false);
  const date = parseDay(reflection.date).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  return (
    <article className="group rounded-xl border border-border bg-surface-raised/50 p-4">
      <header className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 truncate font-medium text-foreground/90">{reflection.orgName}</span>
        <span aria-hidden>·</span>
        <time dateTime={reflection.date} className="shrink-0">
          {date}
        </time>
        {onDelete && !reflection.local && (
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {confirming ? (
              <>
                <Button variant="destructive" size="sm" className="h-6 px-2 text-xs" onClick={() => onDelete(reflection.id)}>
                  Delete
                </Button>
                <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-muted-foreground opacity-100 transition-opacity hover:text-destructive [@media(hover:hover)]:opacity-60 [@media(hover:hover)]:group-hover:opacity-100"
                onClick={() => setConfirming(true)}
                aria-label="Delete reflection"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        )}
      </header>
      <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{reflection.text}</p>
    </article>
  );
}
