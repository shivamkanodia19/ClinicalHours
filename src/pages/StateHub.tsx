import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Map as MapIcon, MapPinOff, Search } from "lucide-react";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";
import { EmptyState } from "@/components/layout/EmptyState";
import { ListSkeleton, StatSkeleton } from "@/components/layout/Skeletons";
import { Reveal } from "@/components/layout/Reveal";
import { Button } from "@/components/ui/button";
import { Crumbs, FaqList, ListingRow, Stat, StateLinkGrid } from "@/components/seo/SeoParts";
import { loadDatasetSummary, loadStateDetail } from "@/lib/seo/hubData";
import { trackFilterChanged } from "@/lib/tracking";
import { STATE_BY_SLUG, cityHubPath } from "@/lib/seo/usStates";
import { CITY_MIN_LISTINGS, typeBreakdown } from "@/lib/seo/aggregate";
import { stateDescription, stateFaqs, stateIntro, stateTitle } from "@/lib/seo/hubCopy";
import {
  OPPORTUNITY_TYPE_LABEL,
  OPPORTUNITY_TYPE_PLURAL,
  breadcrumbJsonLd,
  collectionPageJsonLd,
  faqJsonLd,
  itemListJsonLd,
} from "@/lib/seo/jsonld";

const LIST_LIMIT = 60;
const fmt = (n: number) => n.toLocaleString("en-US");

/** /clinical-volunteering (all states) and /clinical-volunteering/:state. */
export default function StateHub() {
  const { state } = useParams<{ state?: string }>();
  return state ? <StatePage slug={state.toLowerCase()} /> : <StatesIndex />;
}

/* ── National index ───────────────────────────────────────────────── */

function StatesIndex() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["seo-summary"],
    queryFn: loadDatasetSummary,
    staleTime: 10 * 60_000,
  });

  const title = "Clinical Volunteering & Clinical Hours by State";
  const description = data
    ? `Browse ${fmt(data.total)} hospitals, clinics, hospices and EMT programs across ${data.statesCovered} states and territories where pre-med, pre-PA and pre-nursing students can find clinical hours. Free.`
    : "Browse hospitals, clinics, hospices and EMT programs in every US state where pre-med, pre-PA and pre-nursing students can find clinical hours. Free.";
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Clinical volunteering", path: "/clinical-volunteering" },
  ];

  const jsonLd = useMemo(
    () => [
      collectionPageJsonLd({ name: title, description, path: "/clinical-volunteering" }),
      breadcrumbJsonLd(crumbs),
      ...(data
        ? [
            itemListJsonLd(
              data.states.map((s) => ({ name: `Clinical volunteering in ${s.name}`, path: `/clinical-volunteering/${s.slug}` })),
              "States",
            ),
          ]
        : []),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, description],
  );

  return (
    <PageShell>
      <SEO title={title} description={description} path="/clinical-volunteering" jsonLd={jsonLd} />
      <PageHeader
        breadcrumbs={<Crumbs items={crumbs} />}
        eyebrow="Clinical volunteering"
        title="Find clinical hours in your state"
        description={
          data
            ? `ClinicalHours lists ${typeBreakdown(data.byType, OPPORTUNITY_TYPE_PLURAL)} across ${data.statesCovered} states and territories. Pick a state to see every site and the cities with the most options.`
            : "Pick a state to see every hospital, clinic, hospice and EMT program we list, and the cities with the most options."
        }
        actions={
          <Button asChild variant="outline">
            <Link to="/opportunities?view=map">
              <MapIcon className="h-4 w-4" aria-hidden /> Open the map
            </Link>
          </Button>
        }
      />

      {isLoading && (
        <div className="space-y-8">
          <StatSkeleton count={3} />
          <ListSkeleton rows={8} />
        </div>
      )}

      {isError && (
        <EmptyState
          icon={MapPinOff}
          title="Couldn't load states"
          description="Check your connection and try again."
          action={<Button onClick={() => refetch()}>Retry</Button>}
        />
      )}

      {data && (
        <>
          <Reveal immediate className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label="Listings" value={fmt(data.total)} hint="Hospitals, clinics, hospices, EMT" />
            <Stat label="Hospitals" value={fmt(data.byType.hospital ?? 0)} />
            <Stat label="States & territories" value={String(data.statesCovered)} />
          </Reveal>

          <Section spacing="sm" aria-labelledby="states">
            <SectionHeading id="states" title="All states" description="Sorted by number of listings." />
            <StateLinkGrid states={data.states} />
          </Section>

          <Section spacing="sm" divider aria-labelledby="next">
            <SectionHeading id="next" title="New to clinical hours?" />
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="outline">
                <Link to="/guides/how-to-get-clinical-hours">How to get clinical hours</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/guides/how-many-clinical-hours-for-medical-school">How many hours you need</Link>
              </Button>
              <Button asChild variant="ghost">
                <Link to="/clinical-hours-tracker">
                  Track your hours <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </Button>
            </div>
          </Section>
        </>
      )}
    </PageShell>
  );
}

/* ── One state ────────────────────────────────────────────────────── */

function StatePage({ slug }: { slug: string }) {
  const st = STATE_BY_SLUG[slug];
  const [typeFilter, setTypeFilter] = useState<string>("");
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["seo-state", slug],
    queryFn: () => loadStateDetail(slug),
    enabled: Boolean(st),
    staleTime: 10 * 60_000,
  });

  const path = `/clinical-volunteering/${slug}`;
  const name = st?.name ?? slug;
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Clinical volunteering", path: "/clinical-volunteering" },
    { name, path },
  ];

  const items = useMemo(
    () => (data ? data.items.filter((i) => !typeFilter || i.type === typeFilter) : []),
    [data, typeFilter],
  );
  const faqs = useMemo(() => (data ? stateFaqs(data) : []), [data]);
  const bigCities = useMemo(() => (data ? data.cities.filter((c) => c.count >= CITY_MIN_LISTINGS) : []), [data]);

  if (!st) {
    return (
      <PageShell>
        <SEO title="State not found" path={path} noindex />
        <EmptyState
          icon={MapPinOff}
          title="We couldn't find that state"
          description="Pick a state from the full list."
          action={
            <Button asChild>
              <Link to="/clinical-volunteering">All states</Link>
            </Button>
          }
        />
      </PageShell>
    );
  }

  const title = stateTitle(st.name);
  const description = data
    ? stateDescription(data)
    : `Hospitals, clinics, hospices and EMT programs in ${st.name} where pre-med, pre-PA and pre-nursing students can find clinical volunteering, shadowing and clinical hours.`;
  const searchHref = `/opportunities?state=${st.abbr}`;
  const jsonLd = data
    ? [
        collectionPageJsonLd({ name: title, description, path }),
        breadcrumbJsonLd(crumbs),
        itemListJsonLd(
          data.items.slice(0, LIST_LIMIT).map((i) => ({ name: i.name, path: `/opportunities/${i.slug}` })),
          `Clinical sites in ${st.name}`,
        ),
        faqJsonLd(faqs),
      ]
    : [breadcrumbJsonLd(crumbs)];

  return (
    <PageShell>
      <SEO title={title} description={description} path={path} jsonLd={jsonLd} noindex={Boolean(data === null)} />
      <PageHeader
        breadcrumbs={<Crumbs items={crumbs} />}
        eyebrow={st.name}
        title={`Clinical volunteering in ${st.name}`}
        description={data ? stateIntro(data) : undefined}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link to={searchHref}>
                <Search className="h-4 w-4" aria-hidden /> Search {st.abbr}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`${searchHref}&view=map`}>
                <MapIcon className="h-4 w-4" aria-hidden /> Map
              </Link>
            </Button>
          </div>
        }
      />

      {isLoading && (
        <div className="space-y-8">
          <StatSkeleton count={3} />
          <ListSkeleton rows={10} />
        </div>
      )}

      {isError && (
        <EmptyState
          icon={MapPinOff}
          title="Couldn't load listings"
          description="Check your connection and try again."
          action={<Button onClick={() => refetch()}>Retry</Button>}
        />
      )}

      {data === null && (
        <EmptyState
          icon={MapPinOff}
          title={`No listings in ${st.name} yet`}
          description="Search nearby states or the full map."
          action={
            <Button asChild>
              <Link to="/clinical-volunteering">All states</Link>
            </Button>
          }
        />
      )}

      {data && (
        <>
          <Reveal immediate className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Listings" value={fmt(data.count)} />
            <Stat label="Hospitals" value={fmt(data.byType.hospital ?? 0)} />
            <Stat label="Clinics" value={fmt(data.byType.clinic ?? 0)} />
            <Stat label="Cities" value={fmt(data.cities.length)} />
          </Reveal>

          <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <section aria-labelledby="sites">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <h2 id="sites" className="text-2xl font-semibold tracking-tight">
                  Clinical sites in {st.name}
                </h2>
                <TypeFilter
                  byType={data.byType}
                  value={typeFilter}
                  onChange={(v) => {
                    setTypeFilter(v);
                    trackFilterChanged("type", v || "all", { source: "state_hub", state: st.abbr });
                  }}
                />
              </div>
              <ul className="-mx-3 space-y-0.5">
                {items.slice(0, LIST_LIMIT).map((i) => (
                  <ListingRow key={i.slug} item={i} />
                ))}
              </ul>
              {items.length > LIST_LIMIT && (
                <div className="mt-6 rounded-2xl border border-border bg-surface p-5">
                  <p className="text-sm text-muted-foreground">
                    Showing {LIST_LIMIT} of {fmt(items.length)}
                    {typeFilter ? ` ${OPPORTUNITY_TYPE_PLURAL[typeFilter] ?? ""}` : " listings"}. Search to filter by
                    distance and type.
                  </p>
                  <Button asChild className="mt-3" size="sm">
                    <Link to={typeFilter ? `${searchHref}&type=${typeFilter}` : searchHref}>
                      See all {fmt(items.length)} in search <ArrowRight className="h-4 w-4" aria-hidden />
                    </Link>
                  </Button>
                </div>
              )}
            </section>

            <aside className="space-y-8">
              {bigCities.length > 0 && (
                <section aria-labelledby="cities">
                  <h2 id="cities" className="mb-3 text-lg font-semibold">
                    Top cities
                  </h2>
                  <ul className="space-y-1">
                    {bigCities.slice(0, 15).map((c) => (
                      <li key={c.slug}>
                        <Link
                          to={cityHubPath(st, c.slug)}
                          className="flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="text-foreground">{c.name}</span>
                          <span className="tabular-nums text-muted-foreground">{c.count}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <section aria-labelledby="guides" className="rounded-2xl border border-border bg-surface p-5">
                <h2 id="guides" className="text-lg font-semibold">
                  Guides
                </h2>
                <ul className="mt-3 space-y-2 text-sm">
                  <li>
                    <Link className="text-brand-soft hover:underline" to="/guides/how-to-get-clinical-hours">
                      How to get clinical hours
                    </Link>
                  </li>
                  <li>
                    <Link className="text-brand-soft hover:underline" to="/guides/what-counts-as-clinical-experience">
                      What counts as clinical experience
                    </Link>
                  </li>
                  <li>
                    <Link className="text-brand-soft hover:underline" to="/clinical-hours-tracker">
                      Free clinical hours tracker
                    </Link>
                  </li>
                </ul>
              </section>
            </aside>
          </div>

          <Section spacing="sm" divider aria-labelledby="faq">
            <SectionHeading id="faq" eyebrow="FAQ" title={`Clinical hours in ${st.name}: common questions`} />
            <FaqList faqs={faqs} className="max-w-3xl" />
          </Section>
        </>
      )}
    </PageShell>
  );
}

function TypeFilter({
  byType,
  value,
  onChange,
}: {
  byType: Record<string, number>;
  value: string;
  onChange: (v: string) => void;
}) {
  const types = Object.entries(byType).sort((a, b) => b[1] - a[1]);
  if (types.length < 2) return null;
  const btn = (active: boolean) =>
    `rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
      active
        ? "border-primary/30 bg-primary/10 text-brand-soft"
        : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground"
    }`;
  return (
    <div role="group" aria-label="Filter by type" className="flex flex-wrap gap-1.5">
      <button type="button" className={btn(!value)} aria-pressed={!value} onClick={() => onChange("")}>
        All
      </button>
      {types.map(([t, n]) => (
        <button key={t} type="button" className={btn(value === t)} aria-pressed={value === t} onClick={() => onChange(t)}>
          {OPPORTUNITY_TYPE_LABEL[t] ?? t} <span className="tabular-nums opacity-70">{n}</span>
        </button>
      ))}
    </div>
  );
}
