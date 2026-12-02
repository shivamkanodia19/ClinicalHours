import { useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { trackFeature, type FeatureName } from "@/lib/tracking";

interface Props {
  prompt: string;
  /** What the student does with the AI's answer, e.g. "Paste the result in the box above." */
  then: string;
  feature: FeatureName;
}

/** "Messy notes? Let ChatGPT format them": a copyable prompt that only reformats, never rewrites. */
export function LlmPromptHelper({ prompt, then, feature }: Props) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      trackFeature(feature, "llm_prompt_copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Collapsible className="rounded-md border border-border bg-surface-sunken/50">
      <CollapsibleTrigger className="flex w-full items-center gap-2 px-3 py-2 text-left text-ui font-medium">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden />
        Messy notes? Let ChatGPT or Claude format them first
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2 px-3 pb-3 text-meta text-muted-foreground">
        <ol className="list-decimal space-y-1 pl-5">
          <li>Copy the prompt below.</li>
          <li>Paste it into ChatGPT, Claude or Gemini, then paste your notes where it says.</li>
          <li>{then}</li>
        </ol>
        <p>The prompt tells the AI to change only the layout, never your words. Skim the preview before you import.</p>
        <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded border border-border bg-background p-2 font-mono text-[11px] leading-snug text-foreground">
          {prompt}
        </pre>
        <Button type="button" size="sm" variant="outline" onClick={() => void copy()}>
          {copied ? <Check className="mr-1.5 h-3.5 w-3.5" aria-hidden /> : <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden />}
          {copied ? "Copied" : "Copy prompt"}
        </Button>
      </CollapsibleContent>
    </Collapsible>
  );
}
