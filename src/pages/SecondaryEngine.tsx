import { useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Clock, Lightbulb, RotateCcw, Search, Tag } from "lucide-react";
import { PremiumGate } from "@/components/PremiumGate";
import { ToolLayout, ToolPanel } from "@/components/tools/ToolLayout";
import { SecondaryPreview } from "@/components/tools/ToolPreviews";
import { getTool } from "@/components/tools/tools";
import {
  ARCHETYPE_OUTLINES,
  classifyPrompt,
  matchReflections,
  useToolReflections,
  type ToolReflection,
} from "@/components/tools/reflections";
import { EmptyState } from "@/components/layout/EmptyState";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { SECONDARY_ARCHETYPES } from "@/lib/premium";
import { trackToolUsed } from "@/lib/tracking";

const TOOL = getTool("secondaries")!;

type Archetype = (typeof SECONDARY_ARCHETYPES)[number];

interface AnalysisResult {
  prompt: string;
  archetypes: Archetype[];
  matches: Array<{ reflection: ToolReflection; score: number }>;
}

function formatDate(d: string | null) {
  if (!d) return null;
  const date = new Date(d.length === 10 ? `${d}T00:00:00` : d);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

const SecondaryEngineContent = () => {
  const { reflections, loading } = useToolReflections();
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);

  function analyze(text = prompt) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const archetypes = classifyPrompt(trimmed);
    const matches = matchReflections(
      trimmed,
      archetypes.map((a) => a.id),
      reflections,
    );
    setResult({ prompt: trimmed, archetypes, matches });
    trackToolUsed("secondaries", "analyze", {
      archetypes: archetypes.map((a) => a.id),
      matches: matches.length,
    });
  }

  const primary = result?.archetypes[0];

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="space-y-6 lg:col-span-2">
        <ToolPanel title="Secondary prompt" icon={Search}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              analyze();
            }}
          >
            <Label htmlFor="secondary-prompt" className="sr-only">
              Paste a secondary essay prompt
            </Label>
            <Textarea
              id="secondary-prompt"
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder='e.g. "Describe a meaningful clinical experience and what it taught you about patient care."'
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {loading
                  ? "Loading your reflections…"
                  : `Searches ${reflections.length} reflection${reflections.length === 1 ? "" : "s"} from your hours tracker.`}
              </p>
              <Button type="submit" disabled={loading || !prompt.trim()} className="gap-1.5">
                <Search className="h-4 w-4" aria-hidden="true" /> Analyze prompt
              </Button>
            </div>
          </form>
        </ToolPanel>

        <ToolPanel title="Common archetypes" description="Start from a typical prompt." icon={Tag}>
          <div className="flex flex-wrap gap-2">
            {SECONDARY_ARCHETYPES.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  setPrompt(a.prompt);
                  analyze(a.prompt);
                }}
                disabled={loading}
                className="rounded-full border border-border-strong bg-surface px-3 py-1.5 text-xs text-foreground transition-colors duration-200 hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                {a.name}
              </button>
            ))}
          </div>
        </ToolPanel>
      </div>

      <div className="space-y-6 lg:col-span-3" aria-live="polite">
        {!result ? (
          <EmptyState
            icon={Lightbulb}
            title="Paste a prompt to get started"
            description="You'll see which archetype it fits, which of your own reflections you could build on, and a suggested structure."
            action={
              <Button variant="outline" asChild>
                <Link to="/hours">Add reflections in the hours tracker</Link>
              </Button>
            }
          />
        ) : (
          <>
            <ToolPanel
              title="Prompt type"
              icon={Tag}
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    setResult(null);
                    setPrompt("");
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> New prompt
                </Button>
              }
            >
              <p className="mb-3 text-sm italic text-muted-foreground">"{result.prompt}"</p>
              {result.archetypes.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {result.archetypes.map((a) => (
                    <span
                      key={a.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-indigo/25 bg-indigo/10 px-3 py-1 text-sm text-indigo"
                    >
                      <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                      {a.name}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  This prompt doesn't match a common archetype. Pick the closest one from the list to see a suggested structure.
                </p>
              )}
            </ToolPanel>

            <ToolPanel
              title="Stories from your reflections"
              description="Ranked by how many prompt themes they mention."
              icon={BookOpen}
            >
              {reflections.length === 0 ? (
                <EmptyState
                  variant="plain"
                  size="sm"
                  icon={Clock}
                  title="No reflections to search yet"
                  description="Reflections you add when logging hours show up here as material for your essays."
                  action={
                    <Button asChild>
                      <Link to="/hours">Open the hours tracker</Link>
                    </Button>
                  }
                />
              ) : result.matches.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  None of your {reflections.length} reflections mention this prompt's themes. Try a different archetype, or
                  write about a related experience next time you log hours.
                </p>
              ) : (
                <ul className="space-y-3">
                  {result.matches.map(({ reflection: r }, i) => (
                    <li
                      key={r.id}
                      className={i === 0 ? "rounded-xl border border-success/25 bg-success/[0.06] p-4" : "rounded-xl border border-border bg-surface-raised p-4"}
                    >
                      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground/90">{r.organization || "Activity"}</span>
                        {formatDate(r.date) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{formatDate(r.date)}</span>
                          </>
                        )}
                        {i === 0 && <span className="font-medium text-success">Best match</span>}
                      </div>
                      <p className="text-sm text-foreground">{r.excerpt}</p>
                    </li>
                  ))}
                </ul>
              )}
            </ToolPanel>

            {primary && (
              <ToolPanel title={`Suggested structure: ${primary.name}`} icon={Lightbulb}>
                <ol className="space-y-3">
                  {ARCHETYPE_OUTLINES[primary.id].map((step, i) => (
                    <li key={step} className="flex gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-primary/10 text-xs font-medium tabular-nums text-brand-soft">
                        {i + 1}
                      </span>
                      <p className="pt-0.5 text-sm text-foreground">{step}</p>
                    </li>
                  ))}
                </ol>
              </ToolPanel>
            )}
          </>
        )}
      </div>
    </div>
  );
};

const SecondaryEngine = () => (
  <ToolLayout
    title={TOOL.name}
    icon={TOOL.icon}
    tier={TOOL.tier}
    description="Identify what a secondary prompt is really asking, find stories in your own reflections and get a structure to write from."
    seo={{
      title: "Medical school secondary essay coach",
      description:
        "Classify medical school secondary prompts into common archetypes, find matching stories in your clinical reflections and get a suggested essay structure.",
      path: "/secondaries",
    }}
  >
    <PremiumGate
      featureName={TOOL.name}
      description="Reuse your strongest stories across secondary applications."
      highlights={["Classifies 12 common prompt archetypes", "Finds matching stories in your reflections", "Suggested essay structure"]}
      showPreview
      previewContent={<SecondaryPreview />}
    >
      <SecondaryEngineContent />
    </PremiumGate>
  </ToolLayout>
);

export default SecondaryEngine;
