import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { SEO } from "@/components/SEO";
import { EmptyState, ListSkeleton, PageHeader, PageShell, RowList, Section, SectionHeading } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Crumbs, FaqList, ListingRow, StatusAnswerBlock } from "@/components/seo/SeoParts";
import { hubStatusSummary } from "@/lib/seo/hubStatus";
import { openSearchHref } from "@/lib/seo/openings";
import { loadStateDetail } from "@/lib/seo/hubData";
import { STATE_BY_SLUG, cityHubPath, stateHubPath } from "@/lib/seo/usStates";
import { CITY_MIN_LISTINGS } from "@/lib/seo/aggregate";
import { cityDescription, cityFaqs, cityIntro, cityTitle } from "@/lib/seo/hubCopy";
import { breadcrumbJsonLd, collectionPageJsonLd, faqJsonLd, itemListJsonLd } from "@/lib/seo/jsonld";

const titleCase = (s: string) =>
  s
    .split("-")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");

/** /clinical-volunteering/:state/:city */
export default function CityHub() {
  const params = useParams<{ state: string; city: string }>();
  const stateSlug = (params.state ?? "").toLowerCase();
  const citySlug = (params.city ?? "").toLowerCase();
  const st = STATE_BY_SLUG[stateSlug];

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["seo-state", stateSlug],
    queryFn: () => loadStateDetail(stateSlug),
    enabled: Boolean(st),
    staleTime: 10 * 60_000,
  });

  const items = useMemo(() => (data ? data.items.filter((i) => i.citySlug === citySlug) : []), [data, citySlug]);
  const cityName = data?.cities.find((c) => c.slug === citySlug)?.name ?? titleCase(citySlug);
  const nearby = useMemo(
    () => (data ? data.cities.filter((c) => c.slug !== citySlug && c.count >= CITY_MIN_LISTINGS).slice(0, 8) : []),
    [data, citySlug],
  );

  const path = st ? cityHubPath(st, citySlug) : `/clinical-volunteering/${stateSlug}/${citySlug}`;
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Clinical volunteering", path: "/clinical-volunteering" },
    ...(st ? [{ name: st.name, path: stateHubPath(st) }] : []),
    { name: cityName, path },
  ];

  if (!st) {
    return (
      <PageShell>
        <SEO title="Location not found" path={path} noindex />
        <EmptyState
          title="We couldn't find that location"
          action={
            <Button asChild>
              <Link to="/clinical-volunteering">All states</Link>
            </Button>
          }
        />
      </PageShell>
    );
  }

  const ready = Boolean(data) && items.length > 0;
  const thin = items.length < CITY_MIN_LISTINGS;
  const title = cityTitle(cityName, st.abbr, ready ? items.length : undefined);
  const description = ready
    ? cityDescription(cityName, st.name, items.length, items)
    : `Hospitals, clinics and programs in ${cityName}, ${st.name} where pre-meds can find clinical volunteering and clinical hours.`;
  const statusSummary = ready ? hubStatusSummary(`${cityName}, ${st.abbr}`, items, data!.generatedAt) : null;
  const faqs = ready ? [...(statusSummary?.faqs ?? []), ...cityFaqs(cityName, st.name, items, nearby)] : [];
  const searchHref = `/opportunities?state=${st.abbr}&q=${encodeURIComponent(cityName)}`;

  return (
    <PageShell>
      <SEO
        title={title}
        description={description}
        path={path}
        // Thin city pages (< 5 listings) stay out of the index; the prerender skips them too.
        noindex={!isLoading && (thin || !ready)}
        jsonLd={
          ready
            ? [
                collectionPageJsonLd({ name: title, description, path }),
                breadcrumbJsonLd(crumbs),
                itemListJsonLd(
                  items.map((i) => ({ name: i.name, path: `/opportunities/${i.slug}` })),
                  `Clinical sites in ${cityName}, ${st.abbr}`,
                ),
                faqJsonLd(faqs),
              ]
            : [breadcrumbJsonLd(crumbs)]
        }
      />
      <PageHeader
        breadcrumbs={<Crumbs items={crumbs} />}
        title={`Clinical opportunities in ${cityName}, ${st.abbr}`}
        description={ready ? cityIntro(cityName, st.name, items) : undefined}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link to={searchHref}>Search places in {cityName}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`${searchHref}&view=map`}>See the map</Link>
            </Button>
          </div>
        }
      />

      {isLoading && <ListSkeleton rows={8} />}

      {isError && (
        <EmptyState
          title="We couldn't load these listings"
          description="Check your connection and try again."
          action={<Button variant="outline" onClick={() => refetch()}>Try again</Button>}
        />
      )}

      {!isLoading && !isError && !ready && (
        <EmptyState
          title={`We don't have any listings in ${cityName} yet`}
          description={`See every site in ${st.name}, or search by distance.`}
          action={
            <>
              <Button asChild>
                <Link to={stateHubPath(st)}>All of {st.name}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to={`/opportunities?state=${st.abbr}`}>Search {st.abbr}</Link>
              </Button>
            </>
          }
        />
      )}

      {ready && (
        <>
          <StatusAnswerBlock place={`${cityName}, ${st.abbr}`} summary={statusSummary} moreHref={openSearchHref(st.abbr, cityName)} />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <section aria-labelledby="sites" className="min-w-0">
              <h2 id="sites" className="mb-4 font-display text-[1.5rem] font-medium leading-tight tracking-[-0.02em] sm:text-h2">
                <span className="tabular-nums">{items.length}</span> {items.length === 1 ? "place" : "places"} in {cityName}
              </h2>
              <RowList aria-labelledby="sites">
                {items.map((i) => (
                  <ListingRow key={i.slug} item={i} showCity={false} />
                ))}
              </RowList>
            </section>
            <aside className="space-y-10">
              {nearby.length > 0 && (
                <section aria-labelledby="nearby">
                  <h2 id="nearby" className="mb-3 font-sans text-h4 font-semibold">
                    Other cities in {st.name}
                  </h2>
                  <ul className="border-t border-border text-ui">
                    {nearby.map((c) => (
                      <li key={c.slug} className="border-b border-border">
                        <Link to={cityHubPath(st, c.slug)} className="group flex items-baseline justify-between gap-3 py-2">
                          <span className="text-foreground underline-offset-[0.16em] group-hover:underline">{c.name}</span>
                          <span className="tabular-nums text-muted-foreground">{c.count}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-ui">
                    <Link to={stateHubPath(st)} className="link">
                      See all of {st.name}
                    </Link>
                  </p>
                </section>
              )}
              <section aria-labelledby="before-apply">
                <h2 id="before-apply" className="mb-3 font-sans text-h4 font-semibold">
                  Before you apply
                </h2>
                <ul className="space-y-2 text-ui">
                  <li>
                    <Link className="link" to="/guides/how-to-get-clinical-hours">
                      How to get clinical hours
                    </Link>
                  </li>
                  <li>
                    <Link className="link" to="/guides/how-to-find-physician-shadowing">
                      How to find physician shadowing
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
            <SectionHeading id="faq" title={`Common questions about clinical hours in ${cityName}`} />
            <FaqList faqs={faqs} className="max-w-3xl" />
          </Section>
        </>
      )}
    </PageShell>
  );
}
