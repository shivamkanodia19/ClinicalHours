import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trackFeature } from "@/lib/tracking";
import { cn } from "@/lib/utils";
import { applicationChoiceToProfile, applicationYearOptions, journeyAnswered } from "./profileLogic";
import { useStudentProfile } from "./useStudentProfile";

const DISMISS_KEY = "ch_journey_chip_dismissed";

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

/** True once the student has dismissed the prompt on this browser. */
export function isJourneyChipDismissed(): boolean {
  return readDismissed();
}

/** Optional, dismissible "When are you applying?" prompt for the dashboard. Never a gate. */
export function JourneyChip({ className }: { className?: string }) {
  const { profile, canEdit, isLoading, update } = useStudentProfile();
  const [dismissed, setDismissed] = useState(readDismissed);
  const [busy, setBusy] = useState(false);

  if (!canEdit || isLoading || !profile || dismissed || journeyAnswered(profile)) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* storage blocked: it will show again next visit */
    }
    trackFeature("onboarding", "journey_dismissed");
  };

  const answer = async (choice: string) => {
    if (busy) return;
    setBusy(true);
    const patch = applicationChoiceToProfile(choice);
    const ok = await update(patch);
    setBusy(false);
    if (ok) trackFeature("onboarding", "journey_answered", { stage: patch.journey_stage, choice });
  };

  return (
    <div
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-border bg-surface-sunken px-3 py-2", className)}
      role="group"
      aria-label="When are you applying?"
    >
      <p className="text-ui font-medium text-foreground">When are you applying?</p>
      <div className="flex flex-1 flex-wrap gap-1.5">
        {applicationYearOptions().map((c) => (
          <Button key={c.key} type="button" variant="outline" size="sm" className="h-7 px-2.5 text-meta" disabled={busy} onClick={() => answer(c.key)}>
            {c.label}
          </Button>
        ))}
      </div>
      <Button type="button" variant="ghost" size="icon" className="ml-auto h-7 w-7 shrink-0" onClick={dismiss} aria-label="Dismiss this question">
        <X className="h-4 w-4" aria-hidden />
      </Button>
    </div>
  );
}

export default JourneyChip;
