import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Lock, Minus, ShieldCheck, Sparkles } from "lucide-react";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";
import { Reveal, RevealGroup, RevealItem } from "@/components/layout/Reveal";
import { PREMIUM_PRICE_LABEL } from "@/components/PremiumGate";
import { TOOLS } from "@/components/tools/tools";
import { AmcasPreview, CompetencyPreview, SecondaryPreview } from "@/components/tools/ToolPreviews";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/useAuth";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { useOpportunityCount } from "@/hooks/useOpportunityCount";
import { trackPremiumViewed } from "@/lib/tracking";
import { cn } from "@/lib/utils";

/**
 * Feature rows mirror what the code actually gates:
 * - PremiumGate: /amcas, /competencies, /secondaries
 * - HourTracker: structured reflections need Premium (logging, breakdown and export are free)
 * - FindApplicationButton / directLinkQuota: 1 application-link lookup per day free, unlimited on Premium
 */
function useFeatureRows(countLabel: string) {
  return [
    { label: `Search ${countLabel} clinical opportunities and the map`, free: true, premium: true },
    { label: "Save opportunities and track your outreach", free: true, premium: true },
    { label: "Clinical hours tracker with AMCAS and CSV export", free: true, premium: true },
    { label: "Application cost calculator", free: true, premium: true },
    { label: "Structured reflections on each logged session", free: false, premium: true },
    { label: "AMCAS Activity Writer (AI drafts)", free: false, premium: true },
    { label: "AAMC Competency Tracker", free: false, premium: true },
    { label: "Secondary Essay Coach", free: false, premium: true },
    { label: "Application-link finder", free: "1 lookup a day", premium: "Unlimited" },
  ] as Array<{ label: string; free: boolean | string; premium: boolean | string }>;
}

function Cell({ value, premium }: { value: boolean | string; premium?: boolean }) {
  if (typeof value === "string") {
    return (
      <span className={cn("text-xs sm:text-sm", premium ? "text-foreground" : "text-muted-foreground")}>{value}</span>
    );
  }
  return value ? (
    <Check className={cn("mx-auto h-4 w-4", premium ? "text-premium" : "text-success")} aria-label="Included" />
  ) : (
    <Minus className="mx-auto h-4 w-4 text-muted-foreground/50" aria-label="Not included" />
  );
}

const PREMIUM_TOOLS = TOOLS.filter((t) => t.tier === "premium");
const PREVIEWS: Record<string, ReactNode> = {
  amcas: <AmcasPreview className="h-full" />,
  competencies: <CompetencyPreview className="h-full" />,
  secondaries: <SecondaryPreview className="h-full" />,
};

function PrimaryCta({
  isPremium,
  signedIn,
  size = "lg",
}: {
  isPremium: boolean;
  signedIn: boolean;
  size?: "lg" | "default";
}) {
  if (isPremium) {
    return (
      <Button size={size} variant="outline" asChild>
        <Link to="/premium/purchase">Manage membership</Link>
      </Button>
    );
  }
  return (
    <Button size={size} className="gap-2" asChild>
      <Link to={signedIn ? "/premium/purchase" : "/auth?redirect=%2Fpremium%2Fpurchase"}>
        <Sparkles className="h-4 w-4" aria-hidden="true" />
        {signedIn ? `Upgrade · ${PREMIUM_PRICE_LABEL}` : "Create a free account"}
      </Link>
    </Button>
  );
}

const Premium = () => {
  const { user } = useAuth();
  const { isPremium } = usePremiumStatus();
  const opportunityCount = useOpportunityCount();
  const countLabel = opportunityCount > 0 ? opportunityCount.toLocaleString("en-US") : "thousands of";
  const rows = useFeatureRows(countLabel);

  useEffect(() => {
    trackPremiumViewed({ source: "premium_page" });
  }, []);

  return (
    <PageShell background="aurora">
      <div className="mx-auto w-full max-w-6xl">
        <SEO
          title="ClinicalHours Premium"
          description={`ClinicalHours is free for finding opportunities and tracking hours. Premium (${PREMIUM_PRICE_LABEL}) adds the AMCAS Activity Writer, AAMC Competency Tracker, Secondary Essay Coach and structured reflections.`}
          path="/premium"
        />

        {isPremium && (
          <div className="mb-8 flex items-center gap-2 rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm text-foreground">
            <ShieldCheck className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            Premium is active. Every tool is unlocked.
          </div>
        )}

        <Reveal immediate>
          <PageHeader
            size="hero"
            align="center"
            eyebrow="ClinicalHours Premium"
            title={
              <>
                Free to find hours.
                <br className="hidden sm:block" /> <span className="text-gradient-brand">Premium</span> to write about
                them.
              </>
            }
            description="Searching opportunities, saving them and logging hours stay free. Premium adds writing tools that turn those hours into your application."
          />
        </Reveal>

        {/* Plans */}
        <RevealGroup className="mx-auto grid max-w-4xl gap-5 md:grid-cols-2" gap={0.08}>
          <RevealItem className="flex flex-col rounded-2xl border border-border bg-card p-6 shadow-elev-sm sm:p-7">
            <h2 className="font-display text-lg font-semibold text-foreground">Free</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Everything you need to find and track clinical experience.
            </p>
            <p className="mt-5 flex items-baseline gap-1.5">
              <span className="font-display text-4xl font-bold tabular-nums text-foreground">$0</span>
              <span className="text-sm text-muted-foreground">forever</span>
            </p>
            <ul className="mt-6 flex-1 space-y-2.5">
              {rows
                .filter((r) => r.free)
                .map((r) => (
                  <li key={r.label} className="flex items-start gap-2.5 text-sm text-foreground">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                    <span>
                      {r.label}
                      {typeof r.free === "string" && <span className="text-muted-foreground"> ({r.free})</span>}
                    </span>
                  </li>
                ))}
            </ul>
            <div className="mt-7">
              {user && isPremium ? (
                <Button variant="outline" className="w-full" asChild>
                  <Link to="/dashboard">Go to dashboard</Link>
                </Button>
              ) : user ? (
                <Button variant="outline" className="w-full" disabled>
                  Your current plan
                </Button>
              ) : (
                <Button variant="outline" className="w-full" asChild>
                  <Link to="/auth">Sign up free</Link>
                </Button>
              )}
            </div>
          </RevealItem>

          <RevealItem className="relative flex flex-col rounded-2xl border border-premium/30 bg-card p-6 shadow-elev-md sm:p-7">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-2xl bg-gradient-to-b from-premium/[0.07] to-transparent"
            />
            <div className="relative flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-foreground">Premium</h2>
              <Badge variant="premium" className="gap-1">
                <Sparkles className="h-3 w-3" aria-hidden="true" /> Writing tools
              </Badge>
            </div>
            <p className="relative mt-1 text-sm text-muted-foreground">
              Everything in Free, plus the tools that help you write your application.
            </p>
            <p className="relative mt-5 flex items-baseline gap-1.5">
              <span className="font-display text-4xl font-bold tabular-nums text-foreground">{PREMIUM_PRICE_LABEL.split("/")[0]}</span>
              <span className="text-sm text-muted-foreground">per month</span>
            </p>
            <ul className="relative mt-6 flex-1 space-y-2.5">
              <li className="flex items-start gap-2.5 text-sm font-medium text-foreground">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-premium" aria-hidden="true" />
                Everything in Free
              </li>
              {rows
                .filter((r) => r.free !== true)
                .map((r) => (
                  <li key={r.label} className="flex items-start gap-2.5 text-sm text-foreground">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-premium" aria-hidden="true" />
                    <span>
                      {r.label}
                      {typeof r.premium === "string" && (
                        <span className="text-muted-foreground"> ({r.premium.toLowerCase()})</span>
                      )}
                    </span>
                  </li>
                ))}
            </ul>
            <div className="relative mt-7 space-y-2">
              {isPremium ? (
                <Button variant="outline" className="w-full" asChild>
                  <Link to="/premium/purchase">Manage membership</Link>
                </Button>
              ) : (
                <Button className="w-full gap-2" asChild>
                  <Link to={user ? "/premium/purchase" : "/auth?redirect=%2Fpremium%2Fpurchase"}>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    {user ? "Upgrade to Premium" : "Sign up to upgrade"}
                  </Link>
                </Button>
              )}
              <p className="text-center text-xs text-muted-foreground">
                Billed monthly through Stripe. Cancel anytime.
              </p>
            </div>
          </RevealItem>
        </RevealGroup>

        {/* Gated tool previews */}
        <Section spacing="md" aria-labelledby="premium-tools">
          <SectionHeading
            id="premium-tools"
            align="center"
            eyebrow="What you unlock"
            title="Three writing tools built on your own hours"
            description="Each one uses the activities and reflections you log in ClinicalHours."
          />
          <RevealGroup className="grid gap-5 md:grid-cols-3" gap={0.06}>
            {PREMIUM_TOOLS.map((tool) => (
              <RevealItem key={tool.id} className="flex flex-col">
                <Link
                  to={tool.href}
                  className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-elev-sm transition-colors duration-200 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="relative h-56 overflow-hidden border-b border-border bg-surface p-4">
                    <div className={cn("h-full", !isPremium && "blur-[2px] saturate-50 opacity-60")}>
                      {PREVIEWS[tool.id]}
                    </div>
                    {!isPremium && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-premium/30 bg-surface/90 px-3 py-1.5 text-xs font-medium text-premium shadow-elev-sm backdrop-blur-sm">
                          <Lock className="h-3 w-3" aria-hidden="true" /> Premium
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <div className="mb-2 flex items-center gap-2">
                      <tool.icon className="h-4 w-4 text-premium" aria-hidden="true" />
                      <h3 className="font-display text-base font-semibold text-foreground">{tool.name}</h3>
                    </div>
                    <p className="flex-1 text-sm text-muted-foreground">{tool.description}</p>
                    <span className="mt-4 inline-flex items-center gap-1 text-sm text-brand-soft">
                      {isPremium ? "Open tool" : "Preview tool"}
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                </Link>
              </RevealItem>
            ))}
          </RevealGroup>
        </Section>

        {/* Comparison table */}
        <Section spacing="sm" divider aria-labelledby="compare">
          <SectionHeading id="compare" align="center" title="Compare plans" />
          <Reveal className="mx-auto max-w-3xl overflow-hidden rounded-2xl border border-border bg-card shadow-elev-sm">
            <table className="w-full text-sm">
              <caption className="sr-only">Free and Premium features</caption>
              <thead>
                <tr className="border-b border-border bg-surface-raised/60">
                  <th scope="col" className="px-4 py-3 text-left font-medium text-muted-foreground sm:px-5">
                    Feature
                  </th>
                  <th scope="col" className="w-24 px-2 py-3 text-center font-medium text-foreground sm:w-32">
                    Free
                  </th>
                  <th scope="col" className="w-24 px-2 py-3 text-center font-medium text-premium sm:w-32">
                    Premium
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.label}>
                    <th scope="row" className="px-4 py-3 text-left font-normal text-foreground sm:px-5">
                      {r.label}
                    </th>
                    <td className="px-2 py-3 text-center">
                      <Cell value={r.free} />
                    </td>
                    <td className="px-2 py-3 text-center">
                      <Cell value={r.premium} premium />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Reveal>
        </Section>

        <Section spacing="md" divider aria-labelledby="premium-cta">
          <Reveal className="mx-auto max-w-2xl text-center">
            <h2
              id="premium-cta"
              className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
            >
              {isPremium ? "You're all set" : "Start free. Upgrade when you start writing."}
            </h2>
            <p className="mt-3 text-muted-foreground">
              {isPremium
                ? "Every Premium tool is unlocked on your account."
                : "Use ClinicalHours free while you build hours, and upgrade when application season starts."}
            </p>
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <PrimaryCta isPremium={isPremium} signedIn={!!user} />
              <Button size="lg" variant="ghost" asChild>
                <Link to="/tools">See all tools</Link>
              </Button>
            </div>
          </Reveal>
        </Section>
      </div>
    </PageShell>
  );
};

export default Premium;
