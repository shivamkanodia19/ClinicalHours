/**
 * Static, illustrative previews of tool UIs (sample data, not user data).
 * Used behind the Premium blur and on marketing pages. Always aria-hidden: they
 * are decoration; the real tool or a text description carries the content.
 */
import { BookOpen, Calendar, Clock, Copy, Download, FileText, Lightbulb, Sparkles, Tag, Target } from "lucide-react";
import { cn } from "@/lib/utils";

function Frame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none select-none overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-elev-md sm:p-5",
        className,
      )}
    >
      {children}
    </div>
  );
}

function Line({ w = "w-full", className }: { w?: string; className?: string }) {
  return <div className={cn("h-2 rounded-full bg-muted-foreground/20", w, className)} />;
}

export function AmcasPreview({ className }: { className?: string }) {
  return (
    <Frame className={className}>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <FileText className="h-4 w-4 text-brand-soft" />
          Emergency Department Volunteer
        </div>
        <span className="rounded-full border border-premium/30 bg-premium/10 px-2 py-0.5 text-[10px] text-premium">
          Most Meaningful
        </span>
      </div>
      <div className="mb-2 flex items-center justify-between text-[11px] text-muted-foreground">
        <span>Activity description</span>
        <span className="tabular-nums">642 / 700</span>
      </div>
      <div className="space-y-2 rounded-xl border border-border bg-surface-raised p-3">
        <Line />
        <Line w="w-11/12" />
        <Line w="w-full" />
        <Line w="w-4/5" />
        <Line w="w-10/12" />
        <Line w="w-2/3" />
      </div>
      <div className="mt-3 flex gap-2">
        <span className="inline-flex items-center gap-1 rounded-lg border border-border-strong px-2.5 py-1 text-[11px] text-foreground">
          <Sparkles className="h-3 w-3 text-brand-soft" /> Regenerate
        </span>
        <span className="inline-flex items-center gap-1 rounded-lg border border-border-strong px-2.5 py-1 text-[11px] text-foreground">
          <Copy className="h-3 w-3" /> Copy
        </span>
      </div>
    </Frame>
  );
}

const COMPETENCY_SAMPLE: Array<[string, number]> = [
  ["Empathy and Compassion", 5],
  ["Teamwork and Collaboration", 4],
  ["Oral Communication", 3],
  ["Service Orientation", 2],
  ["Resilience and Adaptability", 1],
  ["Ethical Responsibility", 0],
  ["Understanding Others", 2],
  ["Reliability and Dependability", 3],
];

export function CompetencyPreview({ className }: { className?: string }) {
  return (
    <Frame className={className}>
      <div className="mb-3 flex items-center gap-2 text-sm font-medium text-foreground">
        <Target className="h-4 w-4 text-brand-soft" />
        Competency coverage
      </div>
      <div className="grid grid-cols-2 gap-2">
        {COMPETENCY_SAMPLE.map(([name, n]) => (
          <div
            key={name}
            className={cn(
              "rounded-lg border p-2.5",
              n >= 3
                ? "border-success/30 bg-success/10"
                : n >= 1
                  ? "border-warning/25 bg-warning/10"
                  : "border-destructive/25 bg-destructive/10",
            )}
          >
            <p className="truncate text-[10px] text-muted-foreground">{name}</p>
            <p className="font-display text-base font-semibold tabular-nums text-foreground">{n}</p>
          </div>
        ))}
      </div>
    </Frame>
  );
}

export function SecondaryPreview({ className }: { className?: string }) {
  return (
    <Frame className={className}>
      <div className="mb-3 rounded-xl border border-border bg-surface-raised p-3 text-[11px] italic text-muted-foreground">
        "Describe a challenge you have faced and how you overcame it."
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full border border-indigo/25 bg-indigo/10 px-2 py-0.5 text-[10px] text-indigo">
          <Tag className="h-3 w-3" /> Adversity / Challenge
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-indigo/25 bg-indigo/10 px-2 py-0.5 text-[10px] text-indigo">
          <Tag className="h-3 w-3" /> Failure / Growth
        </span>
      </div>
      <div className="mb-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <BookOpen className="h-3 w-3" /> From your reflections
      </div>
      <div className="space-y-2">
        {[0, 1].map((i) => (
          <div key={i} className="space-y-1.5 rounded-lg border border-border p-2.5">
            <Line w="w-1/3" className="bg-primary/30" />
            <Line />
            <Line w="w-5/6" />
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Lightbulb className="h-3 w-3" /> Suggested outline
      </div>
    </Frame>
  );
}

const HOURS_SAMPLE = [
  { org: "Community hospital ED", type: "Clinical volunteering", date: "Oct 12", hours: 4 },
  { org: "Family medicine clinic", type: "Shadowing", date: "Oct 9", hours: 6 },
  { org: "Free clinic intake", type: "Clinical volunteering", date: "Oct 5", hours: 3.5 },
  { org: "Hospice companion visits", type: "Clinical volunteering", date: "Sep 28", hours: 2 },
];

export function HourTrackerPreview({ className }: { className?: string }) {
  return (
    <Frame className={cn("p-0 sm:p-0", className)}>
      <div className="flex items-center gap-1.5 border-b border-border px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/25" />
        <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/25" />
        <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/25" />
        <span className="ml-3 text-[11px] text-muted-foreground">clinicalhours.org/hours · sample data</span>
      </div>
      <div className="p-4 sm:p-5">
        <div className="mb-4 grid grid-cols-2 gap-2.5">
          {[
            { icon: Clock, label: "Total hours", value: "15.5" },
            { icon: Calendar, label: "Sessions logged", value: "4" },
          ].map((s) => (
            <div key={s.label} className="flex items-center gap-2.5 rounded-xl border border-border bg-surface-raised p-3">
              <s.icon className="h-4 w-4 text-brand-soft" />
              <div>
                <p className="font-display text-lg font-semibold tabular-nums text-foreground">{s.value}</p>
                <p className="text-[10px] text-muted-foreground">{s.label}</p>
              </div>
            </div>
          ))}
        </div>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {HOURS_SAMPLE.map((r) => (
            <li key={r.org} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-foreground">{r.org}</p>
                <p className="text-[10px] text-muted-foreground">
                  {r.type} · {r.date}
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[10px] tabular-nums text-brand-soft">
                {r.hours}h
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground">
          <Download className="h-3 w-3" /> Export · AMCAS summary or CSV
        </div>
      </div>
    </Frame>
  );
}
