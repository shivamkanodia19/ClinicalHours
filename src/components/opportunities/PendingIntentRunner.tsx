import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import {
  clearPendingIntent,
  peekPendingIntent,
  returnStillPossible,
  shouldReturnToListing,
  takePendingIntent,
  type PendingIntent,
} from "@/lib/pendingSave";
import { trackOutboundApplyClick } from "@/lib/tracking";

/** Window events the pages listen for. Sent after a short delay so the page's own listeners are mounted. */
export const INTENT_EVENTS = {
  openReminder: "ch:open-reminder",
  loadMore: "ch:load-more",
  openMapCard: "ch:open-map-card",
} as const;

function finish(intent: PendingIntent): void {
  const send = (name: string, delay = 400) =>
    window.setTimeout(() => window.dispatchEvent(new CustomEvent(name, { detail: intent.opportunityId ?? null })), delay);
  switch (intent.action) {
    case "open_apply_link": {
      const url = intent.url;
      if (!url) return;
      if (intent.opportunityId) trackOutboundApplyClick(intent.opportunityId, url, { source: "detail", label: "after_signup" });
      // Browsers may block a new tab that was not opened by a tap; then the toast button is the tap.
      const w = window.open(url, "_blank"); // (with "noopener" the return value is always null, so detach by hand)
      if (w) w.opener = null;
      else {
        toast.success("You're in. Here's the application page.", {
          duration: 15000,
          action: { label: "Open it", onClick: () => window.open(url, "_blank", "noopener,noreferrer") },
        });
      }
      return;
    }
    case "reminder":
      send(INTENT_EVENTS.openReminder, 1800); // the dialog is lazy-loaded
      return;
    case "see_more_results":
      send(INTENT_EVENTS.loadMore);
      return;
    case "open_map":
      send(INTENT_EVENTS.openMapCard);
      return;
  }
}

/**
 * Renders nothing. Once a student is signed in and back on the page they tapped on, finishes that action (once):
 * opens the application link, the reminder dialog, the next page of results or the map card.
 * If sign-in left them on a landing page it sends them back first (same rule as the pending save).
 */
export function PendingIntentRunner() {
  const { user, isGuest, isReady } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const running = useRef(false);
  const returnAttempts = useRef(0);

  useEffect(() => {
    if (!isReady || !user || isGuest || running.current) return;
    const pending = peekPendingIntent();
    if (!pending) return;
    const base = pending.returnTo?.split(/[?#]/)[0];
    if (base && pathname !== base) {
      // Wherever sign-in left them (not only /dashboard), go back to the listing first; finish once the page is there.
      if (shouldReturnToListing(pathname, pending.returnTo)) {
        if (returnAttempts.current >= 3) clearPendingIntent();
        else {
          returnAttempts.current += 1;
          navigate(pending.returnTo!, { replace: true });
        }
      } else if (!returnStillPossible(pathname)) clearPendingIntent();
      return;
    }
    running.current = true;
    const intent = takePendingIntent();
    if (intent) finish(intent);
    running.current = false;
  }, [user, isGuest, isReady, pathname, navigate]);

  return null;
}
