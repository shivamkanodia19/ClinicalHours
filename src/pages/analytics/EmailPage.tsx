import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Eye, Mail, Send } from "lucide-react";
import { toast } from "sonner";
import { AnalyticsHeader } from "@/components/analytics/AnalyticsHeader";
import { ReportCard, EmptyNote, ReportError } from "@/components/analytics/ReportCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  audienceSummary,
  cleanAudience,
  confirmationMatches,
  mergeFirstName,
  previewAudience,
  renderBodyHtml,
  sendMassEmail,
  sendTestEmail,
  type EmailAudience,
} from "@/lib/analytics/email";
import { fmtDateTime, fmtInt } from "@/lib/analytics/format";
import { useEmailHistory } from "@/lib/analytics/useWorkspace";

const THIS_YEAR = new Date().getFullYear();
const GRAD_YEARS = Array.from({ length: 9 }, (_, i) => THIS_YEAR - 1 + i);
const CYCLES = Array.from({ length: 6 }, (_, i) => THIS_YEAR + i);

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-md border px-2 py-0.5 text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        on ? "border-primary/40 bg-primary/10 text-brand-soft" : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

const toggle = (list: number[] | undefined, n: number) => (list?.includes(n) ? list.filter((x) => x !== n) : [...(list ?? []), n]);

export default function EmailPage() {
  const qc = useQueryClient();
  const history = useEmailHistory();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("Hi {{first_name}},\n\n");
  const [audience, setAudience] = useState<EmailAudience>({ base: "opted_in" });
  const [typed, setTyped] = useState("");

  const audienceKey = JSON.stringify(cleanAudience(audience));
  const [previewed, setPreviewed] = useState<{ key: string; count: number; sample: string[] } | null>(null);
  // A preview is only valid for the exact audience it was computed for.
  const preview = previewed && previewed.key === audienceKey ? previewed : null;

  const patch = (p: Partial<EmailAudience>) => {
    setAudience((a) => ({ ...a, ...p }));
    setTyped("");
  };

  const previewM = useMutation({
    mutationFn: () => previewAudience(subject, body, audience),
    onSuccess: (r) => setPreviewed({ key: audienceKey, count: r.count, sample: r.sample }),
    onError: (e: Error) => toast.error(e.message),
  });
  const testM = useMutation({
    mutationFn: () => sendTestEmail(subject, body, audience),
    onSuccess: () => {
      toast.success("Test email sent to you");
      qc.invalidateQueries({ queryKey: ["analytics-v2", "email-history"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const sendM = useMutation({
    mutationFn: () => sendMassEmail(subject, body, audience),
    onSuccess: (r) => {
      toast.success(`Sent ${r.sent} of ${r.total}${r.failed ? `, ${r.failed} failed` : ""}`);
      setTyped("");
      setPreviewed(null);
      qc.invalidateQueries({ queryKey: ["analytics-v2", "email-history"] });
    },
    onError: (e: Error) => {
      toast.error(e.message);
      qc.invalidateQueries({ queryKey: ["analytics-v2", "email-history"] });
    },
  });

  const ready = subject.trim().length > 0 && body.trim().length > 0;
  const busy = previewM.isPending || testM.isPending || sendM.isPending;
  const renderedSubject = useMemo(() => mergeFirstName(subject, "Alex"), [subject]);
  const renderedBody = useMemo(() => renderBodyHtml(body, "Alex"), [body]);

  return (
    <div className="space-y-4">
      <AnalyticsHeader title="Email" range={false} description="Write once, pick who gets it, check the count, send. Every email carries an unsubscribe link." />

      <div className="grid gap-4 lg:grid-cols-2">
        <ReportCard title="Compose" bodyClassName="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="em-subject">Subject</Label>
            <Input id="em-subject" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} placeholder="What's new at ClinicalHours" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="em-body">Body (plain text)</Label>
            <Textarea id="em-body" value={body} rows={10} onChange={(e) => setBody(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              Use <code className="font-mono">{"{{first_name}}"}</code> to personalize. Text is escaped, line breaks are kept.
            </p>
          </div>
        </ReportCard>

        <ReportCard title="Preview" description="Rendered for a student named Alex.">
          <div className="rounded-xl border border-border bg-background p-4">
            <p className="mb-3 truncate text-sm font-medium">{renderedSubject || <span className="text-muted-foreground">(no subject)</span>}</p>
            <div className="text-sm leading-relaxed" dangerouslySetInnerHTML={{ __html: renderedBody }} />
            <hr className="my-4 border-border" />
            <p className="text-xs text-muted-foreground">
              You're receiving this email from ClinicalHours. <span className="underline">Unsubscribe</span>
            </p>
          </div>
        </ReportCard>
      </div>

      <ReportCard title="Audience" bodyClassName="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Send to</legend>
          <div className="flex flex-wrap gap-2">
            <Chip on={audience.base === "opted_in"} onClick={() => patch({ base: "opted_in" })}>Opted-in students</Chip>
            <Chip on={audience.base === "all"} onClick={() => patch({ base: "all" })}>All students</Chip>
          </div>
          {audience.base === "all" && (
            <p role="alert" className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              This includes students who opted out. Use only for account or service notices.
            </p>
          )}
        </fieldset>

        <div className="grid gap-4 md:grid-cols-2">
          <fieldset className="space-y-1.5">
            <legend className="text-xs text-muted-foreground">Graduation year (any)</legend>
            <div className="flex flex-wrap gap-1.5">
              {GRAD_YEARS.map((y) => (
                <Chip key={y} on={!!audience.graduation_years?.includes(y)} onClick={() => patch({ graduation_years: toggle(audience.graduation_years, y) })}>
                  {y}
                </Chip>
              ))}
            </div>
          </fieldset>
          <fieldset className="space-y-1.5">
            <legend className="text-xs text-muted-foreground">Application cycle (any)</legend>
            <div className="flex flex-wrap gap-1.5">
              {CYCLES.map((y) => (
                <Chip key={y} on={!!audience.application_cycles?.includes(y)} onClick={() => patch({ application_cycles: toggle(audience.application_cycles, y) })}>
                  {y}
                </Chip>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={!!audience.has_school} onChange={(e) => patch({ has_school: e.target.checked })} />
            Has school
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={!!audience.has_resume} onChange={(e) => patch({ has_resume: e.target.checked })} />
            Has resume
          </label>
          <div className="space-y-1">
            <Label htmlFor="em-active" className="text-xs text-muted-foreground">Active in last N days</Label>
            <Input
              id="em-active"
              type="number"
              min={1}
              max={3650}
              inputMode="numeric"
              value={audience.active_within_days ?? ""}
              onChange={(e) => patch({ active_within_days: e.target.value ? Number(e.target.value) : undefined })}
              className="h-9"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="em-since" className="text-xs text-muted-foreground">Signed up after</Label>
            <Input id="em-since" type="date" value={audience.signed_up_after ?? ""} onChange={(e) => patch({ signed_up_after: e.target.value || undefined })} className="h-9" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
          <Button variant="outline" size="sm" className="gap-1.5" disabled={!ready || busy} onClick={() => previewM.mutate()}>
            <Eye className="h-4 w-4" aria-hidden="true" />
            {previewM.isPending ? "Counting..." : "Count recipients"}
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" disabled={!ready || busy} onClick={() => testM.mutate()}>
            <Mail className="h-4 w-4" aria-hidden="true" />
            {testM.isPending ? "Sending..." : "Send test to me"}
          </Button>
          {preview && (
            <p className="text-sm" role="status">
              <span className="font-semibold tabular-nums">{fmtInt(preview.count)}</span> recipients
              {preview.sample.length > 0 && <span className="text-muted-foreground"> · e.g. {preview.sample.join(", ")}</span>}
            </p>
          )}
        </div>

        {preview && preview.count > 0 && (
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface px-3 py-3">
            <div className="space-y-1">
              <Label htmlFor="em-confirm" className="text-xs">
                Type {preview.count} to confirm
              </Label>
              <Input id="em-confirm" inputMode="numeric" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className="h-9 w-32" />
            </div>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={!ready || busy || !confirmationMatches(typed, preview.count)}
              onClick={() => sendM.mutate()}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {sendM.isPending ? "Sending..." : `Send to ${fmtInt(preview.count)} students`}
            </Button>
            {sendM.isPending && <p className="text-xs text-muted-foreground">Large sends take a while. Keep this tab open.</p>}
          </div>
        )}
      </ReportCard>

      <ReportCard title="History">
        {history.isError ? (
          <ReportError error={history.error} onRetry={() => history.refetch()} />
        ) : !history.data ? (
          <EmptyNote>Loading...</EmptyNote>
        ) : history.data.length === 0 ? (
          <EmptyNote>Nothing sent yet.</EmptyNote>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-1.5 pr-3 font-medium">When</th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">Subject</th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">Audience</th>
                  <th scope="col" className="py-1.5 pr-3 text-right font-medium">Sent / total</th>
                  <th scope="col" className="py-1.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {history.data.map((h) => (
                  <tr key={h.id}>
                    <td className="whitespace-nowrap py-1.5 pr-3 text-xs tabular-nums text-muted-foreground">{fmtDateTime(h.created_at)}</td>
                    <td className="max-w-[16rem] truncate py-1.5 pr-3 font-medium">{h.subject}</td>
                    <td className="max-w-[16rem] truncate py-1.5 pr-3 text-xs text-muted-foreground">
                      {h.is_test && <Badge variant="outline" className="mr-1.5 px-1.5 py-0 text-[10px]">test</Badge>}
                      {audienceSummary(h.audience)}
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">
                      {fmtInt(h.sent_count)} / {fmtInt(h.recipient_count)}
                      {h.failed_count > 0 && <span className="text-destructive"> ({h.failed_count} failed)</span>}
                    </td>
                    <td className="py-1.5">
                      <Badge variant={h.status === "sent" ? "success" : h.status === "sending" ? "outline" : "warning"} className="px-1.5 py-0 text-[10px]">
                        {h.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ReportCard>
    </div>
  );
}
