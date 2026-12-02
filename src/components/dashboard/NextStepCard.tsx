import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setupProgress, setupSummary } from "./setupChecklist";

interface NextStepCardProps {
  isGuest: boolean;
  hasLocation: boolean;
  savedCount: number;
  totalHours: number;
  reflectionCount: number;
  isPremium: boolean;
  /** Called on dismiss (signed-in users: marks the dashboard tutorial complete). */
  onDismiss?: () => void;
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

const DISMISS_PREFIX = "ch_next_step_dismissed:";

function isDismissed(id: string) {
  try {
    return localStorage.getItem(DISMISS_PREFIX + id) === "1";
  } catch {
    return false;
  }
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
  reflectionCount,
  isPremium,
  onDismiss,
}: NextStepCardProps) {
  const [hidden, setHidden] = useState(false);

  const progress = setupProgress([hasLocation, savedCount > 0, totalHours > 0, reflectionCount > 0]);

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
      if (progress.complete)
        steps.push({
          id: "setup-done",
          title: "Setup complete",
          body: "You have a place saved, a shift logged and a journal entry started. Keep logging each shift the day you do it.",
          cta: "Open your tracker",
          href: "/tracker",
        });
      if (!hasLocation)
        steps.push({
          id: "location",
          title: "Add your city or school",
          body: "We use it to sort hospitals and clinics by distance from you.",
          cta: "Add your location",
          href: "/settings",
          setup: true,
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
          body: "Date, place, hours and a line about what you did. That's what AMCAS asks for later.",
          cta: "Log hours",
          href: "/hours?log=1",
          setup: true,
        });
      if (reflectionCount === 0)
        steps.push({
          id: "first-reflection",
          title: "Start your journal with a recent shift",
          body: "One patient or moment you remember. When you write your essays, these entries are what you'll draw on.",
          cta: "Open your journal",
          href: "/journal",
          setup: true,
        });
      if (!isPremium)
        steps.push({
          id: "premium",
          title: "Premium helps you write up your hours",
          body: "It adds the AMCAS experience writer and school list tools. Searching and logging hours stay free.",
          cta: "See Premium",
          href: "/premium",
        });
      steps.push({
        id: "feedback",
        title: "Tell us what to fix",
        body: "Something broken, missing or confusing? Send a note. A person reads every one.",
        cta: "Send feedback",
        href: "/contact?intent=student-feedback",
      });
    }
    return steps.find((s) => !isDismissed(s.id)) ?? null;
  }, [isGuest, hasLocation, savedCount, totalHours, reflectionCount, isPremium, progress.complete]);

  if (!step || hidden) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_PREFIX + step.id, "1");
    } catch {
      // ignore
    }
    setHidden(true);
    onDismiss?.();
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
