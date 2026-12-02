import { useEffect } from "react";
import { usePath } from "@/components/profile/usePath";
import { applicationSystem } from "@/lib/path";
import { Link } from "react-router-dom";
import { Check, Minus } from "lucide-react";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";
import { RowList, Row } from "@/components/layout/RowList";
import { SummaryList } from "@/components/layout/SummaryList";
import { Callout } from "@/components/layout/Callout";
import { DataLabel } from "@/components/layout/DataLabel";
import { PREMIUM_PRICE_LABEL } from "@/components/PremiumGate";
import { TOOLS } from "@/components/tools/tools";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { useOpportunityCount } from "@/hooks/useOpportunityCount";
import { trackPremiumViewed } from "@/lib/tracking";

/** "$9.99" from "$9.99/month". */
const PRICE = PREMIUM_PRICE_LABEL.split("/")[0];

/**
 * Feature rows mirror what the code actually gates:
 * - PremiumGate: /amcas, /competencies, /secondaries
 * - HourTracker: structured reflections need Premium (logging, breakdown and export are free)
 * - FindApplicationButton / directLinkQuota: 1 application-link lookup per day free, unlimited on Premium
 */
function useFeatureRows(countLabel: string) {
  const sys = applicationSystem(usePath());
  return [
    { label: `Search ${countLabel} clinical opportunities and the map`, free: true, premium: true },
    { label: "Save opportunities and track who you've contacted", free: true, premium: true },
    { label: `Clinical hours tracker with ${sys.named ? `${sys.name} and ` : ""}CSV export`, free: true, premium: true },
    { label: "Application cost calculator", free: true, premium: true },
    { label: "Application-link finder", free: "1 lookup a day", premium: "Unlimited" },
    { label: "Structured reflections on each logged session", free: false, premium: true },
    { label: "AMCAS Activity Writer (AI first drafts)", free: false, premium: true },
    { label: "AAMC Competency Tracker", free: false, premium: true },
    { label: "Secondary Essay Coach", free: false, premium: true },
  ] as Array<{ label: string; free: boolean | string; premium: boolean | string }>;
}

function Cell({ value }: { value: boolean | string }) {
  if (typeof value === "string") {
    return <span className="text-ui text-foreground">{value}</span>;
  }
  return value ? (
    <span className="inline-flex items-center gap-1.5 text-ui text-foreground">
      <Check className="h-4 w-4 text-success" strokeWidth={1.75} aria-hidden="true" />
      Included
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-ui text-muted-foreground">
      <Minus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      Not included
    </span>
  );
}

const PREMIUM_TOOLS = TOOLS.filter((t) => t.tier === "premium");

function PrimaryCta({ isPremium, signedIn }: { isPremium: boolean; signedIn: boolean }) {
  if (isPremium) {
    return (
      <Button variant="outline" asChild>
        <Link to="/premium/purchase">Manage membership</Link>
      </Button>
    );
  }
  return (
    <Button asChild>
      <Link to={signedIn ? "/premium/purchase" : "/auth?redirect=%2Fpremium%2Fpurchase"}>
        {signedIn ? `Get Premium, ${PREMIUM_PRICE_LABEL}` : "Create a free account"}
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
    <PageShell>
      <div className="mx-auto w-full max-w-page">
        <SEO
          title="ClinicalHours Premium"
          description={`ClinicalHours is free for finding opportunities and tracking hours. Premium (${PREMIUM_PRICE_LABEL}) adds the AMCAS Activity Writer, AAMC Competency Tracker, Secondary Essay Coach and structured reflections.`}
          path="/premium"
        />

        {isPremium && (
          <Callout variant="info" className="mb-8">
            Premium is active on your account. Every writing tool is open to you.
          </Callout>
        )}

        <PageHeader
          title="Finding and logging hours is free. Premium is for writing about them."
          description={`Premium is ${PRICE} a month. You don't need it to search, save, track or export your hours. It adds three writing tools for application season.`}
          actions={<PrimaryCta isPremium={isPremium} signedIn={!!user} />}
        />

        {/* Comparison */}
        <Section spacing="none" className="pb-12" aria-labelledby="compare">
          <SectionHeading id="compare" title="What each plan includes" />
          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full min-w-[34rem] text-ui">
              <caption className="sr-only">Free and Premium features</caption>
              <thead>
                <tr className="border-b border-border bg-surface-sunken text-meta text-muted-foreground">
                  <th scope="col" className="px-4 py-3 text-left font-medium">
                    Feature
                  </th>
                  <th scope="col" className="w-36 px-4 py-3 text-left font-medium">
                    Free
                  </th>
                  <th scope="col" className="w-36 px-4 py-3 text-left font-medium">
                    Premium
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr>
                  <th scope="row" className="px-4 py-3 text-left font-semibold text-foreground">
                    Price
                  </th>
                  <td className="px-4 py-3 tabular-nums text-foreground">$0</td>
                  <td className="px-4 py-3 tabular-nums text-foreground">{PRICE} a month</td>
                </tr>
                {rows.map((r) => (
                  <tr key={r.label}>
                    <th scope="row" className="px-4 py-3 text-left font-normal text-foreground">
                      {r.label}
                    </th>
                    <td className="px-4 py-3">
                      <Cell value={r.free} />
                    </td>
                    <td className="px-4 py-3">
                      <Cell value={r.premium} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        {/* The tools */}
        <Section spacing="sm" divider aria-labelledby="premium-tools">
          <SectionHeading
            id="premium-tools"
            title="The three writing tools"
            description="Each one reads the activities and reflections you've logged here, so the more you log, the more they have to work with."
          />
          <RowList aria-labelledby="premium-tools">
            {PREMIUM_TOOLS.map((tool) => (
              <Row
                key={tool.id}
                to={tool.href}
                titleAs="h3"
                title={tool.name}
                description={tool.description}
                trailing={<DataLabel className="whitespace-nowrap">{tool.dataLabel}</DataLabel>}
              />
            ))}
          </RowList>
          <p className="mt-4 max-w-prose text-ui text-muted-foreground">
            The AMCAS writer gives you a first draft, not a finished essay. Rewrite it in your own words and check every
            detail before you submit.
          </p>
        </Section>

        {/* Billing */}
        <Section spacing="sm" divider aria-labelledby="billing">
          <SectionHeading id="billing" title="How billing works" />
          <SummaryList
            className="max-w-3xl"
            items={[
              { label: "Price", value: <span className="tabular-nums">{PRICE} a month</span> },
              { label: "Payment", value: "Card checkout through Stripe. We never see your card number." },
              {
                label: "Cancelling",
                value: "Cancel from your membership page. You keep Premium until the end of the billing period you paid for, and you aren't charged again.",
              },
            ]}
          />
          <p className="mt-8 text-ui text-muted-foreground">
            {isPremium ? (
              <>
                Need to change something?{" "}
                <Link to="/premium/purchase" className="link">
                  Manage your membership
                </Link>
                .
              </>
            ) : (
              <>
                Not sure yet? Use the free tools while you build hours and come back when you start writing.{" "}
                <Link to="/tools" className="link">
                  See all tools
                </Link>
                .
              </>
            )}
          </p>
        </Section>
      </div>
    </PageShell>
  );
};

export default Premium;
