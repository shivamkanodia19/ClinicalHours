import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { Building2, CalendarCheck, Check, CheckSquare, ChevronDown, Compass, ExternalLink, FileText, Square } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/layout/EmptyState";
import { ListSkeleton } from "@/components/layout/Skeletons";
import { RevealGroup, RevealItem } from "@/components/layout/Reveal";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { APPLICATION_STATUS_LABELS, POSITION_TYPE_LABELS } from "@/types/positions";
import type { ApplicationStatus, PositionType, QuestionType } from "@/types/positions";
import { applicationStatusClass } from "@/components/dashboard/types";
import { cn } from "@/lib/utils";

interface SubmittedAnswer {
  id: string;
  answer_text: string | null;
  answer_options: string[] | null;
  answer_file_url: string | null;
  question: { question_text: string; question_type: QuestionType; display_order: number } | null;
}

/** Normalised application from any of the three application tables. */
interface AppItem {
  id: string;
  kind: "position" | "legacy";
  status: ApplicationStatus;
  submitted_at: string;
  title: string;
  site: string;
  position_type?: PositionType;
  opportunity_slug?: string | null;
  notes?: string | null;
  interview_confirmed_at?: string | null;
  answers: SubmittedAnswer[];
}

const LEGACY_STATUS: Record<string, ApplicationStatus> = {
  submitted: "new",
  in_review: "under_review",
  new: "new",
  under_review: "under_review",
  interview: "interview",
  accepted: "accepted",
  rejected: "rejected",
  waitlisted: "waitlisted",
};

const STAGES = ["Submitted", "In review", "Interview", "Decision"];

function stageOf(status: ApplicationStatus): number {
  switch (status) {
    case "new":
      return 0;
    case "under_review":
      return 1;
    case "interview":
      return 2;
    default:
      return 3;
  }
}

function StatusTimeline({ status }: { status: ApplicationStatus }) {
  const current = stageOf(status);
  const decided = current === 3;
  const decisionLabel = decided ? APPLICATION_STATUS_LABELS[status] : STAGES[3];
  const decisionTone =
    status === "accepted" ? "bg-success text-success-foreground" : status === "rejected" ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground";

  return (
    <ol className="flex items-center" aria-label={`Status: ${APPLICATION_STATUS_LABELS[status] ?? status}`}>
      {STAGES.map((label, i) => {
        const done = i < current || (i === current && decided);
        const active = i === current && !decided;
        const isLast = i === STAGES.length - 1;
        return (
          <li key={label} className={cn("flex items-center", !isLast && "flex-1")} aria-current={i === current ? "step" : undefined}>
            <div className="flex flex-col items-center gap-1.5">
              <span
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-semibold",
                  done && (isLast ? cn("border-transparent", decisionTone) : "border-transparent bg-primary text-primary-foreground"),
                  active && "border-primary bg-primary/15 text-brand-soft",
                  !done && !active && "border-border-strong bg-surface text-muted-foreground",
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : i + 1}
              </span>
              <span className={cn("whitespace-nowrap text-[11px]", i <= current ? "text-foreground" : "text-muted-foreground")}>
                {isLast ? decisionLabel : label}
              </span>
            </div>
            {!isLast && <span className={cn("mx-1.5 mb-5 h-px flex-1", i < current ? "bg-primary" : "bg-border-strong")} aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}

function AnswerValue({ ans }: { ans: SubmittedAnswer }) {
  if (ans.answer_file_url) {
    return (
      <a href={ans.answer_file_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm text-brand-soft underline underline-offset-2">
        {ans.answer_text?.trim() || "View uploaded file"}
        <ExternalLink className="h-3 w-3" aria-hidden />
      </a>
    );
  }
  if (ans.answer_options?.length) {
    return (
      <ul className="mt-1 space-y-1">
        {ans.answer_options.map((opt, i) => (
          <li key={i} className="flex items-center gap-2 text-sm">
            <CheckSquare className="h-3.5 w-3.5 shrink-0 text-brand-soft" aria-hidden />
            {opt}
          </li>
        ))}
      </ul>
    );
  }
  if (ans.question?.question_type === "yes_no") {
    const yes = ans.answer_text?.toLowerCase() === "yes";
    return (
      <p className="mt-1 flex items-center gap-2 text-sm capitalize">
        {yes ? <CheckSquare className="h-4 w-4 text-success" aria-hidden /> : <Square className="h-4 w-4 text-muted-foreground" aria-hidden />}
        {ans.answer_text || "—"}
      </p>
    );
  }
  return (
    <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
      {ans.answer_text?.trim() || <span className="italic text-muted-foreground">No answer provided</span>}
    </p>
  );
}

function ApplicationCard({ app }: { app: AppItem }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="surface rounded-2xl">
      <div className="p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {app.opportunity_slug ? (
                <Link to={`/opportunities/${app.opportunity_slug}`} className="truncate hover:text-foreground">
                  {app.site}
                </Link>
              ) : (
                <span className="truncate">{app.site}</span>
              )}
            </p>
            <h2 className="mt-1 text-lg font-semibold text-foreground">{app.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {app.position_type && <Badge variant="outline">{POSITION_TYPE_LABELS[app.position_type] ?? app.position_type}</Badge>}
              <span>Applied {format(new Date(app.submitted_at), "MMM d, yyyy")}</span>
            </div>
          </div>
          <span className={cn("self-start rounded-full border px-2.5 py-1 text-xs font-medium", applicationStatusClass[app.status] ?? applicationStatusClass.new)}>
            {APPLICATION_STATUS_LABELS[app.status] ?? app.status}
          </span>
        </div>

        <div className="mt-5">
          <StatusTimeline status={app.status} />
        </div>

        {app.interview_confirmed_at && (
          <p className="mt-4 flex items-center gap-2 rounded-xl border border-success/25 bg-success/10 px-3 py-2 text-sm text-success">
            <CalendarCheck className="h-4 w-4 shrink-0" aria-hidden />
            Interview scheduled for {format(new Date(app.interview_confirmed_at), "PPp")}
          </p>
        )}
        {app.status === "interview" && !app.interview_confirmed_at && (
          <p className="mt-4 text-sm text-muted-foreground">The site will contact you by email to schedule your interview.</p>
        )}
        {app.notes && <p className="mt-4 border-l-2 border-border-strong pl-3 text-sm italic text-muted-foreground">{app.notes}</p>}
      </div>

      {app.answers.length > 0 && (
        <div className="border-t border-border">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="flex w-full items-center justify-between px-5 py-3 text-sm text-muted-foreground transition-colors hover:text-foreground sm:px-6"
          >
            Your responses ({app.answers.length})
            <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden />
          </button>
          {open && (
            <ol className="space-y-5 px-5 pb-5 sm:px-6">
              {app.answers.map((ans, idx) => (
                <li key={ans.id} className="flex gap-3">
                  <span className="w-5 shrink-0 pt-0.5 text-xs font-semibold tabular-nums text-muted-foreground">{idx + 1}.</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground">{ans.question?.question_text || "Question"}</p>
                    <AnswerValue ans={ans} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </article>
  );
}

export default function MyApplications() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<AppItem[] | null>(null);

  useEffect(() => {
    if (!authLoading && !user) navigate("/auth?redirect=/my-applications");
  }, [authLoading, user, navigate]);

  const load = useCallback(async () => {
    if (!user) return;
    const [legacyRes, hospitalRes, positionRes] = await Promise.all([
      supabase
        .from("applications")
        .select("id, status, created_at, opportunities (name, slug)")
        .eq("student_id", user.id)
        .order("created_at", { ascending: false }),
      user.email
        ? supabase
            .from("hospital_applications")
            .select("id, status, submitted_at, interview_confirmed_at, account:hospital_accounts(hospital:hospitals(name))")
            .or(`student_id.eq.${user.id},applicant_email.eq.${user.email}`)
            .order("submitted_at", { ascending: false })
        : Promise.resolve({ data: [] as unknown[], error: null }),
      supabase
        .from("student_applications")
        .select(
          `id, status, submitted_at, notes,
           hospital_positions ( title, position_type, hospital_page_id,
             hospital_pages:hospital_page_id ( hospital_id, opportunities:hospital_id (name, slug) ) ),
           application_answers ( id, answer_text, answer_options, answer_file_url,
             question:position_questions ( question_text, question_type, display_order ) )`,
        )
        .eq("student_id", user.id)
        .order("submitted_at", { ascending: false }),
    ]);

    const out: AppItem[] = [];

    ((positionRes.data ?? []) as Record<string, unknown>[]).forEach((row) => {
      const pos = row.hospital_positions as Record<string, unknown> | null;
      const page = pos?.hospital_pages as Record<string, unknown> | null;
      const opp = page?.opportunities as Record<string, unknown> | null;
      const answers = ((row.application_answers as Record<string, unknown>[] | null) ?? [])
        .map<SubmittedAnswer>((a) => {
          const q = (Array.isArray(a.question) ? a.question[0] : a.question) as Record<string, unknown> | null;
          return {
            id: a.id as string,
            answer_text: (a.answer_text as string | null) ?? null,
            answer_options: (a.answer_options as string[] | null) ?? null,
            answer_file_url: (a.answer_file_url as string | null) ?? null,
            question: q
              ? { question_text: q.question_text as string, question_type: q.question_type as QuestionType, display_order: (q.display_order as number) ?? 0 }
              : null,
          };
        })
        .sort((a, b) => (a.question?.display_order ?? 0) - (b.question?.display_order ?? 0));
      out.push({
        id: row.id as string,
        kind: "position",
        status: LEGACY_STATUS[(row.status as string) || "new"] ?? "new",
        submitted_at: row.submitted_at as string,
        title: (pos?.title as string) || "Position",
        site: (opp?.name as string) || "Clinical site",
        opportunity_slug: (opp?.slug as string | null) ?? null,
        position_type: ((pos?.position_type as string) || "volunteer") as PositionType,
        notes: (row.notes as string | null) ?? null,
        answers,
      });
    });

    ((legacyRes.data ?? []) as Record<string, unknown>[]).forEach((row) => {
      const opp = row.opportunities as Record<string, unknown> | null;
      out.push({
        id: row.id as string,
        kind: "legacy",
        status: LEGACY_STATUS[row.status as string] ?? "new",
        submitted_at: row.created_at as string,
        title: "Application",
        site: (opp?.name as string) || "Clinical site",
        opportunity_slug: (opp?.slug as string | null) ?? null,
        answers: [],
      });
    });

    ((hospitalRes.data ?? []) as Record<string, unknown>[]).forEach((row) => {
      const account = (Array.isArray(row.account) ? row.account[0] : row.account) as Record<string, unknown> | null;
      const hospital = (Array.isArray(account?.hospital) ? (account?.hospital as unknown[])[0] : account?.hospital) as Record<string, unknown> | null;
      out.push({
        id: row.id as string,
        kind: "legacy",
        status: LEGACY_STATUS[row.status as string] ?? "new",
        submitted_at: row.submitted_at as string,
        title: "Application",
        site: (hospital?.name as string) || "Clinical site",
        interview_confirmed_at: (row.interview_confirmed_at as string | null) ?? null,
        answers: [],
      });
    });

    if (positionRes.error) console.error("Error fetching position applications:", positionRes.error);
    if (legacyRes.error) console.error("Error fetching applications:", legacyRes.error);

    out.sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime());
    setItems(out);
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const active = items?.filter((a) => stageOf(a.status) < 3).length ?? 0;

  return (
    <PageShell>
      <SEO title="My applications" path="/my-applications" noindex />
      <div className="mx-auto max-w-3xl">
        <PageHeader
          eyebrow="Applications"
          title="My applications"
          description={
            items && items.length > 0
              ? `${items.length} ${items.length === 1 ? "application" : "applications"}, ${active} in progress.`
              : "Applications you send through ClinicalHours appear here with their status."
          }
        />

        {authLoading || items === null ? (
          <ListSkeleton rows={3} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No applications yet"
            description="Some clinics accept applications directly on ClinicalHours. Look for “Apply on ClinicalHours” on an opportunity."
            action={
              <Button asChild>
                <Link to="/opportunities">
                  <Compass className="mr-1.5 h-4 w-4" aria-hidden /> Explore opportunities
                </Link>
              </Button>
            }
          />
        ) : (
          <RevealGroup immediate className="space-y-4">
            {items.map((app) => (
              <RevealItem key={`${app.kind}-${app.id}`}>
                <ApplicationCard app={app} />
              </RevealItem>
            ))}
          </RevealGroup>
        )}
      </div>
    </PageShell>
  );
}
