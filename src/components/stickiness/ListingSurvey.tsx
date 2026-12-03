import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useSetupSheetBlocking } from "@/components/onboarding/useSetupCard";
import { useMyReports, useSaveReport } from "@/lib/stickiness/data";
import {
  SURVEY, SURVEY_PRIVACY, SURVEY_QUESTIONS, answerLabel, nextSurveyQuestion, type SurveyQuestion,
} from "@/lib/stickiness/logic";
import { rememberSurveySkip, surveySkipped } from "@/lib/stickiness/storage";
import { cn } from "@/lib/utils";

/**
 * Two private questions about a place, one at a time, never blocking. Answers go to listing_reports (owner-only; the ClinicalHours
 * team reads them in the admin area). Hidden for signed-out visitors and until the table exists.
 *  - context "listing": below "How to apply" on the listing page, never on the first screen. Students also see their earlier answers
 *    and can change them. It steps aside while the setup card is waiting or up (one prompt at a time).
 *  - context "saved_row": a quiet follow-up on a saved place that is Applied / Accepted / Rejected, or the toast after logging hours.
 * Skip is remembered per place for 30 days. `onDone` fires after an answer is saved or the card is skipped (the toast uses it to close).
 * A failed save keeps every button enabled and offers "Try again".
 */
export function ListingSurvey(props: SurveyProps) {
  // The toast after logging hours renders outside the router, so only the listing page reads the setup sheet's state.
  return props.context === "listing" ? <ListingGate {...props} /> : <SurveyBody {...props} blocked={false} />;
}

interface SurveyProps {
  opportunityId: string;
  placeName: string;
  context: "listing" | "saved_row";
  trackerStatus?: string | null;
  className?: string;
  /** `answered` is true after a saved answer, false after Skip. */
  onDone?: (answered: boolean) => void;
}

function ListingGate(props: SurveyProps) {
  const blocked = useSetupSheetBlocking();
  return <SurveyBody {...props} blocked={blocked} />;
}

function SurveyBody({ opportunityId, placeName, context, trackerStatus, className, onDone, blocked }: SurveyProps & { blocked: boolean }) {
  const { user } = useAuth();
  const { reports, available, isLoading } = useMyReports();
  const save = useSaveReport();
  const [saving, setSaving] = useState(false);
  const [skipped, setSkipped] = useState(() => surveySkipped(opportunityId));
  const [changing, setChanging] = useState<SurveyQuestion | null>(null);
  const [failed, setFailed] = useState<{ q: SurveyQuestion; value: string } | null>(null);
  const inFlight = useRef(false);

  if (!user || !available || isLoading) return null;
  if (blocked) return null;
  const mine = reports[opportunityId] ?? {};
  const asking = changing ?? (skipped ? null : nextSurveyQuestion(mine, context, trackerStatus));
  const answered = SURVEY_QUESTIONS.filter((q) => mine[q]);

  const answer = async (q: SurveyQuestion, value: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setFailed(null);
    const ok = await save(opportunityId, q, value);
    inFlight.current = false;
    setSaving(false);
    if (ok) {
      setChanging(null);
      onDone?.(true);
    } else setFailed({ q, value });
  };

  const skip = () => {
    if (changing) {
      setChanging(null);
      return;
    }
    rememberSurveySkip(opportunityId);
    setSkipped(true);
    onDone?.(false);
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
            <Button type="button" size="sm" variant="ghost" onClick={skip}>
              {changing ? "Cancel" : "Skip"}
            </Button>
          </div>
          {failed && (
            <p role="alert" className="mt-2 text-meta text-destructive">
              We couldn't save that.{" "}
              <button type="button" className="link font-medium" disabled={saving} onClick={() => void answer(failed.q, failed.value)}>
                Try again
              </button>
            </p>
          )}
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
      <p role="status" className="sr-only">
        {!asking && answered.length > 0 ? "Thanks, noted." : ""}
      </p>
    </section>
  );
}
