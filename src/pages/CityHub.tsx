import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Map as MapIcon, MapPinOff, Search } from "lucide-react";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";
import { EmptyState } from "@/components/layout/EmptyState";
import { ListSkeleton } from "@/components/layout/Skeletons";
import { Button } from "@/components/ui/button";
import { Crumbs, FaqList, ListingRow } from "@/components/seo/SeoParts";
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
          icon={MapPinOff}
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
  const title = cityTitle(cityName, st.abbr);
  const description = ready
    ? cityDescription(cityName, st.name, items.length, items)
    : `Hospitals, clinics and programs in ${cityName}, ${st.name} where pre-meds can find clinical volunteering and clinical hours.`;
  const faqs = ready ? cityFaqs(cityName, st.name, items, nearby) : [];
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
        eyebrow={`${cityName}, ${st.abbr}`}
        title={`Clinical volunteering in ${cityName}, ${st.abbr}`}
        description={ready ? cityIntro(cityName, st.name, items) : undefined}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link to={searchHref}>
                <Search className="h-4 w-4" aria-hidden /> Search {cityName}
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

      {isLoading && <ListSkeleton rows={8} />}

      {isError && (
        <EmptyState
          icon={MapPinOff}
          title="Couldn't load listings"
          description="Check your connection and try again."
          action={<Button onClick={() => refetch()}>Retry</Button>}
        />
      )}

      {!isLoading && !isError && !ready && (
        <EmptyState
          icon={MapPinOff}
          title={`No listings in ${cityName} yet`}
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
          <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <section aria-labelledby="sites">
              <h2 id="sites" className="mb-4 text-2xl font-semibold tracking-tight">
                {items.length} clinical sites in {cityName}
              </h2>
              <ul className="-mx-3 space-y-0.5">
                {items.map((i) => (
                  <ListingRow key={i.slug} item={i} showCity={false} />
                ))}
              </ul>
            </section>
            <aside className="space-y-8">
              {nearby.length > 0 && (
                <section aria-labelledby="nearby">
                  <h2 id="nearby" className="mb-3 text-lg font-semibold">
                    Other cities in {st.name}
                  </h2>
                  <ul className="space-y-1">
                    {nearby.map((c) => (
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
                  <Link
                    to={stateHubPath(st)}
                    className="mt-3 inline-flex items-center gap-1 px-3 text-sm text-brand-soft hover:underline"
                  >
                    All of {st.name} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </section>
              )}
              <section className="rounded-2xl border border-border bg-surface p-5">
                <h2 className="text-lg font-semibold">Before you apply</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  <li>
                    <Link className="text-brand-soft hover:underline" to="/guides/how-to-get-clinical-hours">
                      How to get clinical hours
                    </Link>
                  </li>
                  <li>
                    <Link className="text-brand-soft hover:underline" to="/guides/how-to-find-physician-shadowing">
                      How to find physician shadowing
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
            <SectionHeading id="faq" eyebrow="FAQ" title={`Clinical hours in ${cityName}: common questions`} />
            <FaqList faqs={faqs} className="max-w-3xl" />
          </Section>
        </>
      )}
    </PageShell>
  );
}
