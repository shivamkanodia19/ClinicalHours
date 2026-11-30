/**
 * Static previews of tool screens, filled with sample data (not user data).
 * Used behind the Premium gate. Always aria-hidden: the real tool or a text
 * description carries the content.
 */
import { cn } from "@/lib/utils";

function Frame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none select-none overflow-hidden rounded-lg border border-border bg-surface p-4 sm:p-6",
        className,
      )}
    >
      {children}
    </div>
  );
}

function Line({ w = "w-full", className }: { w?: string; className?: string }) {
  return <div className={cn("h-2 rounded-sm bg-muted", w, className)} />;
}

export function AmcasPreview({ className }: { className?: string }) {
  return (
    <Frame className={className}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-ui font-semibold text-foreground">Emergency department volunteer</p>
        <span className="rounded-sm bg-premium-soft px-1.5 py-0.5 text-meta text-premium">Most Meaningful</span>
      </div>
      <div className="mb-2 flex items-center justify-between">
        <span className="data-label">Activity description</span>
        <span className="text-meta tabular-nums text-muted-foreground">642 / 700</span>
      </div>
      <div className="space-y-2 rounded-md border border-border-strong p-3">
        <Line />
        <Line w="w-11/12" />
        <Line />
        <Line w="w-4/5" />
        <Line w="w-10/12" />
        <Line w="w-2/3" />
      </div>
      <div className="mt-3 flex gap-2 text-meta text-foreground">
        <span className="rounded-md border border-border-strong px-2.5 py-1">Regenerate</span>
        <span className="rounded-md border border-border-strong px-2.5 py-1">Copy</span>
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
];

export function CompetencyPreview({ className }: { className?: string }) {
  return (
    <Frame className={cn("p-0 sm:p-0", className)}>
      <p className="border-b border-border px-4 py-3 text-ui font-semibold text-foreground">Coverage by competency</p>
      <ul className="divide-y divide-border">
        {COMPETENCY_SAMPLE.map(([name, n]) => (
          <li key={name} className="flex items-center justify-between gap-3 px-4 py-2.5 text-ui">
            <span className="truncate text-foreground">{name}</span>
            <span className="flex shrink-0 items-center gap-3">
              <span className="tabular-nums text-foreground">{n}</span>
              <span
                className={`w-14 rounded-sm px-1.5 py-0.5 text-center text-meta ${
                  n >= 3
                    ? "bg-success-soft text-success"
                    : n >= 1
                      ? "bg-warning-soft text-warning"
                      : "bg-destructive-soft text-destructive"
                }`}
              >
                {n >= 3 ? "Strong" : n >= 1 ? "Some" : "Gap"}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

export function SecondaryPreview({ className }: { className?: string }) {
  return (
    <Frame className={className}>
      <p className="inset-text mb-3 text-ui text-muted-foreground">
        "Describe a challenge you have faced and how you overcame it."
      </p>
      <p className="mb-4 text-ui font-medium text-indigo">Adversity / Challenge · Failure / Growth</p>
      <span className="data-label">From your reflections</span>
      <div className="mt-2 divide-y divide-border border-y border-border">
        {[0, 1].map((i) => (
          <div key={i} className="space-y-1.5 py-2.5">
            <Line w="w-1/3" className="bg-border" />
            <Line />
            <Line w="w-5/6" />
          </div>
        ))}
      </div>
      <p className="mt-3 text-meta text-muted-foreground">Suggested outline: 4 steps</p>
    </Frame>
  );
}

const HOURS_SAMPLE = [
  { org: "Community hospital ED", type: "Clinical volunteering", date: "Oct 12", hours: 4 },
  { org: "Family medicine clinic", type: "Shadowing", date: "Oct 9", hours: 6 },
  { org: "Free clinic intake", type: "Clinical volunteering", date: "Oct 5", hours: 3.5 },
  { org: "Hospice companion visits", type: "Clinical volunteering", date: "Sep 28", hours: 2 },
];

/** Sample hours log, drawn as a plain table (spec 6.14). */
export function HourTrackerPreview({ className }: { className?: string }) {
  return (
    <Frame className={cn("p-0 sm:p-0", className)}>
      <div className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3">
        <span className="data-label">Total hours</span>
        <span className="text-h3 font-semibold tabular-nums text-foreground">15.5</span>
      </div>
      <ul className="divide-y divide-border">
        {HOURS_SAMPLE.map((r) => (
          <li key={r.org} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-ui font-medium text-foreground">{r.org}</p>
              <p className="text-meta text-muted-foreground">
                <span className="text-indigo">{r.type}</span> · {r.date}
              </p>
            </div>
            <span className="shrink-0 text-ui tabular-nums text-foreground">{r.hours} h</span>
          </li>
        ))}
      </ul>
    </Frame>
  );
}
