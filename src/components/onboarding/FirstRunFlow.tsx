import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { trackFeature } from "@/lib/tracking";
import { profileQueryKey, useStudentProfile } from "@/components/profile/useStudentProfile";
import { OnboardingDialog } from "./OnboardingDialog";
import { authSettled, onboardingDecision, parseSetupParam, readOnboardingFlag, writeOnboardingFlag, type OnboardingFlag } from "./onboardingLogic";

/**
 * Mounted on /dashboard. Opens the setup dialog for new signed-in students. It never starts the tour:
 * TourPrompt offers it as a small dismissible line instead.
 */
export function FirstRunFlow() {
  const { user, isGuest, isReady, loading: authLoading } = useAuth();
  const { profile, canEdit, isLoading, isError, userId, update } = useStudentProfile();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const decided = useRef(false);

  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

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

    // Guests have no setup to do. The tour is offered by TourPrompt, never started from here.
    if (!canEdit) {
      decided.current = true;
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
  }, [settled, canEdit, isLoading, isError, profile, pathname, search, update, user?.created_at, userId]);

  const onComplete = (status: OnboardingFlag, step: number, allVisited: boolean) => {
    setOpen(false);
    // The device flag only stops the dialog from reopening by itself. Setup counts as done on the account only when
    // the student finished or looked at every step; a quick close leaves the dashboard card and the strip in place.
    if (userId) writeOnboardingFlag(userId, status);
    // Refetch so the dashboard checklist and Settings read what onboarding just saved.
    const finished = status === "done" || allVisited;
    void (finished ? update({ onboarding_complete: true }) : Promise.resolve(true)).then(() => qc.invalidateQueries({ queryKey: profileQueryKey(userId) }));
    trackFeature("onboarding", status === "done" ? "completed" : "skipped", { step });
    if (status === "done") toast.success("You're set. Tip: the ? button at the top replays the tour.");
  };

  if (!profile) return null;
  return <OnboardingDialog open={open} profile={profile} onComplete={onComplete} />;
}

export default FirstRunFlow;
