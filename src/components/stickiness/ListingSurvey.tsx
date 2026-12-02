import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useMyReports, useSaveReport } from "@/lib/stickiness/data";
import {
  SURVEY, SURVEY_PRIVACY, SURVEY_QUESTIONS, answerLabel, nextSurveyQuestion, type SurveyQuestion,
} from "@/lib/stickiness/logic";
import { cn } from "@/lib/utils";

const skipKey = (opp: string) => `clinicalhours:survey-skip:${opp}`;
function wasSkipped(opp: string): boolean {
  try {
    return sessionStorage.getItem(skipKey(opp)) === "1";
  } catch {
    return false;
  }
}

/**
 * Two private questions about a place, one at a time, never blocking. Answers go to listing_reports (owner-only; the ClinicalHours
 * team reads them in the admin area). Hidden for signed-out visitors and until the table exists.
 *  - context "listing": on the listing page. Students also see their earlier answers and can change them.
 *  - context "saved_row": a quiet follow-up on a saved place that is Applied / Accepted / Rejected.
 */
export function ListingSurvey({
  opportunityId,
  placeName,
  context,
  trackerStatus,
  className,
}: {
  opportunityId: string;
  placeName: string;
  context: "listing" | "saved_row";
  trackerStatus?: string | null;
  className?: string;
}) {
  const { user } = useAuth();
  const { reports, available, isLoading } = useMyReports();
  const save = useSaveReport();
  const [saving, setSaving] = useState(false);
  const [skipped, setSkipped] = useState(() => wasSkipped(opportunityId));
  const [changing, setChanging] = useState<SurveyQuestion | null>(null);
  const [failed, setFailed] = useState(false);

  if (!user || !available || isLoading) return null;
  const mine = reports[opportunityId] ?? {};
  const asking = changing ?? (skipped ? null : nextSurveyQuestion(mine, context, trackerStatus));
  const answered = SURVEY_QUESTIONS.filter((q) => mine[q]);

  const answer = async (q: SurveyQuestion, value: string) => {
    setSaving(true);
    setFailed(false);
    const ok = await save(opportunityId, q, value);
    setSaving(false);
    if (ok) setChanging(null);
    else setFailed(true);
  };

  // Follow-up on a saved row stays out of the way: nothing to ask means nothing to show.
  if (context === "saved_row" && !asking) return null;
  if (context === "listing" && !asking && answered.length === 0) return null;

  return (
    <section aria-label={`Quick questions about ${placeName}`} className={cn("rounded-lg border border-border p-4 text-ui", className)}>
      {asking ? (
        <div>
          <p className="font-medium text-foreground" id={`survey-q-${opportunityId}-${asking}`}>
            {SURVEY[asking].prompt}
          </p>
          <div role="group" aria-labelledby={`survey-q-${opportunityId}-${asking}`} className="mt-2 flex flex-wrap gap-2">
            {SURVEY[asking].options.map((o) => (
              <Button
                key={o.value}
                type="button"
                size="sm"
                variant={mine[asking] === o.value ? "default" : "outline"}
                disabled={saving}
                onClick={() => void answer(asking, o.value)}
              >
                {o.label}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                if (changing) setChanging(null);
                else {
                  try {
                    sessionStorage.setItem(skipKey(opportunityId), "1");
                  } catch {
                    /* private mode: just hide it for now */
                  }
                  setSkipped(true);
                }
              }}
            >
              {changing ? "Cancel" : "Skip"}
            </Button>
          </div>
          {failed && <p className="mt-2 text-meta text-destructive">We couldn't save that. Try again.</p>}
        </div>
      ) : (
        <ul className="space-y-1">
          {answered.map((q) => (
            <li key={q} className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-muted-foreground">{SURVEY[q].prompt}</span>
              <span className="font-medium text-foreground">{answerLabel(q, mine[q])}</span>
              <button type="button" className="link text-meta" onClick={() => setChanging(q)}>
                Change<span className="sr-only"> your answer to: {SURVEY[q].prompt}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-meta text-muted-foreground">{SURVEY_PRIVACY}</p>
    </section>
  );
}
