import { useState, useEffect, useRef, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { SummaryList } from "@/components/layout/SummaryList";
import { Skeleton } from "@/components/ui/skeleton";
import { PREMIUM_PRICE_LABEL } from "@/components/PremiumGate";
import { useAuth } from "@/hooks/useAuth";
import { useEmailVerified } from "@/hooks/useEmailVerified";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { supabase } from "@/integrations/supabase/client";
import { trackCheckoutStarted } from "@/lib/tracking";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Check, CheckCircle2, XCircle, Loader2, AlertTriangle, type LucideIcon } from "lucide-react";

/** What Premium unlocks. Mirrors the gates in PremiumGate, HourTracker and directLinkQuota. */
const FEATURES: Array<{ title: string; text: string }> = [
  { title: "AMCAS Activity Writer", text: "AI first drafts of 700-character descriptions and Most Meaningful essays." },
  { title: "AAMC Competency Tracker", text: "Which of the 17 competencies your reflections cover, and which they don't." },
  { title: "Secondary Essay Coach", text: "Sorts a prompt into a common type and finds matching stories in your reflections." },
  { title: "Reflections in the hours tracker", text: "A structured reflection on each session you log." },
  { title: "Unlimited application-link finder", text: "Free accounts get one lookup a day." },
];

/** Centered status panel used by every non-offer state. The icon is a status signal, not decoration. */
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
    default: "text-muted-foreground",
    premium: "text-premium",
    success: "text-success",
    warning: "text-warning",
  }[tone];
  return (
    <div className="flex min-h-[60dvh] items-center justify-center">
      <div className="w-full max-w-md rounded-lg border border-border bg-surface p-6 sm:p-8">
        <Icon className={cn("mb-4 h-6 w-6", toneClass, spin && "animate-spin")} strokeWidth={1.75} aria-hidden="true" />
        <h1 className="font-display text-[1.75rem] font-medium leading-[1.15] tracking-[-0.02em] text-foreground">
          {title}
        </h1>
        {children}
      </div>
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
          <p className="mt-2 text-ui text-muted-foreground">
            You need a verified email before you can buy Premium. The link is in the email we sent when you signed up.
          </p>
          <p className="mt-3 text-ui font-medium text-warning">
            Verify within 24 hours or your account will be deleted.
          </p>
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
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-80 rounded-lg" />
        </div>
      </Shell>
    );
  }

  // ─── State B: Purchase success ───────────────────────────────────────────────
  if (success) {
    if (activating && !isPremium) {
      return (
        <Shell>
          <StatusCard icon={Loader2} spin tone="premium" title="Turning on Premium…">
            <p className="mt-2 text-ui text-muted-foreground">
              Your payment went through. This usually takes a few seconds.
            </p>
          </StatusCard>
        </Shell>
      );
    }
    return (
      <Shell>
        <StatusCard icon={CheckCircle2} tone="success" title="Premium is on">
          <p className="mt-2 text-ui text-muted-foreground">
            Your subscription is active and all three writing tools are open to you.
          </p>
          <div className="mt-6 flex flex-col gap-2">
            <Button className="w-full" asChild>
              <Link to="/amcas">Start an AMCAS draft</Link>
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
          <p className="mt-2 text-ui text-muted-foreground">You weren't charged. You can subscribe whenever you're ready.</p>
          <div className="mt-6 flex flex-col gap-2">
            <Button className="w-full gap-2" onClick={handleSubscribe} disabled={checkoutLoading}>
              {checkoutLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Redirecting…
                </>
              ) : (
                <>Try again, {PREMIUM_PRICE_LABEL}</>
              )}
            </Button>
            <Button variant="outline" className="w-full" asChild>
              <Link to="/dashboard">Back to dashboard</Link>
            </Button>
          </div>
          {checkoutError && (
            <p role="alert" className="mt-4 text-ui text-destructive">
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
          <StatusCard icon={CheckCircle2} tone="premium" title="Premium is active">
            <p className="mt-2 text-ui font-medium text-foreground">Access until {formatDate(premiumExpiresAt)}</p>
            <p className="mt-1 text-ui text-muted-foreground">
              Your subscription won't renew. The writing tools stay open until the end of the billing period.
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
          <div className="w-full max-w-md rounded-lg border border-border bg-surface p-6 sm:p-8">
            <h1 className="font-display text-[1.75rem] font-medium leading-[1.15] tracking-[-0.02em] text-foreground">
              Your Premium membership
            </h1>
            <p className="mt-1 text-ui text-muted-foreground">
              <span className="tabular-nums">{PREMIUM_PRICE_LABEL.replace("/month", " a month")}</span>, billed through
              Stripe.
            </p>

            <ul className="my-6 divide-y divide-border border-y border-border">
              {FEATURES.map((f) => (
                <li key={f.title} className="flex items-center gap-2 py-2.5">
                  <Check className="h-4 w-4 shrink-0 text-success" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-ui text-foreground">{f.title}</span>
                </li>
              ))}
            </ul>

            {canceledExpiresAt ? (
              <div className="inset-text mb-6">
                <p className="text-ui font-semibold text-foreground">Membership canceled</p>
                <p className="text-ui text-muted-foreground">
                  You'll have Premium until {formatDate(canceledExpiresAt)}.
                </p>
              </div>
            ) : showCancelConfirm ? (
              <div className="mb-6 rounded-r-md border-l-4 border-destructive bg-destructive-soft p-4">
                <p className="text-ui font-semibold text-foreground">Cancel Premium?</p>
                <p className="mt-1 text-ui text-foreground">
                  You keep access until the end of this billing period and won't be charged again.
                </p>
                {cancelError && (
                  <p role="alert" className="mt-2 flex items-start gap-1.5 text-ui text-destructive">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    {cancelError}
                  </p>
                )}
                <div className="mt-3 flex gap-2">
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
        </div>
      </Shell>
    );
  }

  // ─── State A: Not premium — show upgrade offer ────────────────────────────────
  return (
    <Shell>
      <div className="mx-auto grid max-w-5xl items-start gap-8 py-2 lg:grid-cols-[1fr_minmax(0,26rem)] lg:gap-12 lg:py-8">
        <div>
          <h1 className="font-display text-[1.875rem] font-medium leading-[1.1] tracking-[-0.022em] text-foreground sm:text-h1">
            Get the Premium writing tools
          </h1>
          <p className="mt-3 max-w-xl text-body-lg text-muted-foreground">
            Searching, saving and logging hours stay free either way. This is what you add.
          </p>
          <SummaryList
            className="mt-8"
            items={FEATURES.map((f) => ({ label: f.title, value: <span className="text-muted-foreground">{f.text}</span> }))}
          />
        </div>

        <div>
          <div className="rounded-lg border border-border bg-surface p-6 sm:p-8">
            <h2 className="font-sans text-h4 font-semibold text-foreground">Premium, monthly</h2>
            <p className="mt-4 flex items-baseline gap-2">
              <span className="text-h1 font-semibold tabular-nums text-foreground">
                {PREMIUM_PRICE_LABEL.split("/")[0]}
              </span>
              <span className="text-ui text-muted-foreground">a month</span>
            </p>
            <ul className="mt-5 space-y-2 border-t border-border pt-5 text-ui">
              {["All three writing tools", "Reflections in the hours tracker", "Cancel from this page whenever you want"].map((t) => (
                <li key={t} className="flex items-center gap-2 text-foreground">
                  <Check className="h-4 w-4 shrink-0 text-success" strokeWidth={1.75} aria-hidden="true" />
                  {t}
                </li>
              ))}
            </ul>

            {checkoutError && (
              <div role="alert" className="mt-5 rounded-r-md border-l-4 border-destructive bg-destructive-soft px-4 py-3">
                <p className="text-ui text-destructive">{checkoutError}</p>
              </div>
            )}

            <Button className="mt-6 w-full gap-2" onClick={handleSubscribe} disabled={checkoutLoading || !canPurchase}>
              {checkoutLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Redirecting to checkout…
                </>
              ) : (
                <>Subscribe, {PREMIUM_PRICE_LABEL}</>
              )}
            </Button>

            {!user && (
              <p className="mt-3 text-ui text-muted-foreground">
                <Link to="/auth?redirect=%2Fpremium%2Fpurchase" className="link">
                  Sign in
                </Link>{" "}
                to subscribe.
              </p>
            )}

            <p className="mt-4 text-meta text-muted-foreground">
              You'll pay on Stripe's checkout page. We never see your card number.
            </p>
          </div>
          <p className="mt-4 text-ui">
            <Link to="/premium" className="link">
              Compare Free and Premium
            </Link>
          </p>
        </div>
      </div>
    </Shell>
  );
}
