import { toast } from "sonner";
import { surveySkipped } from "@/lib/stickiness/storage";
import { ListingSurvey } from "./ListingSurvey";

/**
 * After a student logs hours at a listed place: one quiet, skippable question about it (private, never blocking).
 * Shown as a toast that goes away on its own, or as soon as the question is answered or skipped. A skip is remembered per place for
 * 30 days, so it is not offered again. Renders nothing when the student has already answered both questions or the survey table is
 * not there yet.
 */
export function offerSurveyAfterHours(opportunityId: string, placeName: string): void {
  if (surveySkipped(opportunityId)) return;
  const id = `survey-${opportunityId}`;
  toast.custom(
    () => (
      <ListingSurvey
        opportunityId={opportunityId}
        placeName={placeName}
        context="saved_row"
        trackerStatus="Accepted"
        onDone={() => toast.dismiss(id)}
        className="w-[min(22rem,calc(100vw-2rem))] bg-background shadow-lg"
      />
    ),
    { id, duration: 25_000 },
  );
}
