import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Eye } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/layout/EmptyState";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ReportError } from "@/components/analytics/ReportCard";
import { StudentSurveyCard } from "@/components/analytics/StudentSurveyCard";
import { HoursHeatmap } from "@/components/dashboard/HoursHeatmap";
import type { HourEntry } from "@/components/dashboard/types";
import {
  CollapsibleCard,
  JournalList,
  ProfileFacts,
  TrackerTable,
} from "@/components/analytics/StudentWorkspaceSections";
import { fmtDate, fmtNumber, humanize } from "@/lib/analytics/format";
import { useStudentWorkspace } from "@/lib/analytics/useWorkspace";

const DEFAULT_GOAL = 150;

/**
 * Read-only admin summary of a student's workspace data (not a clone of their dashboard widgets). Hours are shown
 * with the shared heatmap (plain data props); the editable HoursProgressCard
 * is replaced by a compact equivalent because it reads the admin's own
 * localStorage goal. There are no mutations anywhere on this page.
 */
export default function StudentWorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const q = useStudentWorkspace(id);
  const ws = q.data;

  const back = (
    <Button variant="ghost" size="sm" asChild className="-ml-2 h-8 gap-1.5 text-muted-foreground">
      <Link to={`/analytics/students/${id ?? ""}`}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to student detail
      </Link>
    </Button>
  );

  const entries = useMemo<HourEntry[]>(
    () => (ws?.experience_entries ?? []).map((e) => ({ id: e.id, date: e.entry_date, hours: Number(e.hours ?? 0) })),
    [ws],
  );
  const total = useMemo(() => entries.reduce((n, e) => n + e.hours, 0), [entries]);
  const lanes = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of ws?.saved ?? []) m.set(s.status, (m.get(s.status) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [ws]);

  if (q.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        {back}
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }
  if (q.isError) {
    return (
      <div className="space-y-4">
        {back}
        <ReportError error={q.error} onRetry={() => q.refetch()} />
      </div>
    );
  }
  if (!ws || !ws.profile) {
    return (
      <div className="space-y-4">
        {back}
        <EmptyState title="Student not found" description="This account doesn't exist or was deleted." />
      </div>
    );
  }

  const p = ws.profile;
  const pct = Math.min(total / DEFAULT_GOAL, 1);

  return (
    <div className="space-y-4">
      {back}
      <div
        role="status"
        className="flex items-center gap-2 rounded-xl border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning"
      >
        <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
        Viewing as admin, read-only. Nothing here can be changed.
      </div>
      <PageHeader
        className="mb-0 md:mb-0"
        title={p.full_name || "Unnamed student"}
        description={[p.university, p.graduation_year ? `Class of ${p.graduation_year}` : null, p.email].filter(Boolean).join(" · ")}
      />

      <div className="grid gap-3 lg:grid-cols-3">
        <section className="rounded-2xl border border-border bg-card p-4 shadow-elev-sm lg:col-span-2" aria-label="Clinical hours">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-base font-semibold tracking-tight">Clinical hours</h2>
            <p className="text-sm text-muted-foreground">
              <span className="font-display text-xl font-semibold tabular-nums text-foreground">{fmtNumber(total)}</span> of {DEFAULT_GOAL}h
              default goal · {entries.length} sessions
            </p>
          </div>
          <div
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuenow={Math.round(pct * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progress toward default hours goal"
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${pct * 100}%` }} />
          </div>
          <div className="mt-3 overflow-x-auto">
            <HoursHeatmap entries={entries} />
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-4 shadow-elev-sm" aria-label="Saved opportunities by lane">
          <h2 className="font-display text-base font-semibold tracking-tight">Saved by lane</h2>
          {lanes.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No saved opportunities.</p>
          ) : (
            <ul className="mt-2 space-y-1">
              {lanes.map(([status, n]) => (
                <li key={status} className="flex items-center justify-between text-sm">
                  <span>{humanize(status)}</span>
                  <span className="tabular-nums text-muted-foreground">{n}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <CollapsibleCard title="Tracker" meta={`${ws.saved.length + ws.tracker_items.length} rows`}>
        <TrackerTable ws={ws} />
      </CollapsibleCard>

      {id && <StudentSurveyCard userId={id} />}

      <CollapsibleCard title="Journal" meta={`${ws.journal_entries.length} entries`}>
        <JournalList entries={ws.journal_entries} preview={400} />
      </CollapsibleCard>

      <CollapsibleCard title="Profile" meta={p.created_at ? `joined ${fmtDate(p.created_at)}` : undefined}>
        <dl className="mb-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          {(
            [
              ["School", p.university],
              ["Graduation year", p.graduation_year],
              ["Track", p.pre_med_track ? humanize(p.pre_med_track) : null],
              ["Major", p.major],
              ["Location", [p.city, p.state].filter(Boolean).join(", ") || null],
              ["GPA", p.gpa],
              ["LinkedIn", p.linkedin_url],
              ["Phone", p.phone],
            ] as [string, React.ReactNode][]
          ).map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="truncate text-sm">{v ?? "-"}</dd>
            </div>
          ))}
        </dl>
        <ProfileFacts p={p} />
        {(p.bio || p.career_goals) && (
          <div className="mt-3 space-y-1 text-sm text-muted-foreground">
            {p.bio && <p>{p.bio}</p>}
            {p.career_goals && <p>{p.career_goals}</p>}
          </div>
        )}
      </CollapsibleCard>
    </div>
  );
}
