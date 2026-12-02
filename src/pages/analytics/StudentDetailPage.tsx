import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { StudentFeedbackList } from "@/components/admin/StudentFeedbackList";
import {
  ArrowLeft,
  Bookmark,
  BookmarkMinus,
  Clock,
  Crown,
  Download,
  Eye,
  UserRoundSearch,
  FileText,
  Footprints,
  LogIn,
  MousePointerClick,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { AnalyticsHeader } from "@/components/analytics/AnalyticsHeader";
import { ReportCard, EmptyNote, ReportError } from "@/components/analytics/ReportCard";
import { EmptyState } from "@/components/layout/EmptyState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { StudentDetail, TimelineItem } from "@/lib/analytics/api";
import { AI_LABELS, CHANNEL_LABELS } from "@/lib/analytics/definitions";
import { exportJson } from "@/lib/analytics/exportCsv";
import { fmtDate, fmtDateTime, fmtInt, fmtNumber, fmtRelative, humanize } from "@/lib/analytics/format";
import { useStudentDetail } from "@/lib/analytics/hooks";
import { useStudentWorkspace } from "@/lib/analytics/useWorkspace";
import {
  CompletenessSection,
  FeatureActivitySection,
  JournalSection,
  TrackerSection,
} from "@/components/analytics/StudentWorkspaceSections";

const EVENT_META: Record<string, { label: string; icon: LucideIcon }> = {
  page_view: { label: "Viewed page", icon: Footprints },
  identify: { label: "Identified", icon: LogIn },
  login: { label: "Signed in", icon: LogIn },
  logout: { label: "Signed out", icon: LogIn },
  auth_viewed: { label: "Opened sign-in / sign-up", icon: LogIn },
  signup_started: { label: "Started sign-up", icon: UserPlus },
  signup_completed: { label: "Created account", icon: UserPlus },
  signup: { label: "Created account", icon: UserPlus },
  email_verified: { label: "Verified email", icon: Sparkles },
  profile_completed: { label: "Completed profile", icon: Sparkles },
  guest_mode_entered: { label: "Entered guest mode", icon: Footprints },
  opportunity_viewed: { label: "Viewed opportunity", icon: Eye },
  opportunity_search: { label: "Searched", icon: Search },
  filter_changed: { label: "Changed filter", icon: SlidersHorizontal },
  opportunity_saved: { label: "Saved opportunity", icon: Bookmark },
  opportunity_unsaved: { label: "Unsaved opportunity", icon: BookmarkMinus },
  tracker_status_changed: { label: "Updated tracker status", icon: Bookmark },
  outbound_apply_click: { label: "Clicked through to apply", icon: MousePointerClick },
  apply_link_clicked: { label: "Opened application", icon: FileText },
  apply_started: { label: "Started application", icon: FileText },
  apply_submitted: { label: "Submitted application", icon: FileText },
  hours_logged: { label: "Logged hours", icon: Clock },
  hours_edited: { label: "Edited hours", icon: Clock },
  hours_deleted: { label: "Deleted hours", icon: Clock },
  premium_viewed: { label: "Viewed Premium", icon: Crown },
  checkout_started: { label: "Started checkout", icon: Crown },
  tool_used: { label: "Used a tool", icon: Wrench },
};

function describe(item: TimelineItem): string | null {
  const d = item.detail;
  const s = (k: string) => (d[k] === null || d[k] === undefined || d[k] === "" ? null : String(d[k]));
  switch (item.event_type) {
    case "page_view":
      return item.path;
    case "opportunity_search":
      return s("query") ? `“${s("query")}” · ${s("result_count") ?? "?"} results` : null;
    case "filter_changed":
      return [s("filter"), s("value")].filter(Boolean).join(": ") || null;
    case "outbound_apply_click":
      return s("destination_host");
    case "tool_used":
      return [s("tool"), s("action")].filter(Boolean).join(" · ") || null;
    case "hours_logged":
      if (item.kind === "hours") {
        return [s("hours") ? `${s("hours")}h` : null, s("organization"), s("activity_type") ? humanize(String(s("activity_type"))) : null]
          .filter(Boolean)
          .join(" · ");
      }
      return s("hours") ? `${s("hours")}h` : null;
    case "opportunity_saved":
      return s("name") ?? (s("opportunity_id") ? "Opportunity" : null);
    case "apply_submitted":
      return s("status") ? `Status: ${humanize(String(s("status")))}` : null;
    case "tracker_status_changed":
      return s("status") ? humanize(String(s("status"))) : null;
    case "signup_started":
    case "signup_completed":
    case "login":
      return s("method");
    default:
      return item.path && item.kind === "event" ? item.path : null;
  }
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-sm text-foreground">{value ?? "—"}</dd>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface px-3 py-2.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-display text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Timeline({ items }: { items: TimelineItem[] }) {
  const [hideViews, setHideViews] = useState(false);
  const shown = hideViews ? items.filter((i) => i.event_type !== "page_view") : items;

  const groups = useMemo(() => {
    const map = new Map<string, TimelineItem[]>();
    for (const it of shown) {
      const day = it.occurred_at ? it.occurred_at.slice(0, 10) : "unknown";
      const list = map.get(day) ?? [];
      list.push(it);
      map.set(day, list);
    }
    return [...map.entries()];
  }, [shown]);

  if (items.length === 0) return <EmptyNote>No recorded activity yet.</EmptyNote>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">Latest {fmtInt(items.length)} items, newest first. Pre-signup browsing on the same browser is included.</p>
        <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setHideViews((v) => !v)} aria-pressed={hideViews}>
          {hideViews ? "Show page views" : "Hide page views"}
        </Button>
      </div>
      {groups.map(([day, list]) => (
        <section key={day} aria-label={day === "unknown" ? "Undated" : fmtDate(day)}>
          <h3 className="sticky top-0 z-[1] mb-2 bg-card py-1 text-xs font-medium text-muted-foreground">
            {day === "unknown" ? "Undated" : fmtDate(day)}
          </h3>
          <ol className="relative space-y-1 border-l border-border pl-4">
            {list.map((it, i) => {
              const meta = EVENT_META[it.event_type] ?? { label: humanize(it.event_type), icon: Footprints };
              const Icon = meta.icon;
              const detail = describe(it);
              const important = it.event_type !== "page_view";
              return (
                <li key={`${it.occurred_at}-${i}`} className="relative flex items-start gap-3 py-1">
                  <span
                    className={cn(
                      "absolute -left-[1.4rem] top-1.5 flex h-5 w-5 items-center justify-center rounded-full border bg-card",
                      important ? "border-primary/40 text-brand-soft" : "border-border text-muted-foreground",
                    )}
                    aria-hidden="true"
                  >
                    <Icon className="h-3 w-3" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-sm", important ? "font-medium text-foreground" : "text-muted-foreground")}>
                      {meta.label}
                      {it.pre_signup && (
                        <Badge variant="outline" className="ml-2 px-1.5 py-0 text-[10px] font-normal">
                          before signup
                        </Badge>
                      )}
                    </p>
                    {detail && <p className="truncate font-mono text-xs text-muted-foreground">{detail}</p>}
                  </div>
                  <time className="shrink-0 text-xs tabular-nums text-muted-foreground" dateTime={it.occurred_at ?? undefined}>
                    {it.occurred_at
                      ? new Date(it.occurred_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
                      : ""}
                  </time>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}

function FirstTouchCard({ d }: { d: StudentDetail }) {
  const ft = d.first_touch;
  return (
    <ReportCard
      title="First touch"
      info="The earliest non-bot event on any browser this student used, up to 1 day after signup. 'Linked' means it was anonymous browsing before signup, stitched by browser id."
    >
      {ft ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          <Fact
            label="Channel"
            value={
              <span className="inline-flex items-center gap-1.5">
                {CHANNEL_LABELS[ft.source_channel ?? "unknown"] ?? ft.source_channel}
                {ft.ai_assistant && <Badge variant="soft" className="px-1.5 py-0 text-[10px]">{AI_LABELS[ft.ai_assistant] ?? ft.ai_assistant}</Badge>}
              </span>
            }
          />
          <Fact label="Referrer" value={ft.first_referrer_host ?? "(direct)"} />
          <Fact label="Landing page" value={<span className="font-mono text-xs">{ft.landing_path ?? "—"}</span>} />
          <Fact label="First seen" value={fmtDateTime(ft.first_seen_at)} />
          <Fact label="UTM" value={[ft.utm_source, ft.utm_medium, ft.utm_campaign].filter(Boolean).join(" / ") || "—"} />
          <Fact label="Device · country" value={[ft.device_type, ft.country].filter(Boolean).join(" · ") || "—"} />
          <Fact label="Pre-signup browsing" value={ft.stitched ? "Linked" : "None found"} />
        </dl>
      ) : (
        <EmptyNote>No first touch found. Common for accounts created before v2 tracking.</EmptyNote>
      )}
    </ReportCard>
  );
}

export default function StudentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const detail = useStudentDetail(id);
  const workspace = useStudentWorkspace(id);
  const ws = workspace.data;
  const d = detail.data;

  const back = (
    <Button variant="ghost" size="sm" asChild className="-ml-2 h-8 gap-1.5 text-muted-foreground">
      <Link to="/analytics/students">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All students
      </Link>
    </Button>
  );

  if (detail.isLoading) {
    return (
      <div className="space-y-6" aria-busy="true">
        {back}
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-56 rounded-2xl lg:col-span-2" />
        </div>
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }

  if (detail.isError) {
    return (
      <div className="space-y-6">
        {back}
        <ReportError error={detail.error} onRetry={() => detail.refetch()} />
      </div>
    );
  }

  if (!d) {
    return (
      <div className="space-y-6">
        {back}
        <EmptyState
          title="Student not found"
          description="This account doesn't exist or was deleted."
          action={
            <Button asChild variant="outline">
              <Link to="/analytics/students">Back to students</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const p = d.profile;
  const s = d.stats;

  return (
    <div className="space-y-6">
      <div>{back}</div>
      <AnalyticsHeader
        title={p.full_name || "Unnamed student"}
        range={false}
        description={
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span>{p.email ?? "No email"}</span>
            {p.is_premium && (
              <Badge variant="premium" className="gap-1">
                <Crown className="h-3 w-3" aria-hidden="true" /> Premium
              </Badge>
            )}
            {p.email_confirmed_at ? <Badge variant="success">Verified</Badge> : <Badge variant="outline">Unverified</Badge>}
            {p.is_internal && (
              <Badge variant="warning" className="gap-1">
                <ShieldAlert className="h-3 w-3" aria-hidden="true" /> Internal: excluded from reports
              </Badge>
            )}
          </span>
        }
        actions={
          <>
            <Button size="sm" className="h-9 gap-1.5" asChild>
              <Link to={`/analytics/students/${p.id}/view`}>
                <UserRoundSearch className="h-4 w-4" aria-hidden="true" />
                Read-only workspace
              </Link>
            </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5"
            onClick={() => exportJson(d, `student-${p.id}.json`)}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export JSON
          </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Sessions" value={fmtInt(s.sessions)} />
        <Stat label="Sessions (30d)" value={fmtInt(s.sessions_30d)} />
        <Stat label="Opportunity views" value={fmtInt(s.opportunity_views)} />
        <Stat label="Saves" value={fmtInt(s.saves)} />
        <Stat label="Apply clicks" value={fmtInt(s.outbound_apply_clicks)} />
        <Stat label="Hours logged" value={fmtNumber(s.hours_logged)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ReportCard title="Profile">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            <Fact label="University" value={p.university} />
            <Fact label="Graduation year" value={p.graduation_year} />
            <Fact label="Track" value={p.pre_med_track ? humanize(p.pre_med_track) : null} />
            <Fact label="Major" value={p.major} />
            <Fact label="Location" value={[p.city, p.state].filter(Boolean).join(", ") || null} />
            <Fact label="Self-reported hours" value={p.clinical_hours !== null ? fmtNumber(p.clinical_hours) : null} />
            <Fact label="Joined" value={fmtDate(p.created_at)} />
            <Fact label="Last sign-in" value={p.last_sign_in_at ? fmtRelative(p.last_sign_in_at) : "—"} />
            <Fact label="Last activity" value={s.last_seen_at ? fmtRelative(s.last_seen_at) : "—"} />
            <Fact label="Applications" value={fmtInt(s.applications)} />
          </dl>
        </ReportCard>
        <div className="lg:col-span-2">
          <FirstTouchCard d={d} />
        </div>
      </div>

      {workspace.isError ? (
        <ReportError error={workspace.error} onRetry={() => workspace.refetch()} />
      ) : !ws ? (
        <Skeleton className="h-40 rounded-2xl" aria-busy="true" />
      ) : (
        <div className="grid gap-3">
          <JournalSection ws={ws} />
          <TrackerSection ws={ws} />
          <CompletenessSection p={ws.profile} />
          <FeatureActivitySection timeline={d.timeline} />
        </div>
      )}

      <StudentFeedbackList userId={p.id} />

      <ReportCard title="Activity" bodyClassName="pt-2">
        <Tabs defaultValue="timeline">
          <TabsList className="mb-4">
            <TabsTrigger value="timeline">Timeline</TabsTrigger>
            <TabsTrigger value="saves">Saves ({fmtInt(d.saves.length)})</TabsTrigger>
            <TabsTrigger value="hours">Hours ({fmtInt(d.experience.length)})</TabsTrigger>
            <TabsTrigger value="applications">Applications ({fmtInt(d.applications.length)})</TabsTrigger>
          </TabsList>
          <TabsContent value="timeline">
            <Timeline items={d.timeline} />
          </TabsContent>
          <TabsContent value="saves">
            {d.saves.length === 0 ? (
              <EmptyNote>No saved opportunities.</EmptyNote>
            ) : (
              <ul className="divide-y divide-border">
                {d.saves.map((x) => (
                  <li key={`${x.opportunity_id}-${x.created_at}`} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      {x.slug ? (
                        <Link to={`/opportunities/${x.slug}`} target="_blank" rel="noopener noreferrer" className="truncate text-sm font-medium hover:text-brand-soft">
                          {x.name ?? "Opportunity"}
                        </Link>
                      ) : (
                        <p className="truncate text-sm font-medium">{x.name ?? "Deleted opportunity"}</p>
                      )}
                      <p className="truncate text-xs text-muted-foreground">{x.location ?? "—"}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                      {x.applied && <Badge variant="success">Applied</Badge>}
                      {x.status && <Badge variant="outline">{humanize(x.status)}</Badge>}
                      <span className="tabular-nums">{fmtDate(x.created_at)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
          <TabsContent value="hours">
            {d.experience.length === 0 ? (
              <EmptyNote>No hours logged.</EmptyNote>
            ) : (
              <ul className="divide-y divide-border">
                {d.experience.map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{x.organization ?? "Unspecified organization"}</p>
                      <p className="text-xs text-muted-foreground">{x.activity_type ? humanize(x.activity_type) : "—"}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-medium tabular-nums">{fmtNumber(x.hours)}h</p>
                      <p className="text-xs tabular-nums text-muted-foreground">{fmtDate(x.entry_date)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
          <TabsContent value="applications">
            {d.applications.length === 0 ? (
              <EmptyNote>No in-platform applications.</EmptyNote>
            ) : (
              <ul className="divide-y divide-border">
                {d.applications.map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs text-muted-foreground">Position {x.position_id ?? "—"}</p>
                      <p className="text-xs text-muted-foreground">Submitted {fmtDateTime(x.submitted_at)}</p>
                    </div>
                    {x.status && <Badge variant="outline">{humanize(x.status)}</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
        </Tabs>
      </ReportCard>
    </div>
  );
}
