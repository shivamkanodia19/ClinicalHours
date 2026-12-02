import { useEffect, useRef, useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { trackFeature, type FeatureName } from "@/lib/tracking";

interface Props {
  prompt: string;
  /** What the student does with the AI's answer, e.g. "paste the answer in the box and press Preview". */
  then: string;
  feature: FeatureName;
  /** Move focus to Copy prompt on mount (used when the dialog was opened from "Format with ChatGPT"). */
  focusCopy?: boolean;
  /** Heading line. Defaults to the plain "can't read this" wording. */
  title?: string;
  /** Called after the prompt is copied (for import_prompt_copied tracking). */
  onCopied?: () => void;
}

/** A copyable prompt that makes ChatGPT or Claude reformat messy notes, never rewrite them. Two plain steps. */
export function LlmPromptHelper({ prompt, then, feature, focusCopy, title = "Notes too messy? Let ChatGPT or Claude tidy them.", onCopied }: Props) {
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
      onCopied?.();
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section aria-label="Tidy your notes with ChatGPT or Claude" className="space-y-2 rounded-md border border-border bg-surface-sunken/50 p-3">
      <p className="flex items-center gap-2 text-ui font-medium text-foreground">
        <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        {title}
      </p>
      <ol className="list-inside list-decimal space-y-1.5 text-meta text-muted-foreground">
        <li>
          <span className="mr-2 text-foreground">Copy this prompt.</span>
          <Button ref={copyRef} type="button" size="sm" variant="outline" className="h-7 px-2.5 align-middle" onClick={() => void copy()}>
            {copied ? <Check className="mr-1.5 h-3.5 w-3.5" aria-hidden /> : <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden />}
            {copied ? "Copied" : "Copy prompt"}
          </Button>
        </li>
        <li>
          <span className="text-foreground">Paste it into ChatGPT or Claude with your notes, then {then}.</span> It only changes the layout, never your words.
        </li>
      </ol>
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
