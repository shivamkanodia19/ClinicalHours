import { toast } from "sonner";
import { surveySkipped } from "@/lib/stickiness/storage";
import { fetchAnsweredFor } from "@/lib/stickiness/data";
import { nextSurveyQuestion } from "@/lib/stickiness/logic";
import { ListingSurvey } from "./ListingSurvey";

/**
 * The "Hours logged" success toast stays for up to 12 seconds (see HourTracker). The survey waits until it has gone, so the
 * two never stack and the question never covers the confirmation of what the student just did.
 */
export const SURVEY_DELAY_MS = 13_000;

let pending: ReturnType<typeof setTimeout> | null = null;
/** Places already asked about in this browser session: "shows once". */
const shown = new Set<string>();

/** Test hook: forget what was shown. */
export function resetShownSurveys(): void {
  shown.clear();
}

/** Drops a survey that is still waiting (the student left the Hours page, or logged again). */
export function cancelHoursSurvey(): void {
  if (pending) clearTimeout(pending);
  pending = null;
}

/**
 * After a student logs hours at a listed place: one quiet, skippable question about it (private, never blocking).
 * It appears once the success toast has gone, as a toast that goes away on its own or as soon as the question is answered
 * or skipped; an answer is confirmed with "Thanks, noted." A skip is remembered per place for 30 days, so it is not offered
 * again. Renders nothing when the student has already answered both questions or the survey table is not there yet.
 */
export function offerSurveyAfterHours(opportunityId: string, placeName: string, delayMs: number = SURVEY_DELAY_MS): void {
  if (surveySkipped(opportunityId)) return;
  cancelHoursSurvey();
  pending = setTimeout(() => {
    pending = null;
    void showSurvey(opportunityId, placeName);
  }, delayMs);
}

/**
 * Decides at the moment of showing, from the server, whether a question is left for this place: a card that renders nothing
 * (already answered, table missing, still loading) would be a toast that never appears. Shown at most once per place per session.
 */
async function showSurvey(opportunityId: string, placeName: string): Promise<void> {
  if (surveySkipped(opportunityId) || shown.has(opportunityId)) return;
  const answered = await fetchAnsweredFor(opportunityId).catch(() => null);
  if (!answered || nextSurveyQuestion(answered, "saved_row", "Accepted") === null) return;
  shown.add(opportunityId);
  const id = `survey-${opportunityId}`;
  toast.custom(
    () => (
      <ListingSurvey
        opportunityId={opportunityId}
        placeName={placeName}
        context="saved_row"
        trackerStatus="Accepted"
        onDone={(answered) => {
          toast.dismiss(id);
          if (answered) toast.success("Thanks, noted.", { duration: 4000 });
        }}
        className="w-[min(22rem,calc(100vw-2rem))] bg-background shadow-lg"
      />
    ),
    { id, duration: 25_000 },
  );
}
