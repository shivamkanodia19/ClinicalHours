import { useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  Bookmark, ChevronRight, Clock, Crown, FileText, Footprints, Mail, MessageSquare, MousePointerClick, NotebookPen, Search, ShieldCheck,
  UserRound, Wrench, Eye, type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { fetchTimelinePage } from "@/lib/analytics/student360";
import {
  TIMELINE_FILTERS, describeItem, groupTimeline, mergeTimeline, sessionDurationLabel, type LineIcon, type SessionInfo, type TimelineItem360,
} from "@/lib/analytics/student360Logic";
import { fmtCalendarDay, DATE_OPTS } from "@/lib/analytics/centralTime";
import { fmtTime, humanize } from "@/lib/analytics/format";
import { ReportError } from "@/components/analytics/ReportCard";
import { Nothing, Section } from "./Section";

const ICONS: Record<LineIcon, LucideIcon> = {
  page: Footprints, search: Search, listing: Eye, save: Bookmark, apply: MousePointerClick, feature: Wrench, hours: Clock,
  journal: NotebookPen, feedback: MessageSquare, check: ShieldCheck, post: FileText, email: Mail, account: UserRound, premium: Crown, other: Footprints,
};

function Row({ it }: { it: TimelineItem360 }) {
  const [open, setOpen] = useState(false);
  const line = describeItem(it);
  const Icon = ICONS[line.icon];
  return (
    <li className="py-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start gap-2 rounded-md px-1 py-0.5 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", line.quiet ? "text-muted-foreground" : "text-brand-soft")} aria-hidden="true" />
        <span className={cn("min-w-0 flex-1 break-words text-sm", line.quiet ? "text-muted-foreground" : "text-foreground")}>{line.text}</span>
        <time className="shrink-0 text-xs tabular-nums text-muted-foreground" dateTime={it.at}>{fmtTime(it.at)}</time>
        <ChevronRight className={cn("mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} aria-hidden="true" />
      </button>
      {open && (
        <pre className="mt-1 max-h-64 overflow-auto rounded-md bg-muted/60 p-2 font-mono text-xs">{JSON.stringify(it.raw ?? it.detail, null, 2)}</pre>
      )}
    </li>
  );
}

function SessionHead({ info, preSignup, session }: { info: SessionInfo | null; preSignup: boolean; session: string | null }) {
  if (!session) return <p className="text-xs font-medium text-muted-foreground">Account activity</p>;
  const bits = info
    ? [
        `Session from ${fmtTime(info.first_at)}`,
        [info.device_type, info.browser, info.os].filter(Boolean).map((x) => humanize(String(x))).join(" · ") || null,
        info.entry_path ? `entered on ${info.entry_path}` : null,
        sessionDurationLabel(info),
        `${info.page_views} page${info.page_views === 1 ? "" : "s"}`,
        info.referrer_host ? `from ${info.referrer_host}` : null,
      ].filter(Boolean)
    : ["Session"];
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-muted-foreground">
      {preSignup && <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-normal">before sign-up</Badge>}
      <span>{bits.join(" · ")}</span>
    </p>
  );
}

/** Newest-first feed merged from tracking events and the source tables, 50 per page, loaded on demand. */
export function ActivityTimeline({ userId, degraded }: { userId: string; degraded: boolean }) {
  const [types, setTypes] = useState<string[]>([]);
  const q = useInfiniteQuery({
    queryKey: ["admin-student-timeline", userId, [...types].sort().join(",")],
    queryFn: ({ pageParam }) => fetchTimelinePage(userId, pageParam, types, 50),
    initialPageParam: { before: null as string | null, beforeId: null as string | null },
    getNextPageParam: (last) => {
      const tail = last.items[last.items.length - 1];
      return last.has_more && tail ? { before: tail.at, beforeId: tail.id } : undefined;
    },
    staleTime: 60_000,
    retry: false,
  });
  const items = useMemo(() => mergeTimeline((q.data?.pages ?? []).map((p) => p.items)), [q.data]);
  const sessions = useMemo(() => Object.assign({}, ...(q.data?.pages ?? []).map((p) => p.sessions)) as Record<string, SessionInfo>, [q.data]);
  const days = useMemo(() => groupTimeline(items, sessions), [items, sessions]);
  const toggle = (k: string) => setTypes((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]));

  return (
    <Section title="Activity timeline" count={q.data ? `${items.length}${q.hasNextPage ? "+" : ""}` : null} hint="newest first, Central time" id="timeline">
      {!degraded && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter activity by type">
          {TIMELINE_FILTERS.map((f) => (
            <Button key={f.key} type="button" size="sm" variant={types.includes(f.key) ? "default" : "outline"} aria-pressed={types.includes(f.key)} className="h-7 px-2.5 text-xs" onClick={() => toggle(f.key)}>
              {f.label}
            </Button>
          ))}
          {types.length > 0 && (
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2.5 text-xs" onClick={() => setTypes([])}>Clear</Button>
          )}
        </div>
      )}
      {q.isLoading ? (
        <div className="space-y-2" aria-busy="true"><Skeleton className="h-5 w-full" /><Skeleton className="h-5 w-5/6" /><Skeleton className="h-5 w-4/6" /></div>
      ) : q.isError ? (
        <ReportError error={q.error} onRetry={() => q.refetch()} />
      ) : items.length === 0 ? (
        <Nothing>{types.length ? "Nothing of that type yet." : "No recorded activity yet."}</Nothing>
      ) : (
        <div className="space-y-4">
          {days.map((d) => (
            <div key={d.day}>
              <h3 className="sticky top-0 z-[1] bg-card py-1 text-xs font-semibold text-foreground">
                {d.day === "unknown" ? "Undated" : fmtCalendarDay(d.day, { ...DATE_OPTS, weekday: "short" })}
              </h3>
              <div className="space-y-2.5 border-l border-border pl-3">
                {d.blocks.map((b) => (
                  <div key={b.key}>
                    <SessionHead info={b.info} preSignup={b.preSignup} session={b.session} />
                    <ul className="mt-0.5">{b.items.map((it) => <Row key={it.id} it={it} />)}</ul>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {degraded && <p className="text-xs text-muted-foreground">Basic view: the latest 300 items, no paging or session details until the migration is applied.</p>}
          {q.hasNextPage && (
            <Button type="button" variant="outline" size="sm" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
              {q.isFetchingNextPage ? "Loading…" : "Load 50 more"}
            </Button>
          )}
        </div>
      )}
    </Section>
  );
}
