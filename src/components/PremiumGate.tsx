import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { useAuth } from "@/hooks/useAuth";
import { useEmailVerified } from "@/hooks/useEmailVerified";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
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

  const text = label ?? (user ? `Get Premium, ${PREMIUM_PRICE_LABEL}` : "Create a free account");

  return (
    <>
      {user && needsVerification ? (
        <Button size={size} variant={variant} className={className} onClick={() => setVerificationGateOpen(true)}>
          {text}
        </Button>
      ) : (
        <Button size={size} variant={variant} className={className} asChild>
          <Link to={user ? "/premium/purchase" : `/auth?redirect=${encodeURIComponent(redirect)}`}>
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
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="flex flex-wrap divide-x divide-border">
        {[0, 1, 2].map((i) => (
          <div key={i} className="px-6 first:pl-0">
            <Skeleton className="h-6 w-16" />
            <Skeleton className="mt-2 h-3 w-24" />
          </div>
        ))}
      </div>
      <Skeleton className="h-64 rounded-lg" />
    </div>
  );
}

export function PremiumGate({
  children,
  featureName = "This feature",
  description = "It's one of the Premium writing tools. Finding opportunities and logging hours stay free.",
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
    // Preview and lock panel share one grid cell, so the gate is as tall as whichever is taller.
    <div className={cn("relative isolate", hasPreview && "grid")}>
      {hasPreview && (
        <div aria-hidden="true" className="pointer-events-none select-none opacity-40 blur-[2px] [grid-area:1/1]">
          {previewContent}
        </div>
      )}
      <div
        className={cn(
          "flex justify-center",
          hasPreview ? "items-start px-2 py-6 [grid-area:1/1] sm:items-center sm:px-4" : "py-6",
        )}
      >
        <div className="w-full max-w-md rounded-lg border border-border bg-surface p-6 shadow-md sm:p-8">
          <Badge variant="premium" className="text-[0.8125rem] leading-[1.45]">Premium</Badge>
          <h2 className="mt-3 font-sans text-h3 font-semibold text-foreground">{featureName} is a Premium tool</h2>
          <p className="mt-2 text-ui text-muted-foreground">{description}</p>
          {highlights && highlights.length > 0 && (
            <ul className="mt-4 space-y-2">
              {highlights.map((h) => (
                <li key={h} className="flex items-start gap-2 text-ui text-foreground">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={1.75} aria-hidden="true" />
                  {h}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6 flex flex-col items-start gap-3">
            <UpgradeButton />
            <Link to="/premium" className="link text-ui">
              {user ? "Compare Free and Premium" : `See what Premium includes (${PREMIUM_PRICE_LABEL})`}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PremiumBadge({ className }: { className?: string }) {
  return (
    <Badge variant="premium" className={cn("text-[0.8125rem] leading-[1.45]", className)}>
      Premium
    </Badge>
  );
}

export function UpgradeCTA({
  message = "The writing tools are part of Premium",
  detail = "AMCAS Activity Writer, AAMC Competency Tracker, Secondary Essay Coach and reflections on each session.",
}: {
  message?: string;
  detail?: string;
}) {
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4 sm:flex-row sm:items-center sm:p-6">
      <div className="min-w-0 flex-1">
        <p className="text-ui font-semibold text-foreground">{message}</p>
        <p className="mt-0.5 text-meta text-muted-foreground">{detail}</p>
      </div>
      <UpgradeButton size="sm" variant="outline" label="See Premium" className="shrink-0 self-start sm:self-center" />
    </div>
  );
}
