import { useState } from "react";
import { X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { trackFeature } from "@/lib/tracking";
import { readTourFlag, tourPromptEligible, tourStorageKey } from "./tourLogic";
import { useProductTour } from "./useProductTour";

/**
 * Small, non-blocking "New here?" line for the dashboard. The tour never starts by itself: it opens only from
 * this prompt, Help > Take the tour, Settings, the account menu or a ?tour=1 link the student followed.
 */
export function TourPrompt({ className }: { className?: string }) {
  const { user, isGuest } = useAuth();
  const { profile, canEdit, isLoading, userId } = useStudentProfile();
  const { startTour, markDone } = useProductTour();
  const { pathname } = useLocation();
  const [hidden, setHidden] = useState(false);

  if (hidden || isLoading) return null;
  const eligible = tourPromptEligible({
    pathname,
    signedIn: canEdit,
    isGuest,
    accountCreatedAt: user?.created_at,
    storageFlag: readTourFlag(tourStorageKey(userId, isGuest)),
    serverDone: profile?.dashboard_tutorial_complete,
    dialogOpen: false,
  });
  if (!eligible) return null;

  const dismiss = () => {
    setHidden(true);
    markDone("skipped");
    trackFeature("tour", "prompt_dismissed");
  };

  return (
    <div
      className={className ?? "mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-border bg-surface-sunken px-3 py-2"}
      role="group"
      aria-label="Product tour"
    >
      <p className="text-ui text-foreground">New here? Take the 1-minute tour.</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 px-2.5 text-meta"
        onClick={() => {
          setHidden(true);
          void startTour("prompt");
        }}
      >
        Start tour
      </Button>
      <Button type="button" variant="ghost" size="icon" className="ml-auto h-7 w-7 shrink-0" onClick={dismiss} aria-label="Dismiss the tour prompt">
        <X className="h-4 w-4" aria-hidden />
      </Button>
    </div>
  );
}

export default TourPrompt;
