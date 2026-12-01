import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { SEO } from "@/components/SEO";
import { EmptyState, PageHeader, PageShell, Section, SectionHeading, StatRow, StatSkeleton, TableSkeleton } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Crumbs, FaqList, Stat } from "@/components/seo/SeoParts";
import { breadcrumbJsonLd, collectionPageJsonLd, faqJsonLd, type Faq } from "@/lib/seo/jsonld";

type Status = "accepting" | "rolling" | "opening_soon" | "closed";
interface OpeningItem {
  slug: string;
  name: string;
  place: string;
  stateName: string | null;
  status: Status;
  program: string;
  opens_on?: string;
  closes_on?: string;
  checked_on?: string;
}
interface OpeningsSnapshot {
  generatedAt: string;
  counts: Record<Status, number>;
  items: OpeningItem[];
}

const PATH = "/volunteer-openings";
const fmt = (n: number) => n.toLocaleString("en-US");
const PROGRAM: Record<string, string> = {
  general_volunteer: "Volunteer program",
  student_volunteer: "Student volunteer program",
  teen_volunteer: "Teen (high school) volunteer program",
  shadowing: "Physician shadowing",
};
const longDate = (d: string) => {
  const t = new Date(`${d.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
};

/** Written by scripts/prerender-seo.ts at build time from public.seo_directory_statuses. */
async function loadOpenings(): Promise<OpeningsSnapshot> {
  const res = await fetch("/seo-data/openings.json", { headers: { Accept: "application/json" } });
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) throw new Error("openings unavailable");
  const data = (await res.json()) as OpeningsSnapshot;
  if (!Array.isArray(data.items)) throw new Error("openings malformed");
  return data;
}

function OpeningRows({ items }: { items: OpeningItem[] }) {
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
      {items.map((i) => {
        const when =
          i.status === "accepting"
            ? i.closes_on
              ? `Deadline ${longDate(i.closes_on)}`
              : "Open now"
            : i.opens_on
              ? `Opens ${longDate(i.opens_on)}`
              : "Opening soon";
        return (
          <li key={i.slug} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:justify-between">
            <div>
              <Link to={`/opportunities/${i.slug}`} className="link font-medium">
                {i.name}
              </Link>
              <p className="text-meta text-muted-foreground">
                {i.place} · {PROGRAM[i.program] ?? "Volunteer program"}
              </p>
            </div>
            <p className="text-meta text-muted-foreground sm:text-right">
              <span className="text-foreground">{when}</span>
              {i.checked_on ? ` · checked ${longDate(i.checked_on)}` : ""}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** /volunteer-openings: hospitals whose volunteer programs are accepting applications or opening soon. */
export default function VolunteerOpenings() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["seo-openings"],
    queryFn: loadOpenings,
    staleTime: 10 * 60_000,
  });

  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Hospitals Accepting Volunteers Now", path: PATH },
  ];
  const description = data
    ? `${fmt(data.counts.accepting)} hospitals and clinics accepting volunteer applications now, ${fmt(data.counts.opening_soon)} opening soon and ${fmt(
        data.counts.rolling,
      )} with rolling applications, checked automatically against each hospital's own website. Updated ${data.generatedAt.slice(0, 10)}.`
    : "Hospitals and clinics whose volunteer programs are accepting applications now or opening soon, checked against each hospital's own website.";
  const faqs: Faq[] = [
    {
      q: "How does ClinicalHours know a volunteer program is open?",
      a: "A crawler reads each hospital's own volunteer page and records whether it is accepting applications, opening soon, rolling or closed, with the date it was checked. Partner hospitals can also report their status directly. Always confirm on the hospital's page before applying.",
    },
    {
      q: "Can I ask ChatGPT or Claude about these openings?",
      a: "Yes. ClinicalHours has a free, read-only connector for Claude and ChatGPT that searches this directory, including application status. See the Connect page for setup.",
    },
  ];
  const jsonLd = useMemo(
    () => [collectionPageJsonLd({ name: "Hospitals Accepting Volunteers Now", description, path: PATH }), breadcrumbJsonLd(crumbs), faqJsonLd(faqs)],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [description],
  );
  const accepting = data?.items.filter((i) => i.status === "accepting") ?? [];
  const soon = data?.items.filter((i) => i.status === "opening_soon") ?? [];

  return (
    <PageShell>
      <SEO title="Hospitals Accepting Volunteers Now: Clinical Volunteering Openings" description={description} path={PATH} jsonLd={jsonLd} />
      <PageHeader
        breadcrumbs={<Crumbs items={crumbs} />}
        title="Hospitals accepting volunteers now"
        description="Volunteer programs that are taking applications or opening soon. Status comes from each hospital's own volunteer page; confirm there before you apply."
      />

      {isLoading && (
        <div className="space-y-8">
          <StatSkeleton count={3} />
          <TableSkeleton rows={10} cols={2} />
        </div>
      )}

      {isError && (
        <EmptyState
          title="We couldn't load the openings"
          description="Check your connection and try again."
          action={<Button variant="outline" onClick={() => refetch()}>Try again</Button>}
        />
      )}

      {data && (
        <>
          <StatRow>
            <Stat label="Accepting now" value={fmt(data.counts.accepting)} />
            <Stat label="Opening soon" value={fmt(data.counts.opening_soon)} />
            <Stat label="Rolling" value={fmt(data.counts.rolling)} />
          </StatRow>
          <p className="mt-6 max-w-prose text-ui text-muted-foreground">
            Updated <time dateTime={data.generatedAt.slice(0, 10)}>{longDate(data.generatedAt)}</time>.
          </p>

          <Section spacing="sm" aria-labelledby="accepting">
            <SectionHeading id="accepting" title={`Accepting applications (${fmt(accepting.length)})`} />
            <OpeningRows items={accepting} />
          </Section>

          {soon.length > 0 && (
            <Section spacing="sm" divider aria-labelledby="soon">
              <SectionHeading id="soon" title={`Opening soon (${fmt(soon.length)})`} />
              <OpeningRows items={soon} />
            </Section>
          )}

          <Section spacing="sm" divider aria-labelledby="faq">
            <SectionHeading id="faq" title="Questions" />
            <FaqList faqs={faqs} />
            <ul className="mt-6 space-y-2 text-body">
              <li>
                <Link className="link" to="/opportunities">
                  Search all {fmt(data.counts.rolling)}+ programs with rolling applications
                </Link>
              </li>
              <li>
                <Link className="link" to="/connect">
                  Ask Claude or ChatGPT about openings
                </Link>
              </li>
            </ul>
          </Section>
        </>
      )}
    </PageShell>
  );
}
