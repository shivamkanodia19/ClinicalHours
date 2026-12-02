import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePath } from "@/components/profile/usePath";
import { CityPrompt } from "@/components/profile/NearbyOpenings";
import { profileCityState } from "@/components/profile/profileLogic";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { PATH_CHOICES, applicationSystem } from "@/lib/path";
import { dismissTip, isDismissed, migrateLegacyDismissals } from "@/lib/deviceKeys";
import { trackFeature } from "@/lib/tracking";
import { setupFlags, setupProgress, setupSummary } from "./setupChecklist";

interface NextStepCardProps {
  isGuest: boolean;
  hasLocation: boolean;
  savedCount: number;
  totalHours: number;
  /** Journal entries only. Notes on hours-log sessions are not journal entries. */
  journalCount: number;
  /** The setup card is up and asks for path and city itself, so those two steps wait. */
  hideSetupSteps?: boolean;
}

interface Step {
  id: string;
  title: string;
  body: string;
  cta: string;
  href: string;
  /** Part of the 4-step setup checklist (shows progress). */
  setup?: boolean;
  /** Replaces the link with an inline control that saves on the spot. */
  inline?: "path" | "city";
}

/**
 * One calm "next step" card that replaces the stacked guest / upsell / onboarding /
 * checklist / feedback banners. Shows the first incomplete step that hasn't been dismissed.
 */
export function NextStepCard({
  isGuest,
  hasLocation,
  savedCount,
  totalHours,
  journalCount,
  hideSetupSteps = false,
}: NextStepCardProps) {
  const [hidden, setHidden] = useState(false);
  const path = usePath();
  const sys = applicationSystem(path);
  const { profile, canEdit, userId, update } = useStudentProfile();
  const hasCity = (() => {
    const c = profileCityState(profile);
    return !!c.city && !!c.state;
  })();
  // Dismissals are per account. Old browser-wide ones move onto the first account that opens the app.
  useMemo(() => migrateLegacyDismissals(userId), [userId]);

  const progress = setupProgress(setupFlags({ hasLocation, savedCount, totalHours, journalCount }));

  const step = useMemo<Step | null>(() => {
    const steps: Step[] = [];
    if (isGuest) {
      steps.push({
        id: "guest-signup",
        title: "You're browsing as a guest",
        body: "Make a free account to save places, keep your hours on every device and export them later.",
        cta: "Create a free account",
        href: "/auth?mode=signup",
      });
    } else {
      // Most accounts never picked a path, and goal, wording and cost estimates all follow it.
      if (canEdit && profile && !path && !hideSetupSteps)
        steps.push({
          id: "path",
          title: "Tell us your path",
          body: "Your goal, wording and cost estimates will match what you're applying to. Takes 20 seconds.",
          cta: "",
          href: "",
          inline: "path",
        });
      if (progress.complete)
        steps.push({
          id: "setup-done",
          title: "Setup complete",
          body: "You have a place saved, a shift logged and a journal entry started. Keep logging each shift the day you do it.",
          cta: "Open your tracker",
          href: "/tracker",
        });
      if (!hasCity && canEdit && !hideSetupSteps)
        steps.push({
          id: "location",
          title: "Add your city",
          body: "We use it to sort hospitals and clinics by distance from you.",
          cta: "",
          href: "",
          setup: true,
          inline: "city",
        });
      if (savedCount === 0)
        steps.push({
          id: "first-save",
          title: "Save a place you'd like to call",
          body: "Pick a hospital, clinic or hospice near you. It goes on your tracker so you can follow up on your own schedule.",
          cta: "Browse places near you",
          href: "/opportunities",
          setup: true,
        });
      if (totalHours === 0)
        steps.push({
          id: "first-hours",
          title: "Log your first shift",
          body: `Date, place, hours and a line about what you did. That's what ${sys.name} asks for later.`,
          cta: "Log hours",
          href: "/hours?log=1",
          setup: true,
        });
      if (journalCount === 0)
        steps.push({
          id: "first-reflection",
          title: "Start your journal with a recent shift",
          body: "One patient or moment you remember. When you write your essays, these entries are what you'll draw on.",
          cta: "Open your journal",
          href: "/journal",
          setup: true,
        });
      // Premium is no longer a top-of-page step: Dashboard shows one quiet line at the bottom.
      steps.push({
        id: "feedback",
        title: "Tell us what to fix",
        body: "Something broken, missing or confusing? Send a note. A person reads every one.",
        cta: "Send feedback",
        href: "/contact?intent=student-feedback",
      });
    }
    return steps.find((s) => !isDismissed(isGuest ? null : userId, s.id)) ?? null;
  }, [isGuest, hasLocation, hasCity, canEdit, profile, path, userId, savedCount, totalHours, journalCount, progress.complete, sys.name, hideSetupSteps]);

  if (!step || hidden) return null;

  const dismiss = () => {
    dismissTip(isGuest ? null : userId, step.id);
    setHidden(true);
  };

  return (
    <section aria-label="Next step" className="inset-text flex items-start gap-4">
      <div className="min-w-0 flex-1">
        <p className="text-body font-semibold text-foreground">{step.title}</p>
        <p className="mt-1 max-w-prose text-ui text-muted-foreground">{step.body}</p>
        {step.inline === "path" && (
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Your path">
            {PATH_CHOICES.map((c) => (
              <Button
                key={c.key}
                type="button"
                size="sm"
                variant="outline"
                className="h-9 px-3 text-ui"
                onClick={async () => {
                  const ok = await update({ pre_med_track: c.key });
                  if (ok) trackFeature("onboarding", "path_set", { source: "next_step_card", path: c.key });
                }}
              >
                {c.label}
              </Button>
            ))}
          </div>
        )}
        {step.inline === "city" && (
          <div className="mt-3 max-w-xs">
            <CityPrompt
              id="next-step-city"
              onSave={async (c, st) => {
                const ok = await update({ city: c, state: st });
                if (ok) trackFeature("profile", "field_saved", { field: "location" });
                return ok;
              }}
            />
          </div>
        )}
        {!step.inline && (
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-ui">
            <Link to={step.href} className="link font-medium">
              {step.cta}
            </Link>
            {step.setup && (
              <span className="text-meta text-muted-foreground">{setupSummary(progress)}</span>
            )}
          </p>
        )}
      </div>
      <Button variant="ghost" size="icon" onClick={dismiss} className="h-8 w-8 shrink-0 text-muted-foreground" aria-label="Dismiss this tip">
        <X className="h-4 w-4" />
      </Button>
    </section>
  );
}
