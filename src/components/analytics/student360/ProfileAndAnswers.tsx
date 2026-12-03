import { useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/analytics/CopyButton";
import { createResumeLink, logStudentAccess, type Profile360 } from "@/lib/analytics/student360";
import { groupProfileFields, NOT_SET } from "@/lib/analytics/student360Logic";
import { fmtCentral } from "@/lib/analytics/centralTime";
import { fmtDate, fmtDateTime, humanize } from "@/lib/analytics/format";
import { decodeHeard, heardLabel } from "@/lib/heardAbout";
import { FEEDBACK_KIND_LABEL, type FeedbackKind } from "@/lib/feedback";
import { SURVEY, answerLabel, isSurveyQuestion } from "@/lib/stickiness/logic";
import { Nothing, Section, SubHead } from "./Section";

const when = (iso: unknown) => (iso ? fmtCentral(String(iso), { dateStyle: "medium", timeStyle: "short" }) : "—");
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

function ResumeRow({ p }: { p: Profile360 }) {
  const [busy, setBusy] = useState(false);
  const r = p.resume;
  if (!r) return <p className="text-sm"><span className="text-muted-foreground">Resume: </span>{NOT_SET}</p>;
  const ext = r.path.split(".").pop()?.toUpperCase() ?? "file";
  const open = async () => {
    setBusy(true);
    try {
      const url = await createResumeLink(r.path);
      void logStudentAccess(p.header.id, "open_resume");
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't open the resume.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border bg-surface px-3 py-2 text-sm">
      <FileText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      <span className="font-medium">Resume ({ext}{r.size_bytes ? `, ${Math.max(1, Math.round(r.size_bytes / 1024))} KB` : ""})</span>
      <span className="text-muted-foreground">{r.uploaded_at ? `uploaded ${fmtDate(r.uploaded_at)}` : r.missing ? "file not found in storage" : ""}</span>
      {!r.missing && (
        <Button type="button" size="sm" variant="outline" className="ml-auto h-8 gap-1.5" onClick={open} disabled={busy}>
          {busy ? <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" /> : <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
          Open (link lasts 5 min)
        </Button>
      )}
      <p className="w-full text-xs text-muted-foreground">The original file name is not stored; the file is kept under a random name.</p>
    </div>
  );
}

export function ProfileSection({ p, degraded }: { p: Profile360; degraded: boolean }) {
  const groups = groupProfileFields(p.profile);
  return (
    <Section title="Profile" count={groups.reduce((n, g) => n + g.fields.length, 0)} hint="every field we store" id="profile" defaultOpen={false}>
      <ResumeRow p={p} />
      {degraded && <p className="text-xs text-muted-foreground">Basic view: some columns are missing until the migration is applied.</p>}
      <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
        {groups.map((g) => (
          <div key={g.title} className="min-w-0">
            <SubHead>{g.title}</SubHead>
            <dl className="mt-1 divide-y divide-border">
              {g.fields.map((f) => (
                <div key={f.key} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1 text-sm">
                  <dt className="text-muted-foreground" title={f.key}>{f.label}</dt>
                  <dd className={`min-w-0 break-words text-right ${f.value === NOT_SET ? "text-muted-foreground" : ""}`}>{f.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </Section>
  );
}

/** Who sent it: name, email with copy button, internal/test badge. */
function Who({ p }: { p: Profile360 }) {
  const h = p.header;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span className="font-medium">{h.full_name || "Unnamed student"}</span>
      {h.email && (
        <span className="inline-flex items-center gap-1 text-muted-foreground">{h.email}<CopyButton text={h.email} label={`Copy ${h.email}`} /></span>
      )}
      {h.is_internal && <Badge variant="warning">Internal / test</Badge>}
    </p>
  );
}

export function AnswersSection({ p }: { p: Profile360 }) {
  const heardRaw = s(p.profile.heard_about);
  const heard = decodeHeard(heardRaw);
  const survey = p.survey.filter((r) => isSurveyQuestion(String(r.question)));
  const other = p.survey.filter((r) => !isSurveyQuestion(String(r.question)));
  const total = p.feedback.length + p.survey.length + (heard.key ? 1 : 0) + p.check_requests.length + p.reviews.length + p.questions.length + p.answers.length;
  return (
    <Section title="Feedback and answers" count={total} hint="everything they told us" id="feedback">
      <Who p={p} />
      <div>
        <SubHead>How did you hear about us?</SubHead>
        {heard.key ? (
          <p className="mt-1 text-sm">
            {heardLabel(heard.key)}{heard.detail ? <span>: {heard.detail}</span> : null}
            <span className="ml-2 text-xs text-muted-foreground">{p.profile.heard_about_at ? fmtDateTime(String(p.profile.heard_about_at)) : ""}</span>
          </p>
        ) : (
          <Nothing>Not answered.</Nothing>
        )}
      </div>
      <div>
        <SubHead count={p.feedback.length}>Feedback notes</SubHead>
        {p.feedback.length === 0 ? (
          <Nothing />
        ) : (
          <ul className="mt-1 divide-y divide-border">
            {p.feedback.map((f) => (
              <li key={s(f.id)} className="py-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span className="tabular-nums">{when(f.created_at)}</span>
                  <Badge variant="outline">{FEEDBACK_KIND_LABEL[f.kind as FeedbackKind] ?? s(f.kind)}</Badge>
                  {f.page ? <span className="font-mono">{s(f.page)}</span> : null}
                  {!f.read_at && <Badge variant="soft">Unread</Badge>}
                </div>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{s(f.body)}</p>
              </li>
            ))}
          </ul>
        )}
        {p.feedback.length > 0 && (
          <Link to={`/analytics/feedback?student=${p.header.id}`} className="mt-1 inline-block text-xs font-medium hover:text-brand-soft">Open in the Feedback page</Link>
        )}
      </div>
      <div>
        <SubHead count={p.survey.length}>Listing survey answers</SubHead>
        {p.survey.length === 0 ? (
          <Nothing />
        ) : (
          <ul className="mt-1 divide-y divide-border">
            {[...survey, ...other].map((r) => (
              <li key={s(r.id)} className="py-1.5 text-sm">
                <span className="font-medium">{s(r.place) || "A place"}</span>
                <span className="text-muted-foreground"> · {isSurveyQuestion(String(r.question)) ? SURVEY[r.question as keyof typeof SURVEY].prompt : humanize(s(r.question))}: </span>
                <span>{isSurveyQuestion(String(r.question)) ? answerLabel(r.question as never, String(r.answer)) || s(r.answer) : s(r.answer)}</span>
                {r.note ? <span className="block break-words text-muted-foreground">Note: {s(r.note)}</span> : null}
                <span className="ml-2 text-xs text-muted-foreground">{fmtDate(s(r.created_at))}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <SubHead count={p.check_requests.length}>"Ask us to check" requests</SubHead>
        {p.check_requests.length === 0 ? <Nothing /> : (
          <ul className="mt-1 divide-y divide-border">
            {p.check_requests.map((r) => (
              <li key={s(r.id)} className="flex justify-between gap-3 py-1 text-sm">
                <span className="min-w-0 truncate">{s(r.place) || "A place"}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{fmtDate(s(r.created_at))}{r.handled_at ? " · handled" : " · open"}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <SubHead count={p.reviews.length + p.questions.length + p.answers.length}>Reviews and Q&A they posted</SubHead>
        {p.reviews.length + p.questions.length + p.answers.length === 0 ? <Nothing /> : (
          <ul className="mt-1 divide-y divide-border">
            {p.reviews.map((r) => (
              <li key={s(r.id)} className="py-1.5 text-sm"><span className="font-medium">Review of {s(r.place)}</span> · {s(r.rating)}/5<span className="block whitespace-pre-wrap break-words text-muted-foreground">{s(r.comment)}</span></li>
            ))}
            {p.questions.map((r) => (
              <li key={s(r.id)} className="py-1.5 text-sm"><span className="font-medium">Question about {s(r.place)}:</span> {s(r.title)}<span className="block whitespace-pre-wrap break-words text-muted-foreground">{s(r.body)}</span></li>
            ))}
            {p.answers.map((r) => (
              <li key={s(r.id)} className="py-1.5 text-sm"><span className="font-medium">Answer to “{s(r.question)}”</span><span className="block whitespace-pre-wrap break-words text-muted-foreground">{s(r.body)}</span></li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-xs text-muted-foreground">Contact-form messages are sent by email and not stored in the database, so they can't be listed here.</p>
    </Section>
  );
}
