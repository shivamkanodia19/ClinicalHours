import { Link } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";
import { RowList, Row } from "@/components/layout/RowList";
import { DataLabel } from "@/components/layout/DataLabel";
import { TOOLS, toolsForPath, type ToolDef } from "@/components/tools/tools";
import { usePath } from "@/components/profile/usePath";
import { applicationSystem, showsAmcasTools } from "@/lib/path";
import { PREMIUM_PRICE_LABEL } from "@/components/PremiumGate";
import { Badge } from "@/components/ui/badge";
import { useOpportunityCount } from "@/hooks/useOpportunityCount";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { absoluteUrl } from "@/lib/site";
import { MAP_AVAILABLE } from "@/lib/mapbox";

// Don't advertise the map while it can't render.
const isFree = (t: ToolDef) => t.tier !== "premium" && (t.id !== "map" || MAP_AVAILABLE);
const isPremiumTool = (t: ToolDef) => t.tier === "premium";

const DESCRIPTION =
  "Free tools for pre-med, pre-PA and pre-nursing students: find clinical opportunities, track clinical hours, export for AMCAS and estimate application costs. Premium adds AMCAS, competency and secondary-essay writing tools.";

/** Row title styled as an inline coral link (underlined at rest, thicker on row hover). */
function TaskTitle({ children }: { children: string }) {
  return (
    <span className="text-primary underline decoration-1 underline-offset-[0.16em] group-hover:text-primary-hover group-hover:decoration-[3px]">
      {children}
    </span>
  );
}

function ToolRow({ tool, label }: { tool: ToolDef; label: string }) {
  return (
    <Row
      to={tool.href}
      titleAs="h3"
      title={<TaskTitle>{tool.task}</TaskTitle>}
      description={tool.tagline}
      meta={tool.tierNote ? <span>{tool.tierNote}</span> : undefined}
      trailing={<DataLabel className="whitespace-nowrap text-right tabular-nums">{label}</DataLabel>}
    />
  );
}

export default function Tools() {
  const count = useOpportunityCount();
  const { isPremium } = usePremiumStatus();
  const path = usePath();
  const tools = toolsForPath(TOOLS, showsAmcasTools(path) ? "AMCAS" : applicationSystem(path).name, showsAmcasTools(path));
  const FREE_TOOLS = tools.filter(isFree);
  const PREMIUM_TOOLS = tools.filter(isPremiumTool);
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

  const labelFor = (tool: ToolDef) =>
    (tool.id === "opportunities" || tool.id === "map") && countText ? `${countText} sites` : tool.dataLabel;

  return (
    <PageShell>
      <div className="mx-auto w-full max-w-page">
        <SEO
          title="Free tools for pre-med and pre-health students"
          description={DESCRIPTION}
          path="/tools"
          jsonLd={jsonLd}
        />

        <PageHeader
          title="Tools for every step of pre-health"
          description="Find a place to volunteer, log the hours, and work out what applying will cost. Those are free. The writing tools for application season are Premium."
        />

        <Section spacing="none" className="pb-12" aria-labelledby="free-tools">
          <SectionHeading
            id="free-tools"
            title="Free tools"
            description="No credit card. You can use most of them without an account."
          />
          <RowList aria-labelledby="free-tools">
            {FREE_TOOLS.map((tool) => (
              <ToolRow key={tool.id} tool={tool} label={labelFor(tool)} />
            ))}
          </RowList>
          <p className="mt-4 text-ui text-muted-foreground">
            Haven't tracked hours before?{" "}
            <Link to="/clinical-hours-tracker" className="link">
              How the hours tracker works
            </Link>
            .
          </p>
        </Section>

        <Section spacing="sm" divider aria-labelledby="writing-tools">
          <SectionHeading
            id="writing-tools"
            title={
              <span className="inline-flex flex-wrap items-center gap-3">
                Writing tools
                <Badge variant="premium" className="font-sans tracking-normal text-[0.8125rem] leading-[1.45]">
                  Premium
                </Badge>
              </span>
            }
            description={`${PREMIUM_PRICE_LABEL.replace("/month", " a month")}, cancel any time. Each one works from the activities and reflections you've already logged.`}
            action={
              !isPremium ? (
                <Link to="/premium" className="link">
                  What's in Premium
                </Link>
              ) : undefined
            }
          />
          <RowList aria-labelledby="writing-tools">
            {PREMIUM_TOOLS.map((tool) => (
              <ToolRow key={tool.id} tool={tool} label={tool.dataLabel} />
            ))}
          </RowList>
          {!isPremium && (
            <p className="mt-4 text-ui text-muted-foreground">
              Open one without Premium and you'll see a preview and what it does before you pay anything.
            </p>
          )}
        </Section>
      </div>
    </PageShell>
  );
}
