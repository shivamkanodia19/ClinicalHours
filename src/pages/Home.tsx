import { Fragment, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { Section, SectionHeading } from "@/components/layout/Section";
import { Button } from "@/components/ui/button";
import { FaqList } from "@/components/seo/SeoParts";
import { useSiteStats } from "@/components/marketing/useSiteStats";
import { TOP_STATES, stateHref } from "@/components/marketing/topStates";
import { BackgroundHeroVideo, type BackgroundClip } from "@/components/media/BackgroundHeroVideo";
import { DrawnRule } from "@/components/landing/DrawnRule";
import { OpenNow } from "@/components/landing/OpenNow";
import { hasStoredSession } from "@/components/marketing/storedSession";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, SCHEMA_EMAIL, HOME_LAST_UPDATED } from "@/lib/site";
import { HOME_FAQS, HOME_HEADING, HOME_STEPS, HOME_TITLE, homeDescription, homeIntro } from "@/lib/seo/homeCopy";
import { faqJsonLd } from "@/lib/seo/jsonld";
import { trackOpportunitySearch } from "@/lib/tracking";
import { MAP_AVAILABLE } from "@/lib/mapbox";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------------- */
/* Content                                                                    */
/* ------------------------------------------------------------------------- */

/** Footage for the hero frame: hospital atrium, color-graded and dimmed at encode time (public/media/old-2.*). */
const HERO_BACKGROUND: BackgroundClip = { name: "old-2", description: "People crossing a sunlit hospital atrium" };

const POPULAR_SEARCHES = ["Houston, TX", "Los Angeles, CA", "Chicago, IL"];

const fmt = (n: number) => n.toLocaleString("en-US");

/* ------------------------------------------------------------------------- */
/* Page                                                                       */
/* ------------------------------------------------------------------------- */

const Home = () => {
  const { user, loading } = useAuth();
  // Read storage once, synchronously, so a signed-in visitor never sees marketing flash.
  const [maybeSignedIn] = useState(hasStoredSession);

  if (user) return <Navigate to="/dashboard" replace />;
  if (loading && maybeSignedIn) {
    return <div className="min-h-dvh bg-background" aria-busy="true" />;
  }

  return <Landing />;
};

function Landing() {
  const stats = useSiteStats();

  return (
    <PageShell background="plain" contained={false} offsetNav={false} navOverlay mainClassName="pb-0 md:pb-0">
      <SEO
        title={HOME_TITLE}
        brandSuffix={false}
        description={homeDescription(stats.opportunities ? fmt(stats.opportunities) : null)}
        path="/"
        jsonLd={[
          {
            "@context": "https://schema.org",
            "@type": "Organization",
            name: SITE_NAME,
            url: `${SITE_URL}/`,
            logo: `${SITE_URL}/media/logo-512.png`,
            description: SITE_DESCRIPTION,
            email: SCHEMA_EMAIL,
            sameAs: ["https://linkedin.com/company/clinicalhours", "https://instagram.com/clinicalhours"],
          },
          {
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: SITE_NAME,
            url: `${SITE_URL}/`,
            potentialAction: {
              "@type": "SearchAction",
              target: {
                "@type": "EntryPoint",
                urlTemplate: `${SITE_URL}/opportunities?q={search_term_string}`,
              },
              "query-input": "required name=search_term_string",
            },
          },
          faqJsonLd(HOME_FAQS),
        ]}
      />

      <Hero stats={stats} />
      <OpenNow />
      <HowItWorks />
      {/* Certification tracks (built separately) get their own section here. */}
      <BrowseByState />
      <Faq />
    </PageShell>
  );
}

/* ------------------------------------------------------------------------- */
/* Search (hero)                                                              */
/* ------------------------------------------------------------------------- */

function HomeSearch({ id }: { id: string }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");

  const go = (query: string, source: string) => {
    const term = query.trim();
    if (term) trackOpportunitySearch(term, Number.NaN, { source });
    navigate(term ? `/opportunities?q=${encodeURIComponent(term)}` : "/opportunities");
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    go(q, `home_${id}`);
  };

  return (
    <form role="search" onSubmit={onSubmit} className="w-full">
      <label htmlFor={`home-search-${id}`} className="mb-2 block text-ui font-medium text-foreground">
        Where are you looking?
      </label>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id={`home-search-${id}`}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="address-level2"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="City, state or ZIP code"
            className={cn(
              "h-12 w-full rounded-md border border-border-strong bg-surface pl-9 pr-3 text-body text-foreground transition-colors duration-150 ease-ledger placeholder:text-muted-foreground hover:border-foreground/60",
            )}
          />
        </div>
        <Button type="submit" size="lg" className="shrink-0">
          Search
        </Button>
      </div>
      <p className="mt-3 text-meta leading-6 text-muted-foreground">
        <span className="mr-1">Popular:</span>
        {POPULAR_SEARCHES.map((city, i) => (
          <Fragment key={city}>
            {i > 0 && <span aria-hidden="true"> · </span>}
            <Link
              to={`/opportunities?q=${encodeURIComponent(city)}`}
              onClick={() =>
                trackOpportunitySearch(city, Number.NaN, {
                  source: "home_popular",
                })
              }
              className="whitespace-nowrap text-muted-foreground underline decoration-1 underline-offset-[0.16em] transition-colors duration-150 ease-ledger hover:text-foreground"
            >
              {city}
            </Link>
          </Fragment>
        ))}
      </p>
    </form>
  );
}

/* ------------------------------------------------------------------------- */
/* Hero                                                                       */
/* ------------------------------------------------------------------------- */

/** Short on purpose: the first openings show under it without scrolling far. */
function Hero({ stats }: { stats: ReturnType<typeof useSiteStats> }) {
  const count = stats.opportunities;
  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate overflow-hidden pb-12 pt-[calc(var(--nav-height)+2.5rem)] md:pb-20 md:pt-[calc(var(--nav-height)+4.5rem)]"
    >
      {/* Footage plus a readability scrim, darker on the text side. */}
      <BackgroundHeroVideo clip={HERO_BACKGROUND} className="-z-20" />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(18,14,12,0.68)_0%,rgba(18,14,12,0.78)_100%)] md:bg-[linear-gradient(90deg,rgba(18,14,12,0.84)_0%,rgba(18,14,12,0.62)_45%,rgba(18,14,12,0.25)_100%)]"
      />
      {/* "dark" scopes the dark-theme tokens to the hero so text and the search box stay legible on video. */}
      <div className="dark container grid grid-cols-[minmax(0,1fr)] lg:grid-cols-12">
        <div className="lg:col-span-7 xl:col-span-6">
          <h1
            id="hero-title"
            className="font-display text-display font-medium text-foreground max-sm:text-[2.25rem] max-sm:leading-[1.08]"
          >
            {HOME_HEADING}
          </h1>
          <p className="mt-5 max-w-[34rem] text-body-lg text-muted-foreground md:mt-6">
            {homeIntro(count ? fmt(count) : null)}
          </p>
          <div className="mt-7 max-w-[34rem] md:mt-8">
            <HomeSearch id="hero" />
          </div>
          <p className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-ui text-muted-foreground">
            <span>Free. No account needed to search.</span>
            {MAP_AVAILABLE && (
              <Link to="/map" className="link">
                Or browse the map
              </Link>
            )}
          </p>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------- */
/* How it works: three steps                                                  */
/* ------------------------------------------------------------------------- */

function HowItWorks() {
  return (
    <Section spacing="sm" contained aria-labelledby="how-title" className="md:py-16">
      <DrawnRule className="mb-10 md:mb-14" />
      <SectionHeading id="how-title" title="How it works" />
      <ol className="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-3 md:gap-10">
        {HOME_STEPS.map((s, i) => (
          <li key={s.title}>
            <h3 className="flex items-baseline gap-3 font-display text-[1.5rem] font-medium leading-[1.15] tracking-[-0.02em] text-foreground">
              <span className="font-mono text-body text-muted-foreground" aria-hidden="true">
                {i + 1}
              </span>
              {s.title}
            </h3>
            <p className="mt-2 max-w-[28rem] text-body text-muted-foreground">{s.body}</p>
            {s.link && (
              <p className="mt-3 text-ui">
                <Link to={s.link.to} className="link">
                  {s.link.label}
                </Link>
              </p>
            )}
          </li>
        ))}
      </ol>
    </Section>
  );
}

/* ------------------------------------------------------------------------- */
/* Browse by state: a compact grid of links                                   */
/* ------------------------------------------------------------------------- */

function BrowseByState() {
  return (
    <Section spacing="sm" contained aria-labelledby="states-title" className="md:py-16">
      <DrawnRule className="mb-10 md:mb-14" />
      <SectionHeading
        id="states-title"
        title="Start with your state"
        action={
          <Link to="/clinical-volunteering" className="link">
            See all 50 states and DC
          </Link>
        }
      />
      <ul className="grid grid-cols-2 gap-x-8 sm:grid-cols-3 lg:grid-cols-6">
        {TOP_STATES.map((s) => (
          <li key={s.slug} className="border-t border-border">
            <Link
              to={stateHref(s)}
              className="group flex items-baseline justify-between gap-3 py-3 text-body font-medium text-foreground transition-colors duration-150 ease-ledger hover:text-primary"
            >
              <span>{s.name}</span>
              <span className="font-mono text-meta text-muted-foreground">{s.abbr}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* ------------------------------------------------------------------------- */
/* FAQ: plain disclosure list                                                 */
/* ------------------------------------------------------------------------- */

function Faq() {
  return (
    <Section spacing="sm" contained divider aria-labelledby="faq-title" className="md:py-16">
      <div className="max-w-[48rem]">
        <SectionHeading
          id="faq-title"
          title="Questions students ask us"
          description={
            <>
              Something else?{" "}
              <Link to="/contact" className="link">
                Send us a message
              </Link>
              .
            </>
          }
        />
        {/* Native <details>: every answer is in the DOM for crawlers and answer engines. */}
        <FaqList faqs={HOME_FAQS} />
        <p className="mt-6 text-ui text-muted-foreground">
          <Link to="/guides" className="link">
            Read the guides
          </Link>
          {" · "}
          <Link to="/connect" className="link">
            Use ClinicalHours in Claude or ChatGPT
          </Link>
        </p>
        <p className="mt-2 text-meta text-muted-foreground">Last updated {HOME_LAST_UPDATED}.</p>
      </div>
    </Section>
  );
}

export default Home;
