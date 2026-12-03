import { useState } from "react";
import { fmtCentral } from "@/lib/analytics/centralTime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Download } from "lucide-react";
import { ReportCard, EmptyNote } from "@/components/analytics/ReportCard";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/analytics/CopyButton";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FEEDBACK_KINDS, FEEDBACK_KIND_LABEL, downloadCsv, feedbackToCsv, type AdminFeedbackRow, type FeedbackKind } from "@/lib/feedback";
import { adminListFeedback, adminMarkFeedbackRead } from "@/lib/feedbackApi";
import { cn } from "@/lib/utils";

const when = (iso: string) => fmtCentral(iso, { dateStyle: "medium", timeStyle: "short" });

function Row({ r, hideStudent, onToggle, busy }: { r: AdminFeedbackRow; hideStudent?: boolean; onToggle: () => void; busy: boolean }) {
  return (
    <li className={cn("flex gap-3 py-3", r.read_at && "opacity-60")}>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="tabular-nums">{when(r.created_at)}</span>
          <Badge variant="outline">{FEEDBACK_KIND_LABEL[r.kind] ?? r.kind}</Badge>
          {r.page && <span className="font-mono">{r.page}</span>}
          {!hideStudent &&
            (r.user_id ? (
              <span className="inline-flex flex-wrap items-center gap-x-1.5">
                <Link to={`/analytics/students/${r.user_id}`} className="font-medium text-foreground hover:text-brand-soft">
                  {r.student_name || "Unnamed"}
                </Link>
                {r.student_email && (
                  <>
                    <span>{r.student_email}</span>
                    <CopyButton text={r.student_email} label={`Copy ${r.student_email}`} />
                  </>
                )}
              </span>
            ) : (
              <span>Signed-out visitor</span>
            ))}
          {r.is_internal && <Badge variant="warning">Internal / test</Badge>}
        </div>
        {/* Plain text only: React escapes it, whitespace is preserved. */}
        <p className="whitespace-pre-wrap break-words text-sm text-foreground">{r.body}</p>
      </div>
      <Button type="button" variant="ghost" size="sm" className="h-8 shrink-0 text-xs" disabled={busy} onClick={onToggle}>
        {r.read_at ? "Mark unread" : "Mark read"}
      </Button>
    </li>
  );
}

/** Feedback newest first. With userId it shows one student's notes only (used on the student detail page). */
export function AdminFeedbackList({ userId, title = "Feedback" }: { userId?: string; title?: string }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<FeedbackKind | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [hideTest, setHideTest] = useState(!userId);
  const key = ["admin-feedback", userId ?? "all", kind, unreadOnly] as const;
  const q = useQuery({ queryKey: key, queryFn: () => adminListFeedback({ kind, unreadOnly, userId }), staleTime: 30_000 });
  const mark = useMutation({
    mutationFn: ({ id, read }: { id: string; read: boolean }) => adminMarkFeedbackRead([id], read),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-feedback"] }),
  });
  const all = q.data ?? [];
  const hiddenTest = hideTest ? all.filter((r) => r.is_internal).length : 0;
  const rows = hideTest ? all.filter((r) => !r.is_internal) : all;
  const unread = rows.filter((r) => !r.read_at).length;

  return (
    <ReportCard
      title={title}
      description={q.data ? `${rows.length} shown, ${unread} unread${hiddenTest ? `, ${hiddenTest} from test accounts hidden` : ""}. Only admins can see this.` : undefined}
      actions={
        rows.length > 0 ? (
          <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" onClick={() => downloadCsv(feedbackToCsv(rows), "student-feedback.csv")}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> CSV
          </Button>
        ) : undefined
      }
    >
      {!userId && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <Button type="button" size="sm" variant={hideTest ? "default" : "outline"} aria-pressed={hideTest} className="h-8 text-xs" onClick={() => setHideTest((v) => !v)}>
            Hide test accounts
          </Button>
        </div>
      )}
      {!userId && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter feedback">
          {[null, ...FEEDBACK_KINDS].map((k) => (
            <Button key={k ?? "all"} type="button" size="sm" variant={kind === k ? "default" : "outline"} aria-pressed={kind === k} className="h-8 text-xs" onClick={() => setKind(k)}>
              {k ? FEEDBACK_KIND_LABEL[k] : "All"}
            </Button>
          ))}
          <Button type="button" size="sm" variant={unreadOnly ? "default" : "outline"} aria-pressed={unreadOnly} className="ml-auto h-8 text-xs" onClick={() => setUnreadOnly((v) => !v)}>
            Unread only
          </Button>
        </div>
      )}
      {q.isLoading ? (
        <Skeleton className="h-24 rounded-xl" aria-busy="true" />
      ) : q.isError ? (
        <p role="alert" className="text-sm text-destructive">
          Couldn't load feedback. {(q.error as Error).message.includes("does not exist") ? "The student_feedback migration has not been applied yet." : ""}
        </p>
      ) : rows.length === 0 ? (
        <EmptyNote>{hiddenTest ? `Nothing from real students yet. ${hiddenTest} from test accounts hidden.` : "Nothing here yet."}</EmptyNote>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((r) => (
            <Row key={r.id} r={r} hideStudent={!!userId} busy={mark.isPending} onToggle={() => mark.mutate({ id: r.id, read: !r.read_at })} />
          ))}
        </ul>
      )}
    </ReportCard>
  );
}
