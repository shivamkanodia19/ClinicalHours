import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDisplayDate, todayISO } from "@/lib/journal/dates";
import { usePath } from "@/components/profile/usePath";
import { applicationSystem } from "@/lib/path";
import { emptyInput, useJournalMutations, useJournalSummary, useJournalUser } from "./useJournal";

/** Dashboard widget: one-line capture plus entry count and last entry date. No props. */
export function JournalQuickCard() {
  const { userId, isGuest } = useJournalUser();
  const { create } = useJournalMutations();
  const [text, setText] = useState("");
  const sys = applicationSystem(usePath());

  const summary = useJournalSummary();

  if (isGuest) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2.5 text-sm">
        <span className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-muted-foreground" aria-hidden />
          {sys.named ? `Keep a clinical journal for your ${sys.name} entries.` : "Keep a clinical journal of what you see and learn."}
        </span>
        <Link to="/auth" className="shrink-0 font-medium text-primary hover:underline">
          Sign in
        </Link>
      </div>
    );
  }

  const save = () => {
    const body = text.trim();
    if (!body || create.isPending) return;
    // Clear the field only once the insert succeeds so a failed save never loses the text.
    create.mutate({ input: { ...emptyInput(todayISO()), body } }, { onSuccess: () => setText((cur) => (cur.trim() === body ? "" : cur)) });
  };

  const count = summary.data?.count;
  const last = summary.data?.last;

  return (
    <section aria-labelledby="journal-quick" className="rounded-lg border border-border bg-surface p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id="journal-quick" className="flex items-center gap-2 text-sm font-semibold">
          <BookOpen className="h-4 w-4 text-muted-foreground" aria-hidden />
          Journal
        </h2>
        <Link to="/journal" className="inline-flex items-center gap-1 text-meta text-primary hover:underline">
          {count != null ? (
            <span className="tabular-nums">
              {count} {count === 1 ? "entry" : "entries"}
              {last ? `, last ${formatDisplayDate(last)}` : ""}
            </span>
          ) : (
            "Open"
          )}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="What happened today?"
          aria-label="What happened today?"
          className="h-9"
          maxLength={2000}
        />
        <Button type="submit" size="sm" disabled={!text.trim() || create.isPending}>
          Save
        </Button>
      </form>
    </section>
  );
}

export default JournalQuickCard;
