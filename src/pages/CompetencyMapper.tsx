import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { PremiumGate } from "@/components/PremiumGate";
import { ToolLayout, ToolPanel } from "@/components/tools/ToolLayout";
import { CompetencyPreview } from "@/components/tools/ToolPreviews";
import { getTool } from "@/components/tools/tools";
import { competenciesFor, useToolReflections, type ToolReflection } from "@/components/tools/reflections";
import { EmptyState } from "@/components/layout/EmptyState";
import { StatSkeleton } from "@/components/layout/Skeletons";
import { Stat, StatRow } from "@/components/layout/Stat";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { AAMC_COMPETENCIES, ALL_COMPETENCIES } from "@/lib/premium";
import { trackToolUsed } from "@/lib/tracking";
import { cn } from "@/lib/utils";

const TOOL = getTool("competencies")!;
const TOTAL = ALL_COMPETENCIES.length;

/** One competency as a list row: name, reflection count and a status word. Toggles the detail panel. */
function CompetencyRow({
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
  const status =
    count >= 3
      ? { label: "Strong", variant: "success" as const }
      : count >= 1
        ? { label: "Some", variant: "warning" as const }
        : { label: "Gap", variant: "destructive" as const };
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        className={cn(
          "flex w-full items-center gap-4 px-4 py-3 text-left transition-[background-color] duration-150 hover:bg-accent",
          selected && "bg-primary-soft shadow-[inset_2px_0_0_hsl(var(--primary))] hover:bg-primary-soft",
        )}
      >
        <span className="min-w-0 flex-1 break-words text-ui font-medium text-foreground">{name}</span>
        <span className="shrink-0 text-ui tabular-nums text-foreground">
          {count} <span className="text-muted-foreground">reflection{count !== 1 ? "s" : ""}</span>
        </span>
        <Badge variant={status.variant} className="w-16 shrink-0 justify-center text-[0.8125rem] leading-[1.45]">
          {status.label}
        </Badge>
      </button>
    </li>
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
        <StatSkeleton count={3} />
        <Skeleton className="h-72 rounded-lg" />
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
      <StatRow>
        <Stat value={reflections.length} label="Reflections read" />
        <Stat value={<>{strongCount} <span className="text-ui font-normal text-muted-foreground">of {TOTAL}</span></>} label="Strong (3 or more)" />
        <Stat value={gapCount} label="Gaps (none yet)" />
      </StatRow>

      {error && (
        <p role="alert" className="rounded-r-md border-l-4 border-destructive bg-destructive-soft px-4 py-3 text-ui text-destructive">
          We couldn't load your reflections. Refresh the page to try again.
        </p>
      )}

      {reflections.length === 0 && !error ? (
        <EmptyState
          title="No reflections yet"
          description="Log a session in the hours tracker and write a few lines about it. Your coverage of the 17 competencies shows up here."
          action={
            <Button asChild>
              <Link to="/hours">Open the hours tracker</Link>
            </Button>
          }
        />
      ) : (
        <ToolPanel
          title="Coverage by competency"
          description="Pick a competency to see the reflections that show it. Matching is based on the words in your reflections."
          bodyClassName="p-0 sm:p-0"
        >
          <div className="divide-y divide-border">
            {[
              { title: "Professional", items: AAMC_COMPETENCIES.professional },
              { title: "Science", items: AAMC_COMPETENCIES.science },
              { title: "Thinking and reasoning", items: AAMC_COMPETENCIES.thinking },
            ].map((group) => (
              <div key={group.title}>
                <h3 className="bg-surface-sunken px-4 py-2 font-sans text-meta font-semibold text-muted-foreground">
                  {group.title}
                </h3>
                <ul className="divide-y divide-border border-t border-border">
                  {group.items.map((comp) => (
                    <CompetencyRow
                      key={comp.id}
                      name={comp.name}
                      count={counts.get(comp.name) || 0}
                      selected={selected === comp.name}
                      onClick={() => setSelected(selected === comp.name ? null : comp.name)}
                    />
                  ))}
                </ul>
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
              className="px-0"
              title="None of your reflections show this yet"
              description={`Think of a shift where you showed ${selected.toLowerCase()} and write about it next time you log hours.`}
              action={
                <Button variant="outline" asChild>
                  <Link to="/hours">Log hours</Link>
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {selectedReflections.map((r) => (
                <li key={r.id} className="py-3">
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-meta text-muted-foreground">
                    <span className="font-semibold text-foreground">{r.organization || "Activity"}</span>
                    {formatDate(r.date) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatDate(r.date)}</span>
                      </>
                    )}
                  </div>
                  <p className="text-ui text-foreground">{r.excerpt}</p>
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
    description="See which of the 17 AAMC competencies your reflections already show, and which ones you haven't written about yet."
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
      highlights={["Coverage for all 17 competencies", "The ones you haven't written about", "Your reflections grouped by competency"]}
      showPreview
      previewContent={<CompetencyPreview />}
    >
      <CompetencyMapperContent />
    </PremiumGate>
  </ToolLayout>
);

export default CompetencyMapper;
