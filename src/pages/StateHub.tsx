import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { SEO } from "@/components/SEO";
import {
  EmptyState,
  ListSkeleton,
  PageHeader,
  PageShell,
  RowList,
  Section,
  SectionHeading,
  StatRow,
  StatSkeleton,
  SummaryList,
} from "@/components/layout";
import { Button } from "@/components/ui/button";
import { NATIONAL_FAQS, NATIONAL_HEADING, NATIONAL_INTRO, NATIONAL_TITLE, nationalDescription, topCities } from "@/lib/seo/nationalHubCopy";
import { Crumbs, FaqList, ListingRow, Stat, StateLinkGrid, StatusAnswerBlock } from "@/components/seo/SeoParts";
import { hubStatusSummary } from "@/lib/seo/hubStatus";
import { openSearchHref } from "@/lib/seo/openings";
import { loadDatasetSummary, loadStateDetail } from "@/lib/seo/hubData";
import { trackFilterChanged } from "@/lib/tracking";
import { STATE_BY_SLUG, cityHubPath } from "@/lib/seo/usStates";
import { CITY_MIN_LISTINGS } from "@/lib/seo/aggregate";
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

  const title = NATIONAL_TITLE;
  const description = nationalDescription(data ?? null);
  const cities = useMemo(() => (data ? topCities(data) : []), [data]);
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
      faqJsonLd(NATIONAL_FAQS),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, description],
  );

  return (
    <PageShell>
      <SEO title={title} description={description} path="/clinical-volunteering" jsonLd={jsonLd} />
      <PageHeader
        breadcrumbs={<Crumbs items={crumbs} />}
        title={NATIONAL_HEADING}
        description={NATIONAL_INTRO}
        actions={
          <Button asChild variant="outline">
            <Link to="/opportunities?view=map">See them on a map</Link>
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
          title="We couldn't load the state list"
          description="Check your connection and try again."
          action={<Button variant="outline" onClick={() => refetch()}>Try again</Button>}
        />
      )}

      {data && (
        <>
          <StatRow>
            <Stat label="Listings" value={fmt(data.total)} />
            <Stat label="Hospitals" value={fmt(data.byType.hospital ?? 0)} />
            <Stat label="States and territories" value={String(data.statesCovered)} />
          </StatRow>

          {cities.length > 0 && (
            <Section spacing="sm" aria-labelledby="cities">
              <SectionHeading id="cities" title="Largest cities" />
              <ul className="grid gap-2 text-body sm:grid-cols-2 lg:grid-cols-3">
                {cities.map((c) => (
                  <li key={c.path}>
                    <Link className="link" to={c.path}>
                      {`Clinical volunteering in ${c.name}, ${c.abbr}`}
                    </Link>{" "}
                    <span className="text-muted-foreground">({fmt(c.count)})</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section spacing="sm" divider={cities.length > 0} aria-labelledby="states">
            <SectionHeading id="states" title="Every state we list" description="Sorted by how many places we have in each." />
            <StateLinkGrid states={data.states} />
          </Section>

          <Section spacing="sm" divider aria-labelledby="national-faq">
            <SectionHeading id="national-faq" title="Common questions about clinical volunteering" />
            <FaqList faqs={NATIONAL_FAQS} />
          </Section>

          <Section spacing="sm" divider aria-labelledby="next">
            <SectionHeading id="next" title="If you're just starting out" />
            <ul className="space-y-2 text-body">
              <li>
                <Link className="link" to="/guides/how-to-get-clinical-hours">
                  How to get clinical hours
                </Link>
              </li>
              <li>
                <Link className="link" to="/guides/how-many-clinical-hours-for-medical-school">
                  How many hours you need for medical school
                </Link>
              </li>
              <li>
                <Link className="link" to="/clinical-hours-tracker">
                  Log your hours in the free tracker
                </Link>
              </li>
            </ul>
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
  const statusSummary = useMemo(() => (data ? hubStatusSummary(data.name, data.items, data.generatedAt) : null), [data]);
  const faqs = useMemo(() => (data ? [...(statusSummary?.faqs ?? []), ...stateFaqs(data)] : []), [data, statusSummary]);
  const bigCities = useMemo(() => (data ? data.cities.filter((c) => c.count >= CITY_MIN_LISTINGS) : []), [data]);

  if (!st) {
    return (
      <PageShell>
        <SEO title="State not found" path={path} noindex />
        <EmptyState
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

  const title = stateTitle(st.name, data?.count);
  const description = data
    ? stateDescription(data, data.items)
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
        title={`Clinical opportunities in ${st.name}`}
        description={data ? stateIntro(data, data.items) : undefined}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link to={searchHref}>Search places in {st.abbr}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`${searchHref}&view=map`}>See the map</Link>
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
          title="We couldn't load these listings"
          description="Check your connection and try again."
          action={<Button variant="outline" onClick={() => refetch()}>Try again</Button>}
        />
      )}

      {data === null && (
        <EmptyState
          title={`We don't have any listings in ${st.name} yet`}
          description="Try a neighboring state, or search the full map."
          action={
            <Button asChild>
              <Link to="/clinical-volunteering">All states</Link>
            </Button>
          }
        />
      )}

      {data && (
        <>
          <StatRow>
            <Stat label="Listings" value={fmt(data.count)} />
            <Stat label="Hospitals" value={fmt(data.byType.hospital ?? 0)} />
            <Stat label="Clinics" value={fmt(data.byType.clinic ?? 0)} />
            <Stat label="Cities" value={fmt(data.cities.length)} />
          </StatRow>

          {statusSummary && (
            <div className="mt-12">
              <StatusAnswerBlock place={st.name} summary={statusSummary} moreHref={openSearchHref(st.abbr)} />
            </div>
          )}

          <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-12 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <section aria-labelledby="sites" className="min-w-0">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <h2 id="sites" className="font-display text-[1.5rem] font-medium leading-tight tracking-[-0.02em] sm:text-h2">
                  Places in {st.name}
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
              <RowList aria-labelledby="sites">
                {items.slice(0, LIST_LIMIT).map((i) => (
                  <ListingRow key={i.slug} item={i} />
                ))}
              </RowList>
              {items.length > LIST_LIMIT && (
                <p className="mt-4 text-ui text-muted-foreground">
                  Showing <span className="tabular-nums">{LIST_LIMIT}</span> of{" "}
                  <span className="tabular-nums">{fmt(items.length)}</span>
                  {typeFilter ? ` ${OPPORTUNITY_TYPE_PLURAL[typeFilter] ?? ""}` : " listings"}.{" "}
                  <Link className="link" to={typeFilter ? `${searchHref}&type=${typeFilter}` : searchHref}>
                    See all <span className="tabular-nums">{fmt(items.length)}</span> in search
                  </Link>
                  , where you can sort by distance.
                </p>
              )}
            </section>

            <aside className="order-first space-y-10 lg:order-none">
              {bigCities.length > 0 && (
                <section aria-labelledby="cities">
                  <h2 id="cities" className="mb-3 font-sans text-h4 font-semibold">
                    Cities with the most places
                  </h2>
                  <ul className="border-t border-border text-ui">
                    {bigCities.slice(0, 15).map((c) => (
                      <li key={c.slug} className="border-b border-border">
                        <Link to={cityHubPath(st, c.slug)} className="group flex items-baseline justify-between gap-3 py-2">
                          <span className="text-foreground underline-offset-[0.16em] group-hover:underline">{c.name}</span>
                          <span className="tabular-nums text-muted-foreground">{c.count}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <section aria-labelledby="by-type">
                <h2 id="by-type" className="mb-3 font-sans text-h4 font-semibold">
                  By type
                </h2>
                <SummaryList
                  className="[&>div]:grid-cols-[1fr_auto] [&>div]:py-2 sm:[&>div]:grid-cols-[1fr_auto] [&_dd:last-child]:hidden"
                  items={Object.entries(data.byType)
                    .sort((a, b) => b[1] - a[1])
                    .map(([t, n]) => ({
                      label: <span className="font-normal">{OPPORTUNITY_TYPE_PLURAL[t] ?? OPPORTUNITY_TYPE_LABEL[t] ?? t}</span>,
                      value: <span className="block text-right tabular-nums">{fmt(n)}</span>,
                    }))}
                />
              </section>
              <section aria-labelledby="guides">
                <h2 id="guides" className="mb-3 font-sans text-h4 font-semibold">
                  Worth reading first
                </h2>
                <ul className="space-y-2 text-ui">
                  <li>
                    <Link className="link" to="/guides/how-to-get-clinical-hours">
                      How to get clinical hours
                    </Link>
                  </li>
                  <li>
                    <Link className="link" to="/guides/what-counts-as-clinical-experience">
                      What counts as clinical experience
                    </Link>
                  </li>
                  <li>
                    <Link className="link" to="/clinical-hours-tracker">
                      Free clinical hours tracker
                    </Link>
                  </li>
                </ul>
              </section>
            </aside>
          </div>

          <Section spacing="sm" divider aria-labelledby="faq">
            <SectionHeading id="faq" title={`Common questions about clinical hours in ${st.name}`} />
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
    `inline-flex h-8 items-center gap-1.5 rounded-sm border px-2.5 text-meta font-medium transition-[background-color,border-color,color] duration-150 ${
      active
        ? "border-primary bg-primary-soft text-foreground"
        : "border-border-strong bg-surface text-muted-foreground hover:bg-accent hover:text-foreground"
    }`;
  return (
    <div role="group" aria-label="Filter by type" className="flex flex-wrap gap-1.5">
      <button type="button" className={btn(!value)} aria-pressed={!value} onClick={() => onChange("")}>
        All
      </button>
      {types.map(([t, n]) => (
        <button key={t} type="button" className={btn(value === t)} aria-pressed={value === t} onClick={() => onChange(t)}>
          {OPPORTUNITY_TYPE_LABEL[t] ?? t} <span className="tabular-nums text-muted-foreground">{n}</span>
        </button>
      ))}
    </div>
  );
}
