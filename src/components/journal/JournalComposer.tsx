import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Lightbulb, Shuffle } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { trackFeature } from "@/lib/tracking";
import { overLimitBy } from "@/lib/journal/types";
import { todayISO } from "@/lib/journal/dates";
import { usePath } from "@/components/profile/usePath";
import { promptIndexForDay, reflectionPrompts } from "@/lib/journal/prompts";
import { EntryForm } from "./EntryForm";
import { inputFromShift } from "./startFromShift";
import { emptyInput, useJournalMutations, type JournalInput, type SiteOption } from "./useJournal";

const draftKey = (userId: string) => `clinicalhours:journal-draft:${userId}`;

function loadDraft(userId: string): JournalInput | null {
  try {
    const raw = localStorage.getItem(draftKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<JournalInput>;
    return { ...emptyInput(todayISO()), ...parsed, tags: Array.isArray(parsed.tags) ? parsed.tags : [] };
  } catch {
    return null;
  }
}

function saveDraft(userId: string, value: JournalInput | null) {
  try {
    if (value) localStorage.setItem(draftKey(userId), JSON.stringify(value));
    else localStorage.removeItem(draftKey(userId));
  } catch {
    /* storage unavailable: drafts are a convenience only */
  }
}

const isBlank = (v: JournalInput) => !v.body.trim() && !v.title.trim();

/** /journal?site=<name>&date=YYYY-MM-DD&opp=<id> (from "Hours logged. Write down what you saw?") starts a new entry for that place and day. */
function prefillFromSearch(params: URLSearchParams): JournalInput | null {
  const site = params.get("site")?.trim().slice(0, 150) || null;
  const date = params.get("date");
  const validDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  if (!site && !validDate) return null;
  return { ...emptyInput(validDate ?? todayISO()), experience_label: site, opportunity_id: params.get("opp") || null };
}

export interface StartFromShift {
  /** Changes on every request so the same shift can be asked for twice. */
  key: number;
  site: string | null;
  date: string;
  /** The shift's hours, carried into the entry so "Start from a shift" does not drop them. */
  hours?: number | null;
}

interface JournalComposerProps {
  userId: string;
  sites: SiteOption[];
  meaningfulCount: number;
  /** "Start from a shift you logged": fills in that shift's place and date and moves focus to the text box. */
  startFrom?: StartFromShift | null;
}

/** Fast entry composer with a rotating reflection prompt and an autosaved local draft. */
export function JournalComposer({ userId, sites, meaningfulCount, startFrom }: JournalComposerProps) {
  const { create } = useJournalMutations();
  const [searchParams] = useSearchParams();
  // A half-written draft wins over the prefill, so nothing the student typed is replaced.
  const [value, setValue] = useState<JournalInput>(() => {
    const draft = loadDraft(userId);
    return draft && !isBlank(draft) ? draft : prefillFromSearch(searchParams) ?? draft ?? emptyInput(todayISO());
  });
  const [restored] = useState(() => !!loadDraft(userId));
  const path = usePath();
  const prompts = useMemo(() => reflectionPrompts(path), [path]);
  const [promptIdx, setPromptIdx] = useState(() => promptIndexForDay());
  const timer = useRef<number | undefined>(undefined);
  const prompt = prompts[promptIdx % prompts.length];

  // Autosave the draft (debounced).
  useEffect(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => saveDraft(userId, isBlank(value) ? null : value), 400);
    return () => window.clearTimeout(timer.current);
  }, [value, userId]);

  const patch = useCallback((p: Partial<JournalInput>) => setValue((v) => ({ ...v, ...p })), []);

  const lastStart = useRef<number | null>(null);
  useEffect(() => {
    if (!startFrom || lastStart.current === startFrom.key) return;
    lastStart.current = startFrom.key;
    patch(inputFromShift(startFrom, sites));
  }, [startFrom, sites, patch]);

  const submit = useCallback(() => {
    if (!value.body.trim() || create.isPending || overLimitBy(value.body, value.is_most_meaningful) > 0) return;
    const input = value;
    // Keep the text and the saved draft until the insert is confirmed; a failure leaves them intact.
    create.mutate(
      { input },
      {
        onSuccess: () => {
          saveDraft(userId, null);
          setValue({ ...emptyInput(todayISO()), experience_label: input.experience_label, opportunity_id: input.opportunity_id, tracker_item_id: input.tracker_item_id });
        },
      },
    );
  }, [value, create, userId]);

  const insertPrompt = () => {
    patch({ body: value.body.trim() ? `${value.body.trimEnd()}\n\n${prompt.text}\n` : `${prompt.text}\n` });
    trackFeature("journal", "prompt_used", { prompt_id: prompt.id });
  };

  return (
    <section aria-labelledby="journal-new" className="rounded-lg border border-border bg-surface p-3 md:p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 id="journal-new" className="text-base font-semibold">
          Write an entry
        </h2>
        {restored && !isBlank(value) && <span className="text-meta text-muted-foreground">Draft restored</span>}
      </div>
      <EntryForm
        value={value}
        onChange={patch}
        sites={sites}
        meaningfulOthers={meaningfulCount}
        onSubmitShortcut={submit}
        compact
        focusSignal={startFrom?.key}
        aboveBody={
          <div className="mb-1.5 flex items-start gap-2 text-sm text-muted-foreground">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <p className="min-w-0 flex-1">{prompt.text}</p>
            <button type="button" onClick={insertPrompt} className="shrink-0 text-meta font-medium text-primary hover:underline">
              Insert prompt
            </button>
            <button
              type="button"
              onClick={() => setPromptIdx((i) => (i + 1) % prompts.length)}
              className="shrink-0 text-muted-foreground hover:text-foreground"
              aria-label="Show another prompt"
            >
              <Shuffle className="h-4 w-4" aria-hidden />
            </button>
          </div>
        }
        actions={
          <>
            {!isBlank(value) && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setValue(emptyInput(todayISO()))}>
                Clear
              </Button>
            )}
            <Button type="button" size="sm" onClick={submit} disabled={!value.body.trim() || create.isPending || overLimitBy(value.body, value.is_most_meaningful) > 0}>
              Save entry
            </Button>
          </>
        }
      />
    </section>
  );
}
