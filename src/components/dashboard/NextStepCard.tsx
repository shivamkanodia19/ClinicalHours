import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, Bookmark, Clock, MapPin, MessageCircle, NotebookPen, Sparkles, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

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
  icon: LucideIcon;
  title: string;
  body: string;
  cta: string;
  href: string;
  tone?: "brand" | "premium";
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

  const setupDone = [hasLocation, savedCount > 0, totalHours > 0, reflectionCount > 0];
  const setupCount = setupDone.filter(Boolean).length;

  const step = useMemo<Step | null>(() => {
    const steps: Step[] = [];
    if (isGuest) {
      steps.push({
        id: "guest-signup",
        icon: UserPlus,
        title: "You're browsing as a guest",
        body: "Create a free account to save opportunities, log hours across devices and export your activity list.",
        cta: "Create free account",
        href: "/auth?mode=signup",
      });
    } else {
      if (!hasLocation)
        steps.push({
          id: "location",
          icon: MapPin,
          title: "Add your city or school",
          body: "We'll use it to surface clinical opportunities near you.",
          cta: "Update profile",
          href: "/settings",
          setup: true,
        });
      if (savedCount === 0)
        steps.push({
          id: "first-save",
          icon: Bookmark,
          title: "Save your first opportunity",
          body: "Browse hospitals, clinics, hospices and EMT programs, then track them here.",
          cta: "Explore opportunities",
          href: "/opportunities",
          setup: true,
        });
      if (totalHours === 0)
        steps.push({
          id: "first-hours",
          icon: Clock,
          title: "Log your first clinical hours",
          body: "It takes 30 seconds. Every session builds your AMCAS Work & Activities.",
          cta: "Log hours",
          href: "/hours?log=1",
          setup: true,
        });
      if (reflectionCount === 0)
        steps.push({
          id: "first-reflection",
          icon: NotebookPen,
          title: "Write a short reflection",
          body: "What happened, what stood out, what you learned. Future you will thank you at essay time.",
          cta: "Open journal",
          href: "/hours",
          setup: true,
        });
      if (!isPremium)
        steps.push({
          id: "premium",
          icon: Sparkles,
          title: "Turn your hours into an application",
          body: "Premium adds the AMCAS writer, reflections and school list tools. Searching and tracking stay free.",
          cta: "See Premium",
          href: "/premium",
          tone: "premium",
        });
      steps.push({
        id: "feedback",
        icon: MessageCircle,
        title: "Help us improve ClinicalHours",
        body: "What should we fix, add or make easier? We read every message.",
        cta: "Send feedback",
        href: "/contact?intent=student-feedback",
      });
    }
    return steps.find((s) => !isDismissed(s.id)) ?? null;
  }, [isGuest, hasLocation, savedCount, totalHours, reflectionCount, isPremium]);

  if (!step || hidden) return null;

  const premium = step.tone === "premium";
  const Icon = step.icon;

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
    <section
      aria-label="Next step"
      className={cn(
        "relative flex flex-col gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center sm:gap-5 sm:p-6",
        premium ? "border-premium/25 bg-premium/[0.06]" : "border-primary/20 bg-primary/[0.06]",
      )}
    >
      <div
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border",
          premium ? "border-premium/30 bg-premium/10 text-premium" : "border-primary/30 bg-primary/10 text-brand-soft",
        )}
      >
        <Icon className="h-5 w-5" aria-hidden />
      </div>
      <div className="min-w-0 flex-1 pr-8 sm:pr-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="font-medium text-foreground">{step.title}</p>
          {step.setup && (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="flex gap-0.5" aria-hidden>
                {setupDone.map((d, i) => (
                  <span key={i} className={cn("h-1.5 w-4 rounded-full", d ? "bg-primary" : "bg-border-strong")} />
                ))}
              </span>
              {setupCount} of 4 set up
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
      </div>
      <Button asChild size="sm" variant={premium ? "outline" : "default"} className="shrink-0 gap-1.5 self-start sm:self-auto">
        <Link to={step.href}>
          {step.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </Button>
      <button
        type="button"
        onClick={dismiss}
        className="absolute right-3 top-3 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground sm:static sm:self-start"
        aria-label="Dismiss"
      >
        <X className="h-4 w-4" />
      </button>
    </section>
  );
}
