import { useState, useEffect, useRef, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { Reveal } from "@/components/layout/Reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { PREMIUM_PRICE_LABEL } from "@/components/PremiumGate";
import { useAuth } from "@/hooks/useAuth";
import { useEmailVerified } from "@/hooks/useEmailVerified";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { supabase } from "@/integrations/supabase/client";
import { trackCheckoutStarted } from "@/lib/tracking";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  Sparkles,
  Check,
  CheckCircle2,
  XCircle,
  Loader2,
  AlertTriangle,
  Clock,
  FileText,
  Target,
  PenTool,
  Link2,
  Lock,
  type LucideIcon,
} from "lucide-react";

/** What Premium unlocks. Mirrors the gates in PremiumGate, HourTracker and directLinkQuota. */
const FEATURES: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: FileText, title: "AMCAS Activity Writer", text: "AI first drafts for 700-character descriptions and Most Meaningful essays." },
  { icon: Target, title: "AAMC Competency Tracker", text: "Coverage and gaps across the 17 competencies, from your reflections." },
  { icon: PenTool, title: "Secondary Essay Coach", text: "Classify prompts and find matching stories in your reflections." },
  { icon: Clock, title: "Journal reflections", text: "Structured reflections and the activity breakdown in the hours tracker." },
  { icon: Link2, title: "Unlimited application-link finder", text: "Free accounts get one lookup a day." },
];

/** Centered status card used by every non-offer state. */
function StatusCard({
  icon: Icon,
  tone = "default",
  title,
  children,
  spin,
}: {
  icon: LucideIcon;
  tone?: "default" | "premium" | "success" | "warning";
  title: ReactNode;
  children?: ReactNode;
  spin?: boolean;
}) {
  const toneClass = {
    default: "border-border bg-surface-raised text-muted-foreground",
    premium: "border-premium/25 bg-premium/10 text-premium",
    success: "border-success/25 bg-success/10 text-success",
    warning: "border-warning/25 bg-warning/10 text-warning",
  }[tone];
  return (
    <div className="flex min-h-[60dvh] items-center justify-center">
      <Reveal immediate className="w-full max-w-md">
        <div className="rounded-2xl border border-border bg-card p-7 text-center shadow-elev-md sm:p-8">
          <div className={cn("mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl border", toneClass)}>
            <Icon className={cn("h-6 w-6", spin && "animate-spin")} aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
          {children}
        </div>
      </Reveal>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <PageShell>
      <SEO title="Upgrade to Premium" path="/premium/purchase" noindex />
      {children}
    </PageShell>
  );
}

function formatDate(isoString: string): string {
  return new Date(isoString).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export default function PremiumPurchase() {
  const { user } = useAuth();
  const { needsVerification, loading: verificationLoading } = useEmailVerified();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const success = searchParams.get("success") === "true";
  const canceled = searchParams.get("canceled") === "true";

  const { isPremium, isLoading, premiumExpiresAt, stripeSubscriptionId, refetch } =
    usePremiumStatus();

  // Checkout loading state
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Cancel flow state
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [canceledExpiresAt, setCanceledExpiresAt] = useState<string | null>(null);

  // Post-purchase polling — wait for webhook to flip is_premium
  const [activating, setActivating] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollCountRef = useRef(0);

  useEffect(() => {
    if (!success) return;

    // If premium is already active (fast webhook), no polling needed
    if (isPremium && !isLoading) return;

    // Start polling: check every 2s up to 10 attempts (20s)
    setActivating(true);
    pollCountRef.current = 0;

    pollRef.current = setInterval(async () => {
      pollCountRef.current += 1;
      await refetch();

      if (pollCountRef.current >= 10) {
        clearInterval(pollRef.current!);
        setActivating(false);
      }
    }, 2000);

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [success]);

  // Stop polling once isPremium flips true
  useEffect(() => {
    if (isPremium && pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
      setActivating(false);
    }
  }, [isPremium]);

  // Redirect unauthenticated users to sign in
  useEffect(() => {
    if (!isLoading && !user) {
      navigate("/auth");
    }
  }, [isLoading, user, navigate]);

  // Block checkout if unverified
  const canPurchase = user && !needsVerification;

  async function handleSubscribe() {
    if (needsVerification) return;
    setCheckoutLoading(true);
    setCheckoutError(null);
    trackCheckoutStarted("premium_monthly");
    try {
      const { data, error } = await supabase.functions.invoke("create-checkout-session", {
        body: {},
      });
      if (error) throw error;
      if (!data?.url) throw new Error("No checkout URL returned");
      window.location.href = data.url;
    } catch (err) {
      console.error("Checkout error:", err);
      setCheckoutError(
        err instanceof Error ? err.message : "Something went wrong. Please try again."
      );
      setCheckoutLoading(false);
    }
  }

  async function handleCancelConfirm() {
    setCancelLoading(true);
    setCancelError(null);
    try {
      const { data, error } = await supabase.functions.invoke("cancel-subscription", {
        body: {},
      });
      if (error) throw error;
      if (!data?.expiresAt) throw new Error("Unexpected response from server");
      setCanceledExpiresAt(data.expiresAt);
      setShowCancelConfirm(false);
      await refetch();
    } catch (err) {
      console.error("Cancel error:", err);
      setCancelError(
        err instanceof Error ? err.message : "Something went wrong. Please try again."
      );
    } finally {
      setCancelLoading(false);
    }
  }


  // ─── Unverified: block purchase ────────────────────────────────────────────────
  if (user && !verificationLoading && needsVerification) {
    return (
      <Shell>
        <StatusCard icon={AlertTriangle} tone="warning" title="Verify your email first">
          <p className="mt-2 text-sm text-muted-foreground">
            Please verify your email address before purchasing Premium. Check your inbox for the verification link.
          </p>
          <p className="mt-3 text-xs text-warning">Verify within 24 hours or your account will be deleted.</p>
          <Button className="mt-6 w-full" asChild>
            <Link to="/check-email">Go to verification</Link>
          </Button>
        </StatusCard>
      </Shell>
    );
  }

  // ─── Loading ────────────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <Shell>
        <div className="mx-auto max-w-md space-y-4 py-10" aria-busy="true" aria-label="Loading">
          <Skeleton className="mx-auto h-8 w-2/3" />
          <Skeleton className="mx-auto h-4 w-1/2" />
          <Skeleton className="h-80 rounded-2xl" />
        </div>
      </Shell>
    );
  }

  // ─── State B: Purchase success ───────────────────────────────────────────────
  if (success) {
    if (activating && !isPremium) {
      return (
        <Shell>
          <StatusCard icon={Loader2} spin tone="premium" title="Activating your subscription…">
            <p className="mt-2 text-sm text-muted-foreground">
              Payment received. Hang tight while we turn on Premium for your account.
            </p>
          </StatusCard>
        </Shell>
      );
    }
    return (
      <Shell>
        <StatusCard icon={CheckCircle2} tone="success" title="Welcome to Premium">
          <p className="mt-2 text-sm text-muted-foreground">Your subscription is active. Every Premium tool is unlocked.</p>
          <div className="mt-6 flex flex-col gap-2">
            <Button className="w-full" asChild>
              <Link to="/amcas">Open the AMCAS Activity Writer</Link>
            </Button>
            <Button variant="outline" className="w-full" asChild>
              <Link to="/dashboard">Go to dashboard</Link>
            </Button>
          </div>
        </StatusCard>
      </Shell>
    );
  }

  // ─── State C: Checkout canceled ──────────────────────────────────────────────
  if (canceled) {
    return (
      <Shell>
        <StatusCard icon={XCircle} title="Checkout canceled">
          <p className="mt-2 text-sm text-muted-foreground">No charges were made. You can subscribe anytime.</p>
          <div className="mt-6 flex flex-col gap-2">
            <Button className="w-full gap-2" onClick={handleSubscribe} disabled={checkoutLoading}>
              {checkoutLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Redirecting…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" /> Try again · {PREMIUM_PRICE_LABEL}
                </>
              )}
            </Button>
            <Button variant="outline" className="w-full" asChild>
              <Link to="/dashboard">Back to dashboard</Link>
            </Button>
          </div>
          {checkoutError && (
            <p role="alert" className="mt-4 text-sm text-destructive">
              {checkoutError}
            </p>
          )}
        </StatusCard>
      </Shell>
    );
  }

  // ─── State E: Premium active, cancellation pending ───────────────────────────
  if (isPremium && premiumExpiresAt) {
    const expiryInFuture = new Date(premiumExpiresAt) > new Date();
    if (expiryInFuture) {
      return (
        <Shell>
          <StatusCard icon={Sparkles} tone="premium" title="Premium is active">
            <p className="mt-2 text-sm font-medium text-foreground">Access until {formatDate(premiumExpiresAt)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Your subscription will not renew. Every Premium tool stays available until the end of your billing period.
            </p>
            <Button className="mt-6 w-full" asChild>
              <Link to="/dashboard">Back to dashboard</Link>
            </Button>
          </StatusCard>
        </Shell>
      );
    }
  }

  // ─── State D: Premium active, no pending cancellation ────────────────────────
  if (isPremium) {
    return (
      <Shell>
        <div className="flex min-h-[60dvh] items-center justify-center">
          <Reveal immediate className="w-full max-w-md">
            <div className="rounded-2xl border border-premium/25 bg-card p-7 shadow-elev-md sm:p-8">
              <div className="mb-6 flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-premium/25 bg-premium/10">
                  <Sparkles className="h-6 w-6 text-premium" aria-hidden="true" />
                </div>
                <div>
                  <h1 className="font-display text-lg font-semibold text-foreground">You're a Premium member</h1>
                  <p className="text-xs font-medium text-premium">All tools unlocked</p>
                </div>
              </div>

              <ul className="mb-7 space-y-2.5">
                {FEATURES.map((f) => (
                  <li key={f.title} className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                    <span className="text-sm text-foreground">{f.title}</span>
                  </li>
                ))}
              </ul>

              {canceledExpiresAt ? (
                <div className="mb-4 rounded-xl border border-border bg-surface-raised p-4 text-center">
                  <p className="mb-1 text-sm font-medium text-foreground">Membership canceled</p>
                  <p className="text-xs text-muted-foreground">You'll have Premium access until {formatDate(canceledExpiresAt)}.</p>
                </div>
              ) : showCancelConfirm ? (
                <div className="mb-4 rounded-xl border border-destructive/30 bg-destructive/[0.07] p-4">
                  <div className="mb-3 flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                    <p className="text-xs text-muted-foreground">
                      Your Premium access continues until the end of your current billing period. You will not be charged again.
                    </p>
                  </div>
                  {cancelError && (
                    <p role="alert" className="mb-3 text-xs text-destructive">
                      {cancelError}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <Button size="sm" variant="destructive" className="flex-1" onClick={handleCancelConfirm} disabled={cancelLoading}>
                      {cancelLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-label="Canceling" /> : "Yes, cancel"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1"
                      onClick={() => {
                        setShowCancelConfirm(false);
                        setCancelError(null);
                      }}
                      disabled={cancelLoading}
                    >
                      Keep Premium
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-col gap-2">
                <Button className="w-full" asChild>
                  <Link to="/dashboard">Back to dashboard</Link>
                </Button>
                {!canceledExpiresAt && !showCancelConfirm && stripeSubscriptionId && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full text-muted-foreground hover:text-destructive"
                    onClick={() => setShowCancelConfirm(true)}
                  >
                    Cancel membership
                  </Button>
                )}
              </div>
            </div>
          </Reveal>
        </div>
      </Shell>
    );
  }

  // ─── State A: Not premium — show upgrade offer ────────────────────────────────
  return (
    <Shell>
      <div className="mx-auto grid max-w-5xl items-start gap-8 py-2 lg:grid-cols-[1fr_minmax(0,26rem)] lg:gap-12 lg:py-8">
        <Reveal immediate>
          <p className="eyebrow mb-3">ClinicalHours Premium</p>
          <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
            Turn your clinical hours into a stronger application
          </h1>
          <p className="mt-3 max-w-xl text-base text-muted-foreground sm:text-lg">
            Finding opportunities and logging hours stay free. Premium adds the writing tools for application season.
          </p>
          <ul className="mt-8 space-y-4">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-premium/20 bg-premium/10">
                  <f.icon className="h-4 w-4 text-premium" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">{f.title}</p>
                  <p className="text-sm text-muted-foreground">{f.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal immediate delay={0.08}>
          <div className="rounded-2xl border border-premium/30 bg-card p-6 shadow-elev-lg sm:p-7">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-foreground">Premium</h2>
              <Badge variant="premium" className="gap-1">
                <Sparkles className="h-3 w-3" aria-hidden="true" /> Monthly
              </Badge>
            </div>
            <p className="mt-4 flex items-baseline gap-1.5">
              <span className="font-display text-5xl font-bold tabular-nums tracking-tight text-foreground">$9.99</span>
              <span className="text-sm text-muted-foreground">per month</span>
            </p>
            <ul className="mt-5 space-y-2 border-t border-border pt-5 text-sm">
              {["Everything in Free", "All three writing tools", "Cancel anytime from this page"].map((t) => (
                <li key={t} className="flex items-center gap-2 text-foreground">
                  <Check className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  {t}
                </li>
              ))}
            </ul>

            {checkoutError && (
              <div role="alert" className="mt-5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3">
                <p className="text-xs text-destructive">{checkoutError}</p>
              </div>
            )}

            <Button className="mt-6 w-full gap-2" size="lg" onClick={handleSubscribe} disabled={checkoutLoading || !canPurchase}>
              {checkoutLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Redirecting to checkout…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" /> Subscribe · {PREMIUM_PRICE_LABEL}
                </>
              )}
            </Button>

            {!user && (
              <p className="mt-3 text-center text-xs text-muted-foreground">
                <Link to="/auth?redirect=%2Fpremium%2Fpurchase" className="text-brand-soft underline underline-offset-2">
                  Sign in
                </Link>{" "}
                to subscribe.
              </p>
            )}

            <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
              <Lock className="h-3 w-3" aria-hidden="true" /> Secure payment through Stripe. Cancel anytime.
            </p>
          </div>
          <p className="mt-4 text-center text-xs text-muted-foreground">
            <Link to="/premium" className="hover:text-foreground hover:underline">
              Compare Free and Premium
            </Link>
          </p>
        </Reveal>
      </div>
    </Shell>
  );
}
