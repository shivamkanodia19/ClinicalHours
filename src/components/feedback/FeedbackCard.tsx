import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { fromDayTwo } from "@/components/dashboard/promptOrder";
import { dismissTip, isDismissed } from "@/lib/deviceKeys";
import { trackFeature } from "@/lib/tracking";
import { FeedbackForm } from "./FeedbackForm";

export const FEEDBACK_CARD_ID = "feedback-card";

/**
 * Quiet card near the bottom of the dashboard. After a send it collapses to one line ("Tell us something else").
 * Dismissible per account; "Show dismissed tips again" in Settings brings it back.
 */
export function FeedbackCard({ hasActivity = false }: { hasActivity?: boolean }) {
  const { user, isGuest } = useAuth();
  const uid = user?.id;
  const [dismissed, setDismissed] = useState(() => (uid ? isDismissed(uid, FEEDBACK_CARD_ID) : true));
  const [collapsed, setCollapsed] = useState(false);
  const [formKey, setFormKey] = useState(0);
  // From day 2, or as soon as the student has done something here (logged hours): not on an empty first day.
  const visible = !!uid && !isGuest && !dismissed && (hasActivity || fromDayTwo(user?.created_at));

  useEffect(() => {
    if (uid) setDismissed(isDismissed(uid, FEEDBACK_CARD_ID));
  }, [uid]);
  useEffect(() => {
    if (visible) trackFeature("feedback", "shown", { surface: "dashboard_card" });
  }, [visible]);

  if (!visible) return null;

  const dismiss = () => {
    dismissTip(uid, FEEDBACK_CARD_ID);
    setDismissed(true);
    trackFeature("feedback", "dismissed", { surface: "dashboard_card" });
  };

  if (collapsed) {
    return (
      <p className="mt-8 text-meta text-muted-foreground">
        Thanks. We read every one.{" "}
        <button
          type="button"
          className="link"
          onClick={() => {
            setFormKey((k) => k + 1);
            setCollapsed(false);
            trackFeature("feedback", "opened", { surface: "dashboard_card" });
          }}
        >
          Tell us something else
        </button>
      </p>
    );
  }

  return (
    <section aria-labelledby="feedback-card-title" className="mt-8 rounded-lg border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="feedback-card-title" className="text-ui font-semibold text-foreground">
            What would you like to see here?
          </h2>
          <p className="mt-0.5 text-meta text-muted-foreground">Only we read this.</p>
        </div>
        <Button type="button" variant="ghost" size="icon" className="-mr-1.5 -mt-1 h-8 w-8 shrink-0 text-muted-foreground" aria-label="Dismiss this card" onClick={dismiss}>
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      <div className="mt-2">
        <FeedbackForm key={formKey} kind="wish" label="What would you like to see?" onSent={() => setCollapsed(true)} hideThanks />
      </div>
    </section>
  );
}
