import { Link } from "react-router-dom";
import { ArrowRight, Sparkles } from "lucide-react";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";
import { Reveal, RevealGroup, RevealItem } from "@/components/layout/Reveal";
import { TierBadge } from "@/components/tools/ToolLayout";
import { TOOLS, type ToolDef } from "@/components/tools/tools";
import { PREMIUM_PRICE_LABEL } from "@/components/PremiumGate";
import { Button } from "@/components/ui/button";
import { useOpportunityCount } from "@/hooks/useOpportunityCount";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { absoluteUrl } from "@/lib/site";
import { cn } from "@/lib/utils";

const FREE_TOOLS = TOOLS.filter((t) => t.tier !== "premium");
const PREMIUM_TOOLS = TOOLS.filter((t) => t.tier === "premium");

const DESCRIPTION =
  "Free tools for pre-med, pre-PA and pre-nursing students: find clinical opportunities, track clinical hours, export for AMCAS and estimate application costs. Premium adds AMCAS, competency and secondary-essay writing tools.";

function ToolCard({ tool, extra, locked }: { tool: ToolDef; extra?: string; locked?: boolean }) {
  const premium = tool.tier === "premium";
  return (
    <Link
      to={tool.href}
      className="group flex h-full flex-col rounded-2xl border border-border bg-card p-5 shadow-elev-sm transition-colors duration-200 hover:border-border-strong hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-6"
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border",
            premium
              ? "border-premium/25 bg-premium/10 text-premium"
              : "border-primary/25 bg-primary/10 text-brand-soft",
          )}
        >
          <tool.icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <TierBadge tier={tool.tier} />
      </div>
      <h3 className="font-display text-lg font-semibold text-foreground">{tool.name}</h3>
      <p className="mt-1 text-sm font-medium text-foreground/80">{tool.tagline}</p>
      <p className="mt-2 flex-1 text-sm text-muted-foreground">{extra ?? tool.description}</p>
      {tool.tierNote && <p className="mt-3 text-xs text-muted-foreground">{tool.tierNote}</p>}
      <span className="mt-5 inline-flex items-center gap-1 text-sm font-medium text-brand-soft">
        {locked ? "Preview" : "Open"}
        <ArrowRight
          className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </span>
    </Link>
  );
}

export default function Tools() {
  const count = useOpportunityCount();
  const { isPremium } = usePremiumStatus();
  const countText = count > 0 ? count.toLocaleString("en-US") : null;

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "ClinicalHours tools for pre-health students",
      itemListElement: TOOLS.map((t, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: t.name,
        url: absoluteUrl(t.href),
      })),
    },
  ];

  return (
    <PageShell background="aurora">
      <div className="mx-auto w-full max-w-6xl">
        <SEO
          title="Free tools for pre-med and pre-health students"
          description={DESCRIPTION}
          path="/tools"
          jsonLd={jsonLd}
        />

        <Reveal immediate>
          <PageHeader
            eyebrow="Tools"
            title="Tools for every step of your pre-health journey"
            description="Find clinical experience, log every hour, and plan your application. The core tools are free. Premium adds writing help for application season."
          />
        </Reveal>

        <Section spacing="none" className="pb-14 md:pb-20" aria-labelledby="free-tools">
          <SectionHeading
            id="free-tools"
            as="h2"
            eyebrow="Free"
            title="Find, track and plan"
            description="No credit card. Most work without an account."
          />
          <RevealGroup className="grid gap-4 sm:grid-cols-2" gap={0.05}>
            {FREE_TOOLS.map((tool) => (
              <RevealItem key={tool.id}>
                <ToolCard
                  tool={tool}
                  extra={
                    tool.id === "opportunities" && countText
                      ? `Search ${countText} hospitals, clinics, hospices and EMT programs by name, type and distance, then save the ones you want to track.`
                      : undefined
                  }
                />
              </RevealItem>
            ))}
          </RevealGroup>
          <p className="mt-5 text-sm text-muted-foreground">
            New to tracking hours?{" "}
            <Link to="/clinical-hours-tracker" className="text-brand-soft underline-offset-4 hover:underline">
              See how the free clinical hours tracker works
            </Link>
            .
          </p>
        </Section>

        <Section spacing="md" divider aria-labelledby="premium-tools">
          <SectionHeading
            id="premium-tools"
            eyebrow="Premium"
            title="Write about your experience"
            description="Writing tools that build on the activities and reflections you log."
            action={
              !isPremium ? (
                <Button variant="outline" className="gap-2" asChild>
                  <Link to="/premium">
                    <Sparkles className="h-4 w-4 text-premium" aria-hidden="true" />
                    Premium · {PREMIUM_PRICE_LABEL}
                  </Link>
                </Button>
              ) : undefined
            }
          />
          <RevealGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" gap={0.05}>
            {PREMIUM_TOOLS.map((tool) => (
              <RevealItem key={tool.id}>
                <ToolCard tool={tool} locked={!isPremium} />
              </RevealItem>
            ))}
          </RevealGroup>
        </Section>
      </div>
    </PageShell>
  );
}
