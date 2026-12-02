import { useEffect, useRef, useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { trackFeature, type FeatureName } from "@/lib/tracking";

interface Props {
  prompt: string;
  /** What the student does with the AI's answer, e.g. "Paste the result in the box below." */
  then: string;
  feature: FeatureName;
  /** Move focus to Copy prompt on mount (used when the dialog was opened from "Format with ChatGPT"). */
  focusCopy?: boolean;
}

/** Step 1 of an import: a copyable prompt that makes ChatGPT or Claude reformat messy notes, never rewrite them. */
export function LlmPromptHelper({ prompt, then, feature, focusCopy }: Props) {
  const [copied, setCopied] = useState(false);
  const copyRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusCopy) copyRef.current?.focus();
  }, [focusCopy]);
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
    <section aria-label="Format your notes with ChatGPT or Claude" className="space-y-2 rounded-md border border-border bg-surface-sunken/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-ui font-medium text-foreground">
            <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            Step 1: Messy notes? Let ChatGPT or Claude format them
          </p>
          <p className="mt-0.5 text-meta text-muted-foreground">
            Copy the prompt, paste it into ChatGPT, Claude or Gemini with your notes, then {then.charAt(0).toLowerCase() + then.slice(1)} It changes only the
            layout, never your words.
          </p>
        </div>
        <Button ref={copyRef} type="button" size="sm" variant="outline" onClick={() => void copy()}>
          {copied ? <Check className="mr-1.5 h-3.5 w-3.5" aria-hidden /> : <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden />}
          {copied ? "Copied" : "Copy prompt"}
        </Button>
      </div>
      <Collapsible>
        <CollapsibleTrigger className="text-meta font-medium text-primary hover:underline">See the prompt</CollapsibleTrigger>
        <CollapsibleContent className="pt-2">
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded border border-border bg-background p-2 font-mono text-[11px] leading-snug text-foreground">
            {prompt}
          </pre>
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
