import { toast } from "sonner";
import { ListingSurvey } from "./ListingSurvey";

/**
 * After a student logs hours at a listed place: one quiet, skippable question about it (private, never blocking).
 * Shown as a toast that goes away on its own. Renders nothing when the student has already answered both questions
 * or the survey table is not there yet.
 */
export function offerSurveyAfterHours(opportunityId: string, placeName: string): void {
  toast.custom(
    () => (
      <ListingSurvey
        opportunityId={opportunityId}
        placeName={placeName}
        context="saved_row"
        trackerStatus="Accepted"
        className="w-[min(22rem,calc(100vw-2rem))] bg-background shadow-lg"
      />
    ),
    { id: `survey-${opportunityId}`, duration: 25_000 },
  );
}
