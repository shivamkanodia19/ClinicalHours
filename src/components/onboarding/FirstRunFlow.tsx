import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { trackFeature } from "@/lib/tracking";
import { profileQueryKey, useStudentProfile } from "@/components/profile/useStudentProfile";
import { useProductTour } from "@/components/tour/useProductTour";
import { autoTourEligible, readTourFlag, tourStorageKey } from "@/components/tour/tourLogic";
import { OnboardingDialog } from "./OnboardingDialog";
import { authSettled, onboardingDecision, parseSetupParam, readOnboardingFlag, writeOnboardingFlag, type OnboardingFlag } from "./onboardingLogic";

/**
 * Mounted on /dashboard. Decides, once, between the setup dialog and the auto-started tour:
 * new signed-in students see the dialog first (tour follows it), new guests get the tour.
 */
export function FirstRunFlow() {
  const { user, isGuest, isReady, loading: authLoading } = useAuth();
  const { profile, canEdit, isLoading, isError, userId, update } = useStudentProfile();
  const { startTour } = useProductTour();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const decided = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Latest profile for the delayed auto-start check.
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const scheduleAutoTour = useCallback(
    (delay: number, retry = true) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (!mounted.current) return;
        const dialogOpen = !!document.querySelector('[role="dialog"]');
        if (dialogOpen && retry) {
          scheduleAutoTour(300, false);
          return;
        }
        const ok = autoTourEligible({
          pathname: window.location.pathname,
          signedIn: canEdit,
          isGuest,
          accountCreatedAt: user?.created_at,
          storageFlag: readTourFlag(tourStorageKey(userId, isGuest)),
          serverDone: profileRef.current?.dashboard_tutorial_complete,
          dialogOpen,
        });
        if (ok) void startTour("auto");
      }, delay);
    },
    [canEdit, isGuest, startTour, user?.created_at, userId],
  );

  // "Set up your profile" (?setup=1) works any time, including when already on the dashboard.
  const settled = authSettled({ isReady, loading: authLoading });
  useEffect(() => {
    if (!settled || !canEdit || pathname !== "/dashboard") return;
    const { setup, rest } = parseSetupParam(search);
    if (!setup) return;
    navigate({ pathname, search: rest }, { replace: true });
    setOpen(true);
  }, [settled, canEdit, pathname, search, navigate]);

  useEffect(() => {
    if (!settled || decided.current || pathname !== "/dashboard") return;

    if (!canEdit) {
      // Guests: tour only, no data entry. Anonymous visitors never get an auto tour (autoTourEligible says no).
      decided.current = true;
      scheduleAutoTour(600);
      return;
    }
    if (isLoading) return;
    decided.current = true;
    if (!profile || isError) return;

    if (parseSetupParam(search).setup) return; // the setup effect above opens the dialog

    const decision = onboardingDecision({
      profile,
      userCreatedAt: user?.created_at,
      storageFlag: userId ? readOnboardingFlag(userId) : null,
    });
    if (decision === "show") {
      setOpen(true);
      return;
    }
    if (decision === "mark_complete") {
      if (userId) writeOnboardingFlag(userId, "done");
      void update({ onboarding_complete: true });
    }
    scheduleAutoTour(600);
  }, [settled, canEdit, isLoading, isError, profile, pathname, search, scheduleAutoTour, update, user?.created_at, userId]);

  const onComplete = (status: OnboardingFlag, step: number) => {
    setOpen(false);
    if (userId) writeOnboardingFlag(userId, status);
    // Refetch so the dashboard checklist and Settings read what onboarding just saved.
    void update({ onboarding_complete: true }).then(() => qc.invalidateQueries({ queryKey: profileQueryKey(userId) }));
    trackFeature("onboarding", status === "done" ? "completed" : "skipped", { step });
    if (status === "done") toast.success("You're set. Tip: the ? button at the top replays the tour.");
    scheduleAutoTour(400);
  };

  if (!profile) return null;
  return <OnboardingDialog open={open} profile={profile} onComplete={onComplete} />;
}

export default FirstRunFlow;
