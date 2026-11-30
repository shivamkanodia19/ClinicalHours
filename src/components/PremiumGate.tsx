import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Check, Lock, Sparkles } from "lucide-react";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { useAuth } from "@/hooks/useAuth";
import { useEmailVerified } from "@/hooks/useEmailVerified";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { VerificationGate } from "@/components/VerificationGate";
import { trackPremiumViewed } from "@/lib/tracking";
import { cn } from "@/lib/utils";

/** Single source for the price shown in upsells. Must match the Stripe price used by create-checkout-session. */
export const PREMIUM_PRICE_LABEL = "$9.99/month";

interface PremiumGateProps {
  children: ReactNode;
  featureName?: string;
  description?: string;
  /** Render `previewContent` blurred behind the lock card. */
  showPreview?: boolean;
  previewContent?: ReactNode;
  /** Short bullets of what the feature does, shown in the lock card. */
  highlights?: string[];
}

/** Upgrade (or sign-up) button that respects the email-verification requirement. */
function UpgradeButton({
  size = "default",
  variant = "default",
  className,
  label,
  redirect = "/premium/purchase",
}: {
  size?: "sm" | "default" | "lg";
  variant?: "default" | "outline";
  className?: string;
  label?: string;
  redirect?: string;
}) {
  const { user } = useAuth();
  const { needsVerification } = useEmailVerified();
  const [verificationGateOpen, setVerificationGateOpen] = useState(false);

  const text = label ?? (user ? `Upgrade · ${PREMIUM_PRICE_LABEL}` : "Create a free account");

  return (
    <>
      {user && needsVerification ? (
        <Button size={size} variant={variant} className={cn("gap-2", className)} onClick={() => setVerificationGateOpen(true)}>
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {text}
        </Button>
      ) : (
        <Button size={size} variant={variant} className={cn("gap-2", className)} asChild>
          <Link to={user ? "/premium/purchase" : `/auth?redirect=${encodeURIComponent(redirect)}`}>
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {text}
          </Link>
        </Button>
      )}
      <VerificationGate open={verificationGateOpen} onOpenChange={setVerificationGateOpen} action="purchase Premium" />
    </>
  );
}

function GateSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[84px] rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}

export function PremiumGate({
  children,
  featureName = "This feature",
  description = "Upgrade to ClinicalHours Premium to unlock this and the other Premium tools.",
  showPreview = false,
  previewContent,
  highlights,
}: PremiumGateProps) {
  const { isPremium, isLoading } = usePremiumStatus();
  const { user } = useAuth();
  const tracked = useRef(false);
  const locked = !isLoading && !isPremium;

  useEffect(() => {
    if (locked && !tracked.current) {
      tracked.current = true;
      trackPremiumViewed({ source: `gate:${featureName}` });
    }
  }, [locked, featureName]);

  if (isLoading) return <GateSkeleton />;
  if (isPremium) return <>{children}</>;

  const hasPreview = showPreview && !!previewContent;

  return (
    // Preview and lock card share one grid cell, so the gate is as tall as whichever is taller.
    <div className={cn("relative isolate", hasPreview && "grid")}>
      {hasPreview && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none blur-[3px] saturate-50 opacity-50 mask-fade-b [grid-area:1/1]"
        >
          {previewContent}
        </div>
      )}
      <div
        className={cn(
          "flex justify-center",
          hasPreview ? "items-start px-2 py-6 [grid-area:1/1] sm:items-center sm:px-4" : "py-6",
        )}
      >
        <div className="w-full max-w-md rounded-2xl border border-premium/25 bg-surface/95 p-6 text-center shadow-elev-lg backdrop-blur-sm sm:p-8">
          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-premium/25 bg-premium/10">
            <Lock className="h-5 w-5 text-premium" aria-hidden="true" />
          </div>
          <h2 className="font-display text-xl font-semibold text-foreground">{featureName} is a Premium tool</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">{description}</p>
          {highlights && highlights.length > 0 && (
            <ul className="mx-auto mt-5 max-w-xs space-y-2 text-left">
              {highlights.map((h) => (
                <li key={h} className="flex items-start gap-2 text-sm text-foreground">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  {h}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6 flex flex-col items-center gap-3">
            <UpgradeButton className="w-full sm:w-auto" />
            <Link
              to="/premium"
              className="rounded-sm text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {user ? "Compare Free and Premium" : `See what Premium includes · ${PREMIUM_PRICE_LABEL}`}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PremiumBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-premium/30 bg-premium/10 px-2.5 py-0.5 text-xs font-medium text-premium",
        className,
      )}
    >
      <Sparkles className="h-3 w-3" aria-hidden="true" />
      Premium
    </span>
  );
}

export function UpgradeCTA({
  message = "Unlock the Premium tools",
  detail = "AMCAS Activity Writer, AAMC Competency Tracker, Secondary Essay Coach and journal reflections.",
}: {
  message?: string;
  detail?: string;
}) {
  return (
    <div className="rounded-2xl border border-premium/20 bg-premium/5 p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-premium/20 bg-premium/10">
            <Sparkles className="h-5 w-5 text-premium" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">{message}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>
          </div>
        </div>
        <UpgradeButton size="sm" variant="outline" label="Upgrade" className="shrink-0 self-start sm:self-center" />
      </div>
    </div>
  );
}
