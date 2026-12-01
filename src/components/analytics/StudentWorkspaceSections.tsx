import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronDown, Minus, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { fmtDate, fmtInt, fmtRelative, humanize } from "@/lib/analytics/format";
import {
  groupFeatureActivity,
  profileCompleteness,
  truncate,
  unifyTracker,
  type StudentWorkspace,
  type WorkspaceJournalEntry,
  type WorkspaceProfile,
} from "@/lib/analytics/workspace";
import type { TimelineItem } from "@/lib/analytics/api";

/** Dense, collapsible section shell. */
export function CollapsibleCard({
  title,
  meta,
  defaultOpen = true,
  children,
}: {
  title: string;
  meta?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <section className="rounded-2xl border border-border bg-card shadow-elev-sm">
        <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="flex min-w-0 items-baseline gap-2">
            <h2 className="font-display text-base font-semibold tracking-tight">{title}</h2>
            {meta && <span className="truncate text-xs text-muted-foreground">{meta}</span>}
          </span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
        </CollapsibleTrigger>
        <CollapsibleContent className="border-t border-border px-4 pb-3 pt-2">{children}</CollapsibleContent>
      </section>
    </Collapsible>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p className="py-1 text-sm text-muted-foreground">{children}</p>;

// ---------------------------------------------------------------------------
// Journal
// ---------------------------------------------------------------------------

export function JournalList({ entries, preview = 160 }: { entries: WorkspaceJournalEntry[]; preview?: number }) {
  if (entries.length === 0) return <Note>No journal entries.</Note>;
  return (
    <ul className="divide-y divide-border">
      {entries.map((j) => (
        <li key={j.id} className="py-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <time className="tabular-nums">{fmtDate(j.entry_date)}</time>
            {(j.opportunity_name || j.experience_label) && (
              <span className="truncate text-foreground">{j.opportunity_name ?? j.experience_label}</span>
            )}
            {j.is_most_meaningful && (
              <Badge variant="warning" className="gap-1 px-1.5 py-0 text-[10px]">
                <Star className="h-3 w-3" aria-hidden="true" /> Most meaningful
              </Badge>
            )}
            {j.tags.map((t) => (
              <Badge key={t} variant="outline" className="px-1.5 py-0 text-[10px] font-normal">
                {t}
              </Badge>
            ))}
          </div>
          {j.title && <p className="mt-0.5 text-sm font-medium">{j.title}</p>}
          <p className="mt-0.5 text-sm text-muted-foreground">{truncate(j.body, preview)}</p>
        </li>
      ))}
    </ul>
  );
}

export function JournalSection({ ws }: { ws: StudentWorkspace }) {
  const e = ws.journal_entries;
  const meaningful = e.filter((x) => x.is_most_meaningful).length;
  return (
    <CollapsibleCard
      title="Journal"
      meta={e.length ? `${fmtInt(e.length)} entries · last ${fmtDate(e[0].entry_date)} · ${meaningful} most meaningful` : "no entries"}
      defaultOpen={e.length > 0}
    >
      <JournalList entries={e} />
    </CollapsibleCard>
  );
}

// ---------------------------------------------------------------------------
// Tracker
// ---------------------------------------------------------------------------

export function TrackerTable({ ws }: { ws: StudentWorkspace }) {
  const rows = unifyTracker(ws.saved, ws.tracker_items);
  if (rows.length === 0) return <Note>Nothing tracked yet.</Note>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            {["Site", "Role", "Status", "Applied", "Deadline", "Follow-up", "Contact"].map((h) => (
              <th key={h} scope="col" className="py-1.5 pr-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={`${r.kind}-${r.id}`}>
              <td className="max-w-[14rem] truncate py-1.5 pr-3 font-medium">
                {r.slug ? (
                  <Link to={`/opportunities/${r.slug}`} target="_blank" rel="noopener noreferrer" className="hover:text-brand-soft">
                    {r.name}
                  </Link>
                ) : (
                  r.name
                )}
                {r.kind === "own" && <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">own</span>}
              </td>
              <td className="max-w-[10rem] truncate py-1.5 pr-3 text-muted-foreground">{r.role ?? "-"}</td>
              <td className="py-1.5 pr-3">
                <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                  {humanize(r.status)}
                </Badge>
              </td>
              <td className="py-1.5 pr-3 tabular-nums text-muted-foreground">{r.appliedOn ? fmtDate(r.appliedOn) : "-"}</td>
              <td className="py-1.5 pr-3 tabular-nums text-muted-foreground">{r.deadline ? fmtDate(r.deadline) : "-"}</td>
              <td className="py-1.5 pr-3 tabular-nums text-muted-foreground">{r.followUp ? fmtDate(r.followUp) : "-"}</td>
              <td className="max-w-[14rem] truncate py-1.5 text-muted-foreground">{r.contact ?? "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TrackerSection({ ws }: { ws: StudentWorkspace }) {
  const total = ws.saved.length + ws.tracker_items.length;
  return (
    <CollapsibleCard
      title="Tracker"
      meta={total ? `${ws.saved.length} saved sites · ${ws.tracker_items.length} own rows` : "nothing tracked"}
      defaultOpen={total > 0}
    >
      <TrackerTable ws={ws} />
    </CollapsibleCard>
  );
}

// ---------------------------------------------------------------------------
// Profile completeness
// ---------------------------------------------------------------------------

export function ProfileFacts({ p }: { p: WorkspaceProfile | null }) {
  const facts: [string, ReactNode][] = [
    ["Application cycle", p?.application_cycle ?? "-"],
    ["Journey stage", p?.journey_stage ? humanize(p.journey_stage) : "-"],
    ["Resume", p?.resume_url ? "Yes" : "No"],
    ["Sign-in", p?.auth_provider ? humanize(p.auth_provider) : "-"],
    ["Email opt-in", p?.email_opt_in ? "Yes" : "No"],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-5">
      {facts.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="truncate text-sm">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CompletenessSection({ p }: { p: WorkspaceProfile | null }) {
  const c = profileCompleteness(p);
  return (
    <CollapsibleCard title="Profile completeness" meta={`${c.filled} of ${c.total} fields`}>
      <ProfileFacts p={p} />
      <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Profile fields">
        {c.items.map((i) => (
          <li
            key={i.key}
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs",
              i.filled ? "border-success/30 bg-success-soft text-success" : "border-border text-muted-foreground",
            )}
          >
            {i.filled ? <Check className="h-3 w-3" aria-label="filled" /> : <Minus className="h-3 w-3" aria-label="empty" />}
            {i.label}
          </li>
        ))}
      </ul>
    </CollapsibleCard>
  );
}

// ---------------------------------------------------------------------------
// Feature activity
// ---------------------------------------------------------------------------

export function FeatureActivitySection({ timeline }: { timeline: TimelineItem[] }) {
  const rows = groupFeatureActivity(timeline);
  return (
    <CollapsibleCard
      title="Feature activity"
      meta={rows.length ? `${rows.reduce((n, r) => n + r.count, 0)} tool events in the latest timeline` : "none recorded"}
      defaultOpen={rows.length > 0}
    >
      {rows.length === 0 ? (
        <Note>No tool_used events.</Note>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="py-1.5 pr-3 font-medium">Feature</th>
              <th scope="col" className="py-1.5 pr-3 font-medium">Action</th>
              <th scope="col" className="py-1.5 pr-3 text-right font-medium">Count</th>
              <th scope="col" className="py-1.5 text-right font-medium">Last</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={`${r.feature}-${r.action}`}>
                <td className="py-1.5 pr-3 font-medium">{humanize(r.feature)}</td>
                <td className="py-1.5 pr-3 font-mono text-xs text-muted-foreground">{r.action}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{fmtInt(r.count)}</td>
                <td className="py-1.5 text-right text-xs text-muted-foreground">{r.lastAt ? fmtRelative(r.lastAt) : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </CollapsibleCard>
  );
}
