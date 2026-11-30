import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";
import { RevealGroup, RevealItem } from "@/components/layout/Reveal";
import { Crumbs, FindNearYou } from "@/components/seo/SeoParts";
import { GUIDES } from "@/lib/seo/guideContent";
import { GUIDE_CATEGORY_ORDER, formatGuideDate, guidePath } from "@/lib/seo/guides";
import { breadcrumbJsonLd, collectionPageJsonLd, itemListJsonLd } from "@/lib/seo/jsonld";


const TITLE = "Guides for Pre-Med, Pre-PA & Pre-Nursing Students";
const DESCRIPTION =
  "Straight answers on clinical hours: how many you need, what counts, scribe vs EMT vs CNA, shadowing, PA patient care hours, AMCAS Work & Activities and more.";

/** /guides */
export default function GuidesIndex() {
  const groups = useMemo(() => {
    const map = new Map<string, typeof GUIDES>();
    for (const g of GUIDES) {
      const c = g.category ?? "More guides";
      map.set(c, [...(map.get(c) ?? []), g]);
    }
    return [...map.entries()].sort(
      (a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]),
    );
  }, []);

  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Guides", path: "/guides" },
  ];
  const jsonLd = [
    collectionPageJsonLd({ name: TITLE, description: DESCRIPTION, path: "/guides" }),
    breadcrumbJsonLd(crumbs),
    itemListJsonLd(GUIDES.map((g) => ({ name: g.title, path: guidePath(g.slug) })), "Guides"),
  ];

  return (
    <PageShell>
      <SEO title={TITLE} description={DESCRIPTION} path="/guides" jsonLd={jsonLd} />
      <PageHeader
        breadcrumbs={<Crumbs items={crumbs} />}
        eyebrow="Guides"
        title="Clinical hours, answered"
        description="Short, sourced guides for pre-med, pre-PA and pre-nursing students. Each one starts with the answer, then the detail."
      />

      {groups.map(([category, guides], gi) => (
        <Section key={category} spacing="sm" divider={gi > 0} aria-labelledby={`cat-${gi}`}>
          <SectionHeading id={`cat-${gi}`} title={category} />
          <RevealGroup className="grid gap-3 md:grid-cols-2" immediate={gi === 0}>
            {guides.map((g) => (
              <RevealItem key={g.slug}>
                <Link
                  to={guidePath(g.slug)}
                  className="group flex h-full flex-col rounded-2xl border border-border bg-surface p-5 shadow-elev-sm transition-colors hover:border-border-strong hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="font-display text-lg font-semibold text-foreground group-hover:text-brand-soft">
                    {g.title}
                  </span>
                  <span className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{g.description}</span>
                  <span className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                    <time dateTime={g.updated}>Updated {formatGuideDate(g.updated)}</time>
                    <ArrowRight
                      className="h-4 w-4 text-brand-soft transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </span>
                </Link>
              </RevealItem>
            ))}
          </RevealGroup>
        </Section>
      ))}

      <div className="mx-auto max-w-3xl">
        <FindNearYou />
      </div>
    </PageShell>
  );
}

function rank(c: string): number {
  const i = GUIDE_CATEGORY_ORDER.indexOf(c);
  return i === -1 ? 99 : i;
}
