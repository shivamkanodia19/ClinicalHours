import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { dismissTip, isDismissed } from "@/lib/deviceKeys";
import { milestoneAskAllowed } from "@/components/dashboard/promptOrder";
import { milestoneDue } from "@/lib/feedback";
import { hasMilestoneFeedback } from "@/lib/feedbackApi";
import { trackFeature } from "@/lib/tracking";
import { FeedbackForm } from "./FeedbackForm";

const ID = "feedback-milestone";

/**
 * One inline line on the dashboard, once per student: after their 3rd logged session or 3rd saved place.
 * Shown until they answer or say "Not now"; never again after that (also checked server-side by looking for a
 * 'milestone' row, so a second browser does not ask twice).
 */
export function FeedbackMilestone({ sessions, saved }: { sessions: number; saved: number }) {
  const { user, isGuest } = useAuth();
  const uid = user?.id;
  // Not on a new account: it needs 7 days AND the 3-action milestone (see promptOrder.ts).
  const reached =
    !!uid && !isGuest && milestoneAskAllowed({ createdAt: user?.created_at, sessions, saved }) && milestoneDue({ sessions, saved, alreadyAsked: isDismissed(uid, ID) });
  const asked = useQuery({
    queryKey: ["feedback-milestone-asked", uid],
    enabled: reached,
    staleTime: Infinity,
    queryFn: () => hasMilestoneFeedback(uid!),
  });
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState(false);
  const show = reached && asked.data === false && !gone;

  useEffect(() => {
    if (show) trackFeature("feedback", "shown", { surface: "milestone" });
  }, [show]);

  if (!show) return null;

  const close = (action: "dismissed" | "done") => {
    dismissTip(uid, ID);
    if (action === "dismissed") trackFeature("feedback", "dismissed", { surface: "milestone" });
    setGone(true);
  };

  return (
    <div className="mb-6 rounded-lg border border-border bg-surface px-4 py-3">
      <p className="text-ui text-foreground">You&apos;ve been using ClinicalHours for a bit. What&apos;s one thing you wish it did?</p>
      {open ? (
        <div className="mt-2">
          <FeedbackForm kind="milestone" label="One thing you wish ClinicalHours did" autoFocus onSent={() => window.setTimeout(() => close("done"), 3500)} />
        </div>
      ) : (
        <div className="mt-2 flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setOpen(true);
              trackFeature("feedback", "opened", { surface: "milestone" });
            }}
          >
            Tell us
          </Button>
          <Button type="button" size="sm" variant="ghost" className="text-muted-foreground" onClick={() => close("dismissed")}>
            Not now
          </Button>
        </div>
      )}
    </div>
  );
}
