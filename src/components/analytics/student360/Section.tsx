import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

/** Collapsible section with a count in the header. Everything inside is plain text. */
export function Section({
  title,
  count,
  hint,
  defaultOpen = true,
  children,
  id,
}: {
  title: string;
  count?: number | string | null;
  hint?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
  id?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <section id={id} className="scroll-mt-20 rounded-2xl border border-border bg-card shadow-elev-sm">
        <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <h2 className="font-display text-base font-semibold tracking-tight">{title}</h2>
            {count !== undefined && count !== null && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">{count}</span>
            )}
            {hint && <span className="truncate text-xs text-muted-foreground">{hint}</span>}
          </span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-3 border-t border-border px-4 pb-4 pt-3">{children}</CollapsibleContent>
      </section>
    </Collapsible>
  );
}

export function Nothing({ children = "Nothing yet." }: { children?: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

export function SubHead({ children, count }: { children: ReactNode; count?: number }) {
  return (
    <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
      {children}
      {count !== undefined && <span className="ml-1.5 normal-case tabular-nums">({count})</span>}
    </h3>
  );
}

/** Label / value grid. Values are rendered as text. */
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3 lg:grid-cols-4">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="break-words text-sm">{v === null || v === undefined || v === "" ? <span className="text-muted-foreground">not set</span> : v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface px-3 py-2.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-display text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}
