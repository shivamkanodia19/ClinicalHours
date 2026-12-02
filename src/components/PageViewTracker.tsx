import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { identify, initTracking, trackPageView } from "@/lib/tracking";
import { recordSignupContext } from "@/lib/signupContext";

/**
 * Records exactly one page_view per pathname change, after auth has resolved
 * (so the first view is attributed to the right user and never sent twice).
 * Query-string-only changes (filters, pagination) are not page views; use
 * trackFilterChanged / trackOpportunitySearch for those.
 *
 * trackPageView itself enforces global guards (<=1 per path per 2s, <=30/min)
 * so a redirect loop cannot flood the table.
 */
export default function PageViewTracker() {
  const { pathname } = useLocation();
  const { user, isReady } = useAuth();
  const userId = user?.id ?? null;
  const lastTrackedPath = useRef<string | null>(null);

  useEffect(() => {
    initTracking();
  }, []);

  useEffect(() => {
    if (!isReady) return;
    identify(userId);
    // Catch-up for sign-ups that had no session at sign-up time (email accounts that verify first). Only recent accounts.
    if (user) void recordSignupContext(user);
  }, [isReady, userId, user]);

  useEffect(() => {
    if (!isReady) return;
    if (lastTrackedPath.current === pathname) return;
    lastTrackedPath.current = pathname;
    trackPageView();
  }, [isReady, pathname]);

  return null;
}
