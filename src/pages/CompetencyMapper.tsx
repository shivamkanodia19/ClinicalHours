import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, BookOpen, CheckCircle2, Clock, Target, X } from "lucide-react";
import { PremiumGate } from "@/components/PremiumGate";
import { ToolLayout, ToolPanel, ToolStat } from "@/components/tools/ToolLayout";
import { CompetencyPreview } from "@/components/tools/ToolPreviews";
import { getTool } from "@/components/tools/tools";
import { competenciesFor, useToolReflections, type ToolReflection } from "@/components/tools/reflections";
import { EmptyState } from "@/components/layout/EmptyState";
import { StatSkeleton } from "@/components/layout/Skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { AAMC_COMPETENCIES, ALL_COMPETENCIES } from "@/lib/premium";
import { trackToolUsed } from "@/lib/tracking";
import { cn } from "@/lib/utils";

const TOOL = getTool("competencies")!;
const TOTAL = ALL_COMPETENCIES.length;

function CompetencyCell({
  name,
  count,
  selected,
  onClick,
}: {
  name: string;
  count: number;
  selected: boolean;
  onClick: () => void;
}) {
  const tone =
    count >= 3
      ? "border-success/30 bg-success/10"
      : count >= 1
        ? "border-warning/25 bg-warning/10"
        : "border-destructive/25 bg-destructive/[0.07]";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "rounded-xl border p-3 text-left transition-colors duration-200 hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        tone,
        selected && "ring-2 ring-ring",
      )}
    >
      <p className="break-words text-xs font-medium text-foreground/90">{name}</p>
      <p className="mt-1 font-display text-xl font-semibold tabular-nums text-foreground">{count}</p>
      <p className="text-[11px] text-muted-foreground">reflection{count !== 1 ? "s" : ""}</p>
    </button>
  );
}

function formatDate(d: string | null) {
  if (!d) return null;
  const date = new Date(d.length === 10 ? `${d}T00:00:00` : d);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

const CompetencyMapperContent = () => {
  const { reflections, loading, error } = useToolReflections();
  const [selected, setSelected] = useState<string | null>(null);
  const tracked = useRef(false);

  const tagged = useMemo(
    () => reflections.map((r) => ({ reflection: r, tags: competenciesFor(r) })),
    [reflections],
  );

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    ALL_COMPETENCIES.forEach((c) => map.set(c.name, 0));
    tagged.forEach(({ tags }) => tags.forEach((t) => map.set(t, (map.get(t) || 0) + 1)));
    return map;
  }, [tagged]);

  useEffect(() => {
    if (!loading && reflections.length > 0 && !tracked.current) {
      tracked.current = true;
      trackToolUsed("competencies", "view_coverage", { reflections: reflections.length });
    }
  }, [loading, reflections.length]);

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <StatSkeleton count={3} className="grid-cols-1 sm:grid-cols-3 lg:grid-cols-3" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }

  const strongCount = ALL_COMPETENCIES.filter((c) => (counts.get(c.name) || 0) >= 3).length;
  const gapCount = ALL_COMPETENCIES.filter((c) => (counts.get(c.name) || 0) === 0).length;
  const selectedReflections: ToolReflection[] = selected
    ? tagged.filter((t) => t.tags.includes(selected)).map((t) => t.reflection)
    : [];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <ToolStat icon={BookOpen} label="Reflections analyzed" value={reflections.length} />
        <ToolStat icon={CheckCircle2} label="Strong competencies (3+)" value={`${strongCount} / ${TOTAL}`} tone="success" />
        <ToolStat icon={AlertTriangle} label="Gaps (no reflections)" value={gapCount} tone={gapCount > 0 ? "warning" : "default"} />
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          We couldn't load your reflections. Refresh the page to try again.
        </p>
      )}

      {reflections.length === 0 && !error ? (
        <EmptyState
          icon={Clock}
          title="No reflections yet"
          description="Log a session in the hours tracker and add a short reflection. Your coverage across all 17 competencies will appear here."
          action={
            <Button asChild>
              <Link to="/hours">Open the hours tracker</Link>
            </Button>
          }
        />
      ) : (
        <ToolPanel
          title="Coverage by competency"
          description="Select a competency to see the reflections that show it. Matching uses your reflection text."
          icon={Target}
        >
          <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-success/40 bg-success/20" aria-hidden="true" /> 3+ reflections
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-warning/40 bg-warning/20" aria-hidden="true" /> 1–2 reflections
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-destructive/40 bg-destructive/15" aria-hidden="true" /> Gap
            </span>
          </div>

          <div className="space-y-7">
            {[
              { title: "Professional", items: AAMC_COMPETENCIES.professional },
              { title: "Science", items: AAMC_COMPETENCIES.science },
              { title: "Thinking and reasoning", items: AAMC_COMPETENCIES.thinking },
            ].map((group) => (
              <div key={group.title}>
                <h3 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">{group.title}</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {group.items.map((comp) => (
                    <CompetencyCell
                      key={comp.id}
                      name={comp.name}
                      count={counts.get(comp.name) || 0}
                      selected={selected === comp.name}
                      onClick={() => setSelected(selected === comp.name ? null : comp.name)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </ToolPanel>
      )}

      {selected && (
        <ToolPanel
          title={selected}
          description={`${selectedReflections.length} matching reflection${selectedReflections.length === 1 ? "" : "s"}`}
          action={
            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Close" onClick={() => setSelected(null)}>
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          }
        >
          {selectedReflections.length === 0 ? (
            <EmptyState
              variant="plain"
              size="sm"
              icon={AlertTriangle}
              title="No reflections show this yet"
              description={`Think about experiences that demonstrate ${selected.toLowerCase()}, and write about them next time you log hours.`}
              action={
                <Button variant="outline" asChild>
                  <Link to="/hours">Log hours</Link>
                </Button>
              }
            />
          ) : (
            <ul className="space-y-3">
              {selectedReflections.map((r) => (
                <li key={r.id} className="rounded-xl border border-border bg-surface-raised p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground/90">{r.organization || "Activity"}</span>
                    {formatDate(r.date) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatDate(r.date)}</span>
                      </>
                    )}
                  </div>
                  <p className="text-sm text-foreground">{r.excerpt}</p>
                </li>
              ))}
            </ul>
          )}
        </ToolPanel>
      )}
    </div>
  );
};

const CompetencyMapper = () => (
  <ToolLayout
    title={TOOL.name}
    icon={TOOL.icon}
    tier={TOOL.tier}
    description="See how your reflections cover the 17 AAMC premed competencies, and where the gaps are."
    seo={{
      title: "AAMC premed competency tracker",
      description:
        "Map your clinical reflections onto the 17 AAMC core competencies for entering medical students and find the gaps before you apply.",
      path: "/competencies",
    }}
  >
    <PremiumGate
      featureName={TOOL.name}
      description="See your coverage of the 17 AAMC competencies, built from the reflections you write as you log hours."
      highlights={["Coverage grid for all 17 competencies", "Gap analysis", "Reflections grouped by competency"]}
      showPreview
      previewContent={<CompetencyPreview />}
    >
      <CompetencyMapperContent />
    </PremiumGate>
  </ToolLayout>
);

export default CompetencyMapper;
