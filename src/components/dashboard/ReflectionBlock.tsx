import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type Reflection, parseDay } from "./types";

interface ReflectionBlockProps {
  reflection: Reflection;
  onDelete?: (id: string) => void;
}

/** One reflection as a dated entry: place and date, then the first few lines. */
export function ReflectionBlock({ reflection, onDelete }: ReflectionBlockProps) {
  const [confirming, setConfirming] = useState(false);
  const date = parseDay(reflection.date).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  return (
    <article className="py-3">
      <header className="mb-1 flex items-center gap-2 text-meta text-muted-foreground">
        <span className="min-w-0 truncate font-medium text-foreground">{reflection.orgName}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={reflection.date} className="shrink-0 tabular-nums">
          {date}
        </time>
        {onDelete && !reflection.local && (
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {confirming ? (
              <>
                <Button variant="destructive" size="sm" className="h-7 px-2" onClick={() => onDelete(reflection.id)}>
                  Delete
                </Button>
                <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                onClick={() => setConfirming(true)}
                aria-label="Delete reflection"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        )}
      </header>
      <p className="line-clamp-3 text-ui text-foreground">{reflection.text}</p>
    </article>
  );
}
