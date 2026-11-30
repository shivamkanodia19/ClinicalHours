import { useMemo } from "react";
import { Link } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { PageHeader, PageShell, Row, RowList, Section, SectionHeading } from "@/components/layout";
import { Crumbs, FindNearYou } from "@/components/seo/SeoParts";
import { GUIDES } from "@/lib/seo/guideContent";
import { GUIDE_CATEGORY_ORDER, formatGuideDate, guidePath, readingMinutes } from "@/lib/seo/guides";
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

  const featured = groups[0]?.[1][0];

  return (
    <PageShell>
      <SEO title={TITLE} description={DESCRIPTION} path="/guides" jsonLd={jsonLd} />
      <PageHeader
        breadcrumbs={<Crumbs items={crumbs} />}
        title="Clinical hours, answered"
        description="Short guides for pre-med, pre-PA and pre-nursing students, with sources. Each one gives you the answer first, then the detail."
      />

      {featured && (
        <Link
          to={guidePath(featured.slug)}
          className="group block rounded-lg border border-border bg-surface p-6 transition-[border-color] duration-150 hover:border-border-strong md:p-8"
        >
          <p className="text-meta text-muted-foreground">Start here</p>
          <h2 className="mt-2 max-w-[40ch] font-display text-[1.5rem] font-medium leading-tight tracking-[-0.02em] text-foreground decoration-1 underline-offset-[0.16em] group-hover:underline sm:text-h2">
            {featured.title}
          </h2>
          <p className="mt-3 max-w-prose text-body-lg text-muted-foreground">{featured.description}</p>
          <p className="mt-4 text-meta text-muted-foreground tabular-nums">
            {readingMinutes(featured.body)} min read · Updated <time dateTime={featured.updated}>{formatGuideDate(featured.updated)}</time>
          </p>
        </Link>
      )}

      {groups.map(([category, guides], gi) => (
        <Section key={category} spacing="sm" className={gi === 0 ? "pt-12" : undefined} aria-labelledby={`cat-${gi}`}>
          <SectionHeading id={`cat-${gi}`} title={category} className="mb-4" />
          <RowList aria-labelledby={`cat-${gi}`}>
            {guides.filter((g) => g.slug !== featured?.slug).map((g) => (
              <Row
                key={g.slug}
                title={g.title}
                titleAs="h3"
                to={guidePath(g.slug)}
                description={<span className="line-clamp-1">{g.description}</span>}
                meta={
                  <span className="tabular-nums">
                    {readingMinutes(g.body)} min read · Updated <time dateTime={g.updated}>{formatGuideDate(g.updated)}</time>
                  </span>
                }
              />
            ))}
          </RowList>
        </Section>
      ))}

      <div className="max-w-prose">
        <FindNearYou />
      </div>
    </PageShell>
  );
}

function rank(c: string): number {
  const i = GUIDE_CATEGORY_ORDER.indexOf(c);
  return i === -1 ? 99 : i;
}
