import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Crown, Download, Eye, Loader2, MessageSquare, ShieldAlert, Star } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/layout/EmptyState";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CopyButton } from "@/components/analytics/CopyButton";
import { ReportError } from "@/components/analytics/ReportCard";
import { ActivityTimeline } from "@/components/analytics/student360/ActivityTimeline";
import { EmailPremiumSection, HoursSection, JournalSection, SavedSection } from "@/components/analytics/student360/DataSections";
import { AnswersSection, ProfileSection } from "@/components/analytics/student360/ProfileAndAnswers";
import { Facts, Stat } from "@/components/analytics/student360/Section";
import { UsageSection } from "@/components/analytics/student360/UsageSection";
import { isBackendMissing } from "@/lib/analytics/api";
import { exportJson } from "@/lib/analytics/exportCsv";
import { fmtDate, fmtDateTime, fmtInt, fmtNumber, fmtRelative } from "@/lib/analytics/format";
import {
  fetchFullProfile, fetchProfileWithFallback, fetchTimelinePage, fetchUsage, logStudentAccess, type TimelineCursor,
} from "@/lib/analytics/student360";
import { buildExport, buildStudentCsv, buildSummary, mergeTimeline, pathLabel, type TimelineItem360 } from "@/lib/analytics/student360Logic";
import { centralDayOf } from "@/lib/analytics/centralTime";

const opts = { staleTime: 60_000, refetchOnWindowFocus: false, retry: false } as const;

function download(text: string, name: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** One page with everything we hold about one student. Admin only, read only. */
export default function StudentProfilePage() {
  const { id } = useParams<{ id: string }>();
  const profile = useQuery({ queryKey: ["admin-student-profile", id], queryFn: () => fetchProfileWithFallback(id as string), enabled: !!id, ...opts });
  const usage = useQuery({ queryKey: ["admin-student-usage", id], queryFn: () => fetchUsage(id as string), enabled: !!id && profile.data?.degraded === false, ...opts });
  const [exporting, setExporting] = useState<"json" | "csv" | null>(null);

  // Audit trail: one "view" row per student per page visit.
  const logged = useRef<string | null>(null);
  useEffect(() => {
    if (id && profile.data && !profile.data.degraded && logged.current !== id) {
      logged.current = id;
      void logStudentAccess(id, "view");
    }
  }, [id, profile.data]);

  const p = profile.data?.data;
  const degraded = profile.data?.degraded ?? false;

  const summary = useMemo(() => {
    if (!p) return "";
    return buildSummary({
      created_at: p.header.created_at,
      providers: p.header.providers,
      signup_landing_path: (p.profile.signup_landing_path as string) ?? null,
      signup_referrer_host: (p.profile.signup_referrer_host as string) ?? null,
      city: (p.profile.city as string) ?? null,
      saved: p.counts.saved ?? 0,
      hours_total: p.counts.hours_total ?? 0,
      last_active_at: p.header.last_active_at ?? p.header.last_sign_in_at,
    });
  }, [p]);

  const back = (
    <Button variant="ghost" size="sm" asChild className="-ml-2 h-8 gap-1.5 text-muted-foreground">
      <Link to="/analytics/students"><ArrowLeft className="h-4 w-4" aria-hidden="true" />All students</Link>
    </Button>
  );

  if (profile.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        {back}
        <Skeleton className="h-28 rounded-2xl" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><Skeleton className="h-16 rounded-xl" /><Skeleton className="h-16 rounded-xl" /><Skeleton className="h-16 rounded-xl" /><Skeleton className="h-16 rounded-xl" /></div>
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }
  if (profile.isError) return <div className="space-y-4">{back}<ReportError error={profile.error} onRetry={() => profile.refetch()} /></div>;
  if (!p) {
    return (
      <div className="space-y-4">
        {back}
        <EmptyState title="Student not found" description="This account doesn't exist or was deleted." />
      </div>
    );
  }

  const h = p.header;
  const uid = h.id || (id as string);

  const doExport = async (kind: "json" | "csv") => {
    setExporting(kind);
    try {
      const full = degraded ? (p as unknown as Record<string, unknown>) : await fetchFullProfile(uid);
      // Latest 600 feed items (3 pages of 200) so the file stays a sensible size.
      const pages: TimelineItem360[][] = [];
      let cursor: TimelineCursor = { before: null, beforeId: null };
      for (let i = 0; i < 3; i++) {
        const page = await fetchTimelinePage(uid, cursor, null, 200);
        pages.push(page.items);
        const tail = page.items[page.items.length - 1];
        if (!page.has_more || !tail) break;
        cursor = { before: tail.at, beforeId: tail.id };
      }
      const rec = { profile: full, usage: usage.data ? (usage.data as unknown as Record<string, unknown>) : null, timeline: mergeTimeline(pages) };
      const stamp = centralDayOf(new Date());
      if (kind === "json") exportJson(buildExport(rec), `student-${uid}-${stamp}.json`);
      else download(buildStudentCsv(rec), `student-${uid}-${stamp}.csv`, "text/csv;charset=utf-8;");
      void logStudentAccess(uid, kind === "json" ? "export_json" : "export_csv");
      toast.success("Export ready. Journal text is not included.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setExporting(null);
    }
  };

  const initials = (h.full_name || h.email || "?").trim().slice(0, 2).toUpperCase();

  return (
    <div className="space-y-4">
      {back}
      <div role="status" className="flex items-center gap-2 rounded-xl border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
        <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
        Admin view, read only. Opening this page and exporting are written to the audit log.
      </div>
      {degraded && (
        <div role="status" className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-muted-foreground">
          Basic view. The student 360 database update (migration 20261217000100) has not been applied yet, so usage, the full activity timeline and the audit log are not available.
        </div>
      )}

      <header className="rounded-2xl border border-border bg-card p-4 shadow-elev-sm">
        <div className="flex flex-wrap items-start gap-4">
          <Avatar className="h-14 w-14">
            {h.avatar_url ? <AvatarImage src={h.avatar_url} alt="" referrerPolicy="no-referrer" /> : null}
            <AvatarFallback>{initials}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl font-semibold tracking-tight">{h.full_name || "Unnamed student"}</h1>
              {h.is_premium && <Badge variant="premium" className="gap-1"><Crown className="h-3 w-3" aria-hidden="true" />Premium</Badge>}
              {h.email_confirmed_at ? <Badge variant="success">Verified</Badge> : <Badge variant="outline">Unverified</Badge>}
              {h.is_internal && <Badge variant="warning" className="gap-1"><ShieldAlert className="h-3 w-3" aria-hidden="true" />Internal / test</Badge>}
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
              {h.email ?? "No email"}
              {h.email && <CopyButton text={h.email} label="Copy email" />}
            </p>
            <p className="mt-2 text-sm">{summary}</p>
          </div>
        </div>
        <div className="mt-4">
          <Facts
            items={[
              ["Sign-in method", h.providers.length ? h.providers.map((x) => (x === "email" ? "Email and password" : x === "google" ? "Google" : x)).join(", ") : null],
              ["Account created", h.created_at ? fmtDateTime(h.created_at) : null],
              ["Last sign-in", h.last_sign_in_at ? `${fmtRelative(h.last_sign_in_at)} (${fmtDate(h.last_sign_in_at)})` : "never"],
              ["Last active", h.last_active_at ? fmtRelative(h.last_active_at) : degraded ? null : "never"],
              ["Days active", degraded ? null : fmtInt(h.days_active)],
              ["Path", pathLabel(p.profile.pre_med_track as string)],
              ["School", p.profile.university as string],
              ["Graduation year", p.profile.graduation_year != null ? String(p.profile.graduation_year) : null],
              ["Application year", p.profile.application_cycle != null ? String(p.profile.application_cycle) : null],
              ["City, state", [p.profile.city, p.profile.state].filter(Boolean).join(", ") || null],
              ["Goal", p.profile.hours_goal != null ? `${p.profile.hours_goal} hours` : null],
              ["Premium", h.is_premium ? "Yes" : "No"],
            ]}
          />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Saved places" value={fmtInt(p.counts.saved ?? 0)} />
          <Stat label="Hours logged" value={fmtNumber(p.counts.hours_total ?? 0)} />
          <Stat label="Journal entries" value={fmtInt(p.counts.journal ?? 0)} />
          <Stat label="Sessions" value={degraded ? "—" : fmtInt(h.sessions)} />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Admin actions">
          <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground">
            ID <span className="font-mono">{uid.slice(0, 8)}</span><CopyButton text={uid} label="Copy user id" />
          </span>
          <Button variant="outline" size="sm" className="h-8 gap-1.5" asChild>
            <Link to={`/analytics/feedback?student=${uid}`}><MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />Their feedback</Link>
          </Button>
          <Button variant="outline" size="sm" className="h-8 gap-1.5" disabled={(p.counts.reviews ?? 0) + (p.counts.questions ?? 0) + (p.counts.answers ?? 0) === 0} asChild={(p.counts.reviews ?? 0) + (p.counts.questions ?? 0) + (p.counts.answers ?? 0) > 0}>
            {(p.counts.reviews ?? 0) + (p.counts.questions ?? 0) + (p.counts.answers ?? 0) > 0 ? (
              <a href="#feedback"><Star className="h-3.5 w-3.5" aria-hidden="true" />Their reviews and Q&A</a>
            ) : (
              <span><Star className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />No reviews or Q&A</span>
            )}
          </Button>
          {!degraded && (
            <>
              <Button variant="outline" size="sm" className="h-8 gap-1.5" disabled={exporting !== null} onClick={() => doExport("json")}>
                {exporting === "json" ? <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" /> : <Download className="h-3.5 w-3.5" aria-hidden="true" />}Export JSON
              </Button>
              <Button variant="outline" size="sm" className="h-8 gap-1.5" disabled={exporting !== null} onClick={() => doExport("csv")}>
                {exporting === "csv" ? <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" /> : <Download className="h-3.5 w-3.5" aria-hidden="true" />}Export CSV
              </Button>
            </>
          )}
        </div>
      </header>

      <ProfileSection p={p} degraded={degraded} />
      <AnswersSection p={p} />
      <ActivityTimeline userId={uid} degraded={degraded} />
      <UsageSection
        usage={usage.data}
        loading={usage.isLoading}
        error={usage.error && !isBackendMissing(usage.error) ? usage.error : null}
        counts={p.counts}
        onRetry={() => usage.refetch()}
        missing={degraded}
      />
      <SavedSection p={p} />
      <HoursSection p={p} />
      <JournalSection p={p} />
      <EmailPremiumSection p={p} />
    </div>
  );
}
