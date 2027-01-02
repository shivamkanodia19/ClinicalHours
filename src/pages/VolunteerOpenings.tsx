import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { SEO } from "@/components/SEO";
import { EmptyState, PageHeader, PageShell, Section, SectionHeading, StatRow, StatSkeleton, TableSkeleton } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Crumbs, FaqList, Stat } from "@/components/seo/SeoParts";
import { breadcrumbJsonLd, collectionPageJsonLd, faqJsonLd, type Faq } from "@/lib/seo/jsonld";
import { groupByState, splitOpenings, teenNote } from "@/lib/seo/openings";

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
          i.status === "rolling"
            ? "Rolling applications"
            : i.status === "accepting"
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

/** /volunteer-openings: volunteer programs that are accepting applications, opening soon or rolling. */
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
  const { accepting, soon, rolling, teen } = splitOpenings(data?.items ?? []);

  return (
    <PageShell>
      <SEO title="Hospitals Accepting Volunteers Now: Clinical Volunteering Openings" description={description} path={PATH} jsonLd={jsonLd} />
      <PageHeader
        breadcrumbs={<Crumbs items={crumbs} />}
        title="Hospitals accepting volunteers now"
        description="Volunteer programs that are taking applications, including year-round, or opening soon. Status comes from each hospital's own volunteer page; confirm there before you apply."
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
            {teen.length > 0 && ` ${teenNote(teen.length)}`}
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

          {rolling.length > 0 && (
            <Section spacing="sm" divider aria-labelledby="rolling">
              <SectionHeading
                id="rolling"
                title={`Rolling applications (${fmt(rolling.length)})`}
                description="These take applications year-round. Open your state."
              />
              <div className="divide-y divide-border border-y border-border">
                {groupByState(rolling).map(([state, list]) => (
                  <details key={state} className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3 text-body font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                      <span>
                        {state} <span className="font-normal tabular-nums text-muted-foreground">({fmt(list.length)})</span>
                      </span>
                      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground group-open:rotate-180" strokeWidth={1.75} aria-hidden />
                    </summary>
                    <div className="pb-4">
                      <OpeningRows items={list} />
                    </div>
                  </details>
                ))}
              </div>
            </Section>
          )}

          {teen.length > 0 && (
            <Section spacing="sm" divider aria-labelledby="teen">
              <SectionHeading id="teen" title={`High school (teen) programs (${fmt(teen.length)})`} />
              <OpeningRows items={teen} />
            </Section>
          )}

          <Section spacing="sm" divider aria-labelledby="faq">
            <SectionHeading id="faq" title="Questions" />
            <FaqList faqs={faqs} />
            <ul className="mt-6 space-y-2 text-body">
              <li>
                <Link className="link" to="/opportunities?open=1">
                  Search open and opening soon places by state or distance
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
