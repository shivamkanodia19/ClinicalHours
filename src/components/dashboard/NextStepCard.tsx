import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePath } from "@/components/profile/usePath";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { applicationSystem } from "@/lib/path";
import { dismissTip, isDismissed, migrateLegacyDismissals } from "@/lib/deviceKeys";
import { setupFlags, setupProgress, setupSummary } from "./setupChecklist";

interface NextStepCardProps {
  isGuest: boolean;
  hasLocation: boolean;
  savedCount: number;
  totalHours: number;
  /** Journal entries only. Notes on hours-log sessions are not journal entries. */
  journalCount: number;
}

interface Step {
  id: string;
  title: string;
  body: string;
  cta: string;
  href: string;
  /** Part of the 4-step setup checklist (shows progress). */
  setup?: boolean;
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
}: NextStepCardProps) {
  const [hidden, setHidden] = useState(false);
  const path = usePath();
  const sys = applicationSystem(path);
  const { userId } = useStudentProfile();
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
      // Path and city are asked in exactly one place, the setup card (and Settings afterwards). This card never asks them again.
      if (progress.complete)
        steps.push({
          id: "setup-done",
          title: "Setup complete",
          body: "You have a place saved, a shift logged and a journal entry started. Keep logging each shift the day you do it.",
          cta: "Open your tracker",
          href: "/tracker",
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
      // Feedback is no longer a step either: the quiet feedback card near the bottom of the page already asks.
    }
    return steps.find((s) => !isDismissed(isGuest ? null : userId, s.id)) ?? null;
  }, [isGuest, userId, savedCount, totalHours, journalCount, progress.complete, sys.name]);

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
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-ui">
          <Link to={step.href} className="link font-medium">
            {step.cta}
          </Link>
          {step.setup && (
            <span className="text-meta text-muted-foreground">{setupSummary(progress)}</span>
          )}
        </p>
      </div>
      <Button variant="ghost" size="icon" onClick={dismiss} className="h-8 w-8 shrink-0 text-muted-foreground" aria-label="Dismiss this tip">
        <X className="h-4 w-4" />
      </Button>
    </section>
  );
}
