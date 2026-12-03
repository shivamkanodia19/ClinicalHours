import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Driver } from "driver.js";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { logger } from "@/lib/logger";
import { trackFeature } from "@/lib/tracking";
import { profileQueryKey, type StudentProfile } from "@/components/profile/useStudentProfile";
import { buildTourSteps } from "./tourSteps";
import { usePath } from "@/components/profile/usePath";
import { applicationSystem } from "@/lib/path";
import { clearTourArtifacts, readTourFlag, tourAllowedOnPath, tourStorageKey, writeTourFlag, type TourSource, type TourStatus } from "./tourLogic";

/**
 * One tour at a time, shared by every caller. Navigation remounts on each page,
 * so the driver lives at module level instead of in a hook ref.
 */
let active: Driver | null = null;
let runId = 0;

export function stopTour(): void {
  runId += 1;
  const d = active;
  active = null;
  d?.destroy();
  // destroy() is a no-op when driver thinks it is already gone; never leave body.driver-active behind.
  clearTourArtifacts();
}

export function isTourRunning(): boolean {
  return active !== null;
}

const REPLAY_SOURCES: TourSource[] = ["help_menu", "account_menu", "settings"];

export function useProductTour() {
  const applicationName = applicationSystem(usePath()).name;
  const { user, isGuest } = useAuth();
  const qc = useQueryClient();
  const userId = user?.id;
  const signedIn = !!userId && !isGuest;
  const storageKey = tourStorageKey(userId, isGuest);

  const isDone = useCallback(() => readTourFlag(storageKey) !== null, [storageKey]);

  const markDone = useCallback(
    (status: TourStatus) => {
      writeTourFlag(storageKey, status);
      if (!signedIn || !userId) return;
      const key = profileQueryKey(userId);
      const cached = qc.getQueryData<StudentProfile | null>(key);
      if (cached?.dashboard_tutorial_complete) return;
      qc.setQueryData<StudentProfile | null>(key, (old) => (old ? { ...old, dashboard_tutorial_complete: true } : old));
      void supabase
        .from("profiles")
        .update({ dashboard_tutorial_complete: true })
        .eq("id", userId)
        .then(({ error }) => {
          if (error) logger.error("Could not save tour flag", error);
        });
    },
    [qc, signedIn, storageKey, userId],
  );

  /** Starts the tour from step 1 on the current page. Replays never reset any flag. */
  const startTour = useCallback(
    async (source: TourSource) => {
      if (typeof window === "undefined" || !tourAllowedOnPath(window.location.pathname)) return;
      stopTour();
      const myRun = runId;
      let driverFn: typeof import("driver.js").driver;
      try {
        const [mod] = await Promise.all([import("driver.js"), import("driver.js/dist/driver.css")]);
        driverFn = mod.driver;
      } catch (e) {
        logger.error("Could not load the tour", e);
        return;
      }
      if (myRun !== runId) return;

      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      const isMobile = !(window.matchMedia?.("(min-width: 1024px)").matches ?? true);
      const isTouch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
      const steps = buildTourSteps({ isMobile, isTouch, applicationName });
      let lastSeen = 0;

      const drv: Driver = driverFn({
        steps,
        showProgress: true,
        progressText: "{{current}} of {{total}}",
        showButtons: ["next", "previous", "close"],
        nextBtnText: "Next",
        prevBtnText: "Back",
        doneBtnText: "Done",
        closeBtnLabel: "Skip tour",
        allowClose: true,
        allowKeyboardControl: true,
        overlayClickBehavior: "close",
        disableActiveInteraction: true,
        overlayOpacity: 0.6,
        popoverClass: "ch-tour-popover",
        stagePadding: 6,
        smoothScroll: !reduced,
        animate: !reduced,
        onHighlighted: (_el, _step, opts) => {
          if (typeof opts.index === "number") lastSeen = opts.index;
        },
        onPopoverRender: (popover) => {
          if (popover.footer.querySelector(".ch-tour-skip")) return;
          const skip = document.createElement("button");
          skip.type = "button";
          skip.className = "ch-tour-skip";
          skip.textContent = "Skip tour";
          skip.addEventListener("click", () => drv.destroy());
          popover.footer.appendChild(skip);
        },
        onDestroyed: (_el, _step, opts) => {
          window.removeEventListener("keydown", onEscape, true);
          if (active === drv) {
            active = null;
            // Done, Skip, Escape and the X all end here: make sure the overlay layer is really gone.
            clearTourArtifacts();
          }
          if (opts.reason === "replaced") return;
          const finished = opts.reason === "done" || lastSeen === steps.length - 1;
          markDone(finished ? "finished" : "skipped");
          trackFeature("tour", finished ? "tour_finished" : "tour_skipped", { step: lastSeen + 1 });
        },
      });

      // driver.js 1.x listens on keyup and can miss Escape; close it ourselves.
      function onEscape(e: KeyboardEvent) {
        if (e.key === "Escape" && drv.isActive()) {
          e.preventDefault();
          drv.destroy();
        }
      }
      window.addEventListener("keydown", onEscape, true);
      active = drv;
      trackFeature("tour", "tour_started", { source });
      if (REPLAY_SOURCES.includes(source)) trackFeature("tour", "tour_replayed", { source });
      drv.drive();
    },
    [markDone, applicationName],
  );

  return { startTour, isDone, markDone, stopTour };
}
