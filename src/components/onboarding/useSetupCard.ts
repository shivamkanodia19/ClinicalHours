import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAdminCheck } from "@/hooks/useAdminCheck";
import { useHospitalMember } from "@/hooks/useHospitalMember";
import { profileQueryKey, useStudentProfile } from "@/components/profile/useStudentProfile";
import { dismissTip } from "@/lib/deviceKeys";
import { trackFeature } from "@/lib/tracking";
import {
  SETUP_STRIP_ID,
  authSettled,
  missingQuestions,
  parseSetupParam,
  readOnboardingFlag,
  setupCardDecision,
  sheetRevealDelay,
  writeOnboardingFlag,
  type OnboardingFlag,
  type SetupQuestions,
  type SetupSurface,
} from "./onboardingLogic";
import { resetFirstAction, setSheetOpen, useSheetSignal } from "./sheetSignal";

export interface SetupAnswers {
  path: boolean;
  city: boolean;
}

const SHEET_SEEN_KEY = "ch_setup_sheet_seen";

function sheetSeen(): boolean {
  try {
    return !!sessionStorage.getItem(SHEET_SEEN_KEY);
  } catch {
    return false;
  }
}

/**
 * True while the compact setup sheet is waiting for its moment or is on screen, so a survey card on the same page stays out of the way
 * (never both at once). Reads the same facts as useSetupCard("sheet") but changes nothing.
 */
export function useSetupSheetBlocking(): boolean {
  const { user, isGuest, isReady, loading: authLoading } = useAuth();
  const { profile, canEdit, isLoading, isError, userId } = useStudentProfile();
  const { member, loading: memberLoading } = useHospitalMember();
  const { isAdmin, isLoading: adminLoading } = useAdminCheck();
  const { pathname } = useLocation();
  const signal = useSheetSignal();
  const isStudent = authSettled({ isReady, loading: authLoading }) && canEdit && !isGuest && !member && !isAdmin && !memberLoading && !adminLoading;
  if (signal.open) return true;
  if (!isStudent || isLoading || isError || !profile || sheetSeen()) return false;
  return (
    setupCardDecision({
      surface: "sheet",
      pathname,
      isStudent,
      profile,
      userCreatedAt: user?.created_at,
      storageFlag: userId ? readOnboardingFlag(userId) : null,
    }) === "show"
  );
}

/**
 * Decides whether the one-screen setup card is up, which questions it asks, and what closing it does.
 * Closing (Done, Skip for now, the X, Escape) always keeps what was picked and never brings the card back by itself.
 * The card stays open while the student answers, even after the answers make it "no longer needed".
 */
export function useSetupCard(surface: SetupSurface) {
  const { user, isGuest, isReady, loading: authLoading } = useAuth();
  const { profile, canEdit, isLoading, isError, userId, update } = useStudentProfile();
  const { member, loading: memberLoading } = useHospitalMember();
  const { isAdmin, isLoading: adminLoading } = useAdminCheck();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const signal = useSheetSignal();
  const [open, setOpen] = useState(false);
  const [forced, setForced] = useState(false);
  const [questions, setQuestions] = useState<SetupQuestions>({ path: true, city: true });
  const closed = useRef(false);
  const marked = useRef(false);

  const settled = authSettled({ isReady, loading: authLoading });
  const isStudent = settled && canEdit && !isGuest && !member && !isAdmin && !memberLoading && !adminLoading;

  // "Set up your profile" (?setup=1) opens the card on the dashboard any time, with both questions.
  useEffect(() => {
    if (surface !== "inline" || !isStudent || pathname !== "/dashboard") return;
    const { setup, rest } = parseSetupParam(search);
    if (!setup) return;
    navigate({ pathname, search: rest }, { replace: true });
    closed.current = false;
    setForced(true);
    setQuestions({ path: true, city: true });
    setOpen(true);
    trackFeature("onboarding", "shown", { surface, forced: true });
  }, [surface, isStudent, pathname, search, navigate]);

  const decision =
    isStudent && !isLoading && !isError && profile
      ? setupCardDecision({
          surface,
          pathname,
          isStudent,
          profile,
          userCreatedAt: user?.created_at,
          storageFlag: userId ? readOnboardingFlag(userId) : null,
          forced,
        })
      : "hide";

  useEffect(() => {
    if (decision === "mark_complete" && !marked.current) {
      marked.current = true;
      if (userId) writeOnboardingFlag(userId, "done");
      void update({ onboarding_complete: true });
      return;
    }
    if (decision !== "show" || open || closed.current || !profile) return;
    const reveal = () => {
      setQuestions(forced ? { path: true, city: true } : missingQuestions(profile));
      setOpen(true);
      trackFeature("onboarding", "shown", { surface, forced });
    };
    if (surface === "inline") {
      reveal();
      return;
    }
    // The compact card slides in once per browser tab session; ignoring it does not bring it back on the next page.
    try {
      if (sessionStorage.getItem(SHEET_SEEN_KEY)) return;
    } catch {
      /* storage blocked: show it, the delay still applies */
    }
    // Only after the student's first action on the page (save, ask us to check), or after SHEET_REVEAL_MS of reading.
    const t = window.setTimeout(() => {
      try {
        sessionStorage.setItem(SHEET_SEEN_KEY, "1");
      } catch {
        /* ignore */
      }
      reveal();
    }, sheetRevealDelay(signal.acted));
    return () => window.clearTimeout(t);
  }, [decision, open, profile, forced, surface, userId, update, signal.acted]);

  // The sheet tells survey cards on the same page to step aside while it is up; "acted" starts over on each page.
  useEffect(() => {
    if (surface !== "sheet") return;
    resetFirstAction();
  }, [surface, pathname]);
  useEffect(() => {
    if (surface !== "sheet") return;
    setSheetOpen(open);
    return () => setSheetOpen(false);
  }, [surface, open]);

  // Leaving the page the card was opened on (sheet) closes it without counting as a skip.
  useEffect(() => {
    if (surface === "sheet" && open && setupCardDecision({ surface, pathname, isStudent: true, profile: profile ?? { onboarding_complete: null }, userCreatedAt: user?.created_at, storageFlag: null }) === "hide") {
      setOpen(false);
    }
  }, [surface, open, pathname, profile, user?.created_at]);

  const close = useCallback(
    (status: OnboardingFlag, answers: SetupAnswers) => {
      closed.current = true;
      setOpen(false);
      setForced(false);
      const answered = answers.path || answers.city;
      if (userId) {
        writeOnboardingFlag(userId, status);
        // The slim reminder strip on other pages is the same ask: closing the card quiets it too.
        dismissTip(userId, SETUP_STRIP_ID);
      }
      // "Finished onboarding" in the admin Growth funnel counts students who answered at least one question.
      void (answered ? update({ onboarding_complete: true }) : Promise.resolve(true)).then(() =>
        qc.invalidateQueries({ queryKey: profileQueryKey(userId) }),
      );
      trackFeature("onboarding", status === "done" && answered ? "done" : "skipped", { surface, path: answers.path, city: answers.city });
    },
    [userId, update, qc, surface],
  );

  // True while the card is up or about to be, so other prompts on the page wait their turn (setup comes first).
  const visible = open || (decision === "show" && !closed.current);
  return { open, visible, surface, profile, questions, forced, close, update, canEdit, userId };
}

export type SetupCardState = ReturnType<typeof useSetupCard>;
