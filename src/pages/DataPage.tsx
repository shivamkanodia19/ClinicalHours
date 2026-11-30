import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Database, ArrowRight } from "lucide-react";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";
import { EmptyState } from "@/components/layout/EmptyState";
import { StatSkeleton, TableSkeleton } from "@/components/layout/Skeletons";
import { Reveal } from "@/components/layout/Reveal";
import { Button } from "@/components/ui/button";
import { Crumbs, Stat } from "@/components/seo/SeoParts";
import { loadDatasetSummary } from "@/lib/seo/hubData";
import { stateHubPath } from "@/lib/seo/usStates";
import { formatGuideDate } from "@/lib/seo/guides";
import { OPPORTUNITY_TYPE_LABEL, breadcrumbJsonLd, datasetJsonLd } from "@/lib/seo/jsonld";

const fmt = (n: number) => n.toLocaleString("en-US");
const TYPES = ["hospital", "clinic", "hospice", "emt", "volunteer"];

/** /data — "ClinicalHours by the numbers". Live counts by state and type. */
export default function DataPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["seo-summary"],
    queryFn: loadDatasetSummary,
    staleTime: 10 * 60_000,
  });

  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Data", path: "/data" },
  ];
  const title = "ClinicalHours by the Numbers: Clinical Opportunities by State";
  const description = data
    ? `${fmt(data.total)} clinical opportunities for pre-health students: ${fmt(data.byType.hospital ?? 0)} hospitals, ${fmt(
        data.byType.clinic ?? 0,
      )} clinics, plus hospices and EMT programs across ${data.statesCovered} states and territories. Counts by state and type, updated every build.`
    : "Counts of hospitals, clinics, hospices and EMT programs listed on ClinicalHours, by state and type.";
  const updated = data ? data.generatedAt.slice(0, 10) : undefined;
  const maxCount = data?.states[0]?.count ?? 1;

  const jsonLd = useMemo(
    () => [
      datasetJsonLd({
        name: "ClinicalHours clinical opportunity directory: counts by US state and type",
        description,
        path: "/data",
        dateModified: updated ?? new Date().toISOString().slice(0, 10),
        variables: ["opportunity count", "state", "opportunity type (hospital, clinic, hospice, EMT program)"],
      }),
      breadcrumbJsonLd(crumbs),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [description, updated],
  );

  return (
    <PageShell>
      <SEO title={title} description={description} path="/data" jsonLd={jsonLd} />
      <PageHeader
        breadcrumbs={<Crumbs items={crumbs} />}
        eyebrow="Open data"
        title="ClinicalHours by the numbers"
        description="How many hospitals, clinics, hospices and EMT programs ClinicalHours lists for pre-med, pre-PA and pre-nursing students, by state and type. You're welcome to cite these numbers with a link to this page."
      />

      {isLoading && (
        <div className="space-y-8">
          <StatSkeleton count={4} />
          <TableSkeleton rows={10} cols={4} />
        </div>
      )}

      {isError && (
        <EmptyState
          icon={Database}
          title="Couldn't load the numbers"
          description="Check your connection and try again."
          action={<Button onClick={() => refetch()}>Retry</Button>}
        />
      )}

      {data && (
        <>
          <Reveal immediate className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Total listings" value={fmt(data.total)} />
            <Stat label="Hospitals" value={fmt(data.byType.hospital ?? 0)} />
            <Stat label="Clinics" value={fmt(data.byType.clinic ?? 0)} />
            <Stat label="States & territories" value={String(data.statesCovered)} />
          </Reveal>
          {updated && (
            <p className="mt-4 text-sm text-muted-foreground">
              Updated <time dateTime={updated}>{formatGuideDate(updated)}</time>. {fmt(data.withWebsite)} listings link to an
              official website.
              {data.unlocated > 0 ? ` ${fmt(data.unlocated)} listings have no usable location and are not counted by state.` : ""}
            </p>
          )}

          <Section spacing="sm" aria-labelledby="by-type">
            <SectionHeading id="by-type" title="Listings by type" />
            <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
              <table className="w-full text-sm">
                <caption className="sr-only">ClinicalHours listings by opportunity type</caption>
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th scope="col" className="px-4 py-3 font-medium">
                      Type
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Listings
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Share
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {TYPES.filter((t) => data.byType[t]).map((t) => (
                    <tr key={t} className="border-b border-border last:border-0">
                      <th scope="row" className="px-4 py-3 text-left font-medium text-foreground">
                        {OPPORTUNITY_TYPE_LABEL[t]}
                      </th>
                      <td className="px-4 py-3 text-right tabular-nums">{fmt(data.byType[t])}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {((data.byType[t] / data.total) * 100).toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section spacing="sm" divider aria-labelledby="by-state">
            <SectionHeading
              id="by-state"
              title="Listings by state"
              description="State comes from the listing's address, or from its coordinates when the address has no state."
            />
            <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
              <table className="w-full min-w-[34rem] text-sm">
                <caption className="sr-only">ClinicalHours listings by US state and type</caption>
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th scope="col" className="px-4 py-3 font-medium">
                      State
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Total
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Hospitals
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Clinics
                    </th>
                    <th scope="col" className="hidden px-4 py-3 font-medium sm:table-cell">
                      <span className="sr-only">Relative size</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.states.map((s) => (
                    <tr key={s.slug} className="border-b border-border last:border-0">
                      <th scope="row" className="px-4 py-2.5 text-left font-medium">
                        <Link to={stateHubPath(s)} className="text-foreground hover:text-brand-soft hover:underline">
                          {s.name}
                        </Link>
                      </th>
                      <td className="px-4 py-2.5 text-right tabular-nums">{fmt(s.count)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{fmt(s.byType.hospital ?? 0)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{fmt(s.byType.clinic ?? 0)}</td>
                      <td className="hidden w-40 px-4 py-2.5 sm:table-cell" aria-hidden>
                        <div className="h-1.5 rounded-full bg-surface-overlay">
                          <div
                            className="h-1.5 rounded-full bg-primary"
                            style={{ width: `${Math.max(2, (s.count / maxCount) * 100)}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section spacing="sm" divider aria-labelledby="method">
            <SectionHeading id="method" title="Method and citation" />
            <div className="max-w-3xl space-y-3 text-sm leading-relaxed text-muted-foreground">
              <p>
                Listings are compiled from public hospital and clinic datasets and from program websites. A listing means the site is a plausible place to look for clinical volunteering,
                shadowing or a clinical job. It does not mean the site has an opening today; always check the site's own
                volunteer or careers page.
              </p>
              <p>
                Cite as: ClinicalHours, “ClinicalHours by the numbers,” https://www.clinicalhours.org/data
                {updated ? `, updated ${formatGuideDate(updated)}` : ""}.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button asChild>
                <Link to="/clinical-volunteering">
                  Browse by state <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/guides">Read the guides</Link>
              </Button>
            </div>
          </Section>
        </>
      )}
    </PageShell>
  );
}
