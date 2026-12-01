import { Fragment, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { Section, SectionHeading } from "@/components/layout/Section";
import { DataLabel } from "@/components/layout/DataLabel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FaqList } from "@/components/seo/SeoParts";
import { ProductScreenshot } from "@/components/media/ProductScreenshot";
import { BackgroundHeroVideo, type BackgroundClip } from "@/components/media/BackgroundHeroVideo";

/** Full-bleed hero loop: hospital atrium, color-graded and dimmed at encode time (public/media/old-2.*). */
const HERO_BACKGROUND: BackgroundClip = { name: "old-2", description: "People crossing a sunlit hospital atrium" };
import { PRODUCT_SCREENS } from "@/components/media/screens";
import { useSiteStats } from "@/components/marketing/useSiteStats";
import { TOP_STATES, stateHref } from "@/components/marketing/topStates";
import { hasStoredSession } from "@/components/marketing/storedSession";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, SUPPORT_EMAIL, HOME_LAST_UPDATED } from "@/lib/site";
import { trackOpportunitySearch } from "@/lib/tracking";
import { cn } from "@/lib/utils";
import logoMark from "@/assets/logo.png";

/* ------------------------------------------------------------------------- */
/* Content                                                                    */
/* ------------------------------------------------------------------------- */

const POPULAR_SEARCHES = ["Houston, TX", "Los Angeles, CA", "Chicago, IL"];

const FAQS: { q: string; a: string }[] = [
  {
    q: "What is ClinicalHours?",
    a: "ClinicalHours is a free website for pre-med, pre-PA and pre-nursing students. It lists hospitals, clinics, hospices and EMT programs across the United States, shows how to apply to volunteer, and lets you log clinical hours and journal entries in one place for your AMCAS or CASPA application.",
  },
  {
    q: "How do I find clinical volunteering near me?",
    a: "Search your city or ZIP on ClinicalHours. Results are sorted by distance and show whether each hospital, clinic or hospice is taking volunteers. Open a listing to see the application link, then save it to your tracker. You do not need an account to search.",
  },
  {
    q: "Does ClinicalHours show if a hospital is accepting volunteers?",
    a: "Yes, where we can find it. A crawler reads each hospital's own volunteer page and records a status such as accepting, rolling or opening soon, with the date it was last checked. Programs change often, so confirm on the hospital's own site before you apply.",
  },
  {
    q: "What counts as clinical experience for pre-med, pre-PA and pre-nursing students?",
    a: "Clinical experience is time spent in a healthcare setting where you interact with patients or watch care happen up close. That includes hospital and hospice volunteering, scribing, EMT or CNA work, medical assistant roles and physician shadowing. Admissions committees want to see that you understand what patient care involves.",
  },
  {
    q: "How many clinical hours do I need?",
    a: "There is no official minimum for most medical schools, and many successful applicants report a few hundred hours gathered steadily over time. PA programs usually set explicit patient-care hour requirements, which range from none to a couple of thousand hours. Check each program you are applying to.",
  },
  {
    q: "Is ClinicalHours free?",
    a: "Yes. Searching every listing, the map, saving opportunities, tracking applications, logging hours and exporting them for AMCAS are free. An optional Premium plan adds AI writing tools such as the AMCAS description writer.",
  },
  {
    q: "Do I need an account to search?",
    a: "No. You can search and browse every opportunity without signing up. A free account lets you save opportunities, track application status, log hours and leave reviews for other students.",
  },
  {
    q: "Can I track my hours and export them for my application?",
    a: "Yes. The hour tracker keeps each experience with dates, hours, contact and notes. It exports everything in a format that maps to the AMCAS Work & Activities section, so you are not digging through old notes when applications open.",
  },
  {
    q: "Does ClinicalHours work with ChatGPT and Claude?",
    a: "Yes. A free connector lets you ask Claude or ChatGPT questions like which hospitals near you are taking volunteers. Answers come from the same directory, with each program's application status and the date it was checked. The connect page has setup steps for both.",
  },
  {
    q: "How accurate are the listings?",
    a: "Listings are built from public information about hospitals, clinics, hospices and EMT programs, and student reviews add first-hand detail. Volunteer programs change often, so confirm details with the site before applying. If something is out of date, tell us from any listing and we will fix it.",
  },
];

const STEPS: {
  title: string;
  body: string;
  screen?: (typeof PRODUCT_SCREENS)[keyof typeof PRODUCT_SCREENS];
  link?: { to: string; label: string };
}[] = [
  {
    title: "Search your city",
    body: "Type a city or ZIP. Results come back closest first, with application links.",
    screen: PRODUCT_SCREENS.search,
    link: { to: "/opportunities", label: "Search opportunities" },
  },
  {
    title: "Save places and apply",
    body: "Save the ones worth a call. Track who you contacted and what they said.",
    screen: PRODUCT_SCREENS.detail,
    link: { to: "/map", label: "Or browse the map" },
  },
  {
    title: "Log each shift",
    body: "Add dates, hours and a note. Export it when you fill in AMCAS.",
    link: { to: "/clinical-hours-tracker", label: "See how the hour tracker works" },
  },
];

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

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  return (
    <PageShell background="plain" contained={false} offsetNav={false} mainClassName="pb-0 md:pb-0">
      <SEO
        title="ClinicalHours: Find clinical volunteering and shadowing near you"
        brandSuffix={false}
        description={`Search ${stats.opportunities ? fmt(stats.opportunities) : "thousands of"} hospitals, clinics, hospices and EMT programs for clinical volunteering, shadowing and clinical hours. Free for pre-med, pre-PA and pre-nursing students, with an hour tracker and AMCAS export.`}
        path="/"
        jsonLd={[
          {
            "@context": "https://schema.org",
            "@type": "Organization",
            name: SITE_NAME,
            url: `${SITE_URL}/`,
            logo: `${SITE_URL}/media/logo-512.png`,
            description: SITE_DESCRIPTION,
            email: SUPPORT_EMAIL,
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
          faqJsonLd,
        ]}
      />

      <Hero stats={stats} />
      <AnswerBlock count={stats.opportunities} />
      <HowItWorks />
      <BrowseByState />
      <Faq />
      <ClosingBand />
    </PageShell>
  );
}

/* ------------------------------------------------------------------------- */
/* Search (hero)                                            */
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
                onClick={() => trackOpportunitySearch(city, Number.NaN, { source: "home_popular" })}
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

function Hero({ stats }: { stats: ReturnType<typeof useSiteStats> }) {
  const count = stats.opportunities;
  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate flex min-h-[min(100svh,56rem)] items-center overflow-hidden pb-16 pt-[calc(var(--nav-height)+3rem)] md:pb-24 md:pt-[calc(var(--nav-height)+5rem)]"
    >
      <BackgroundHeroVideo clip={HERO_BACKGROUND} className="-z-20" />
      {/* Readability scrim: heavier on the text side and at the bottom; the clip itself is already graded and dimmed. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(18,14,12,0.62)_0%,rgba(18,14,12,0.72)_55%,rgba(18,14,12,0.86)_100%)] md:bg-[linear-gradient(90deg,rgba(18,14,12,0.82)_0%,rgba(18,14,12,0.62)_42%,rgba(18,14,12,0.18)_100%),linear-gradient(0deg,rgba(18,14,12,0.55)_0%,rgba(18,14,12,0)_40%)]"
      />
      {/* "dark" scopes the dark-theme tokens to the hero so existing components stay legible on video. */}
      <div className="dark container grid grid-cols-[minmax(0,1fr)] items-center gap-12 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-7 xl:col-span-6">
          <h1 id="hero-title" className="font-display text-display font-medium text-foreground">
            Find clinical volunteering near you. Track every hour.
          </h1>
          <p className="mt-6 max-w-[34rem] text-body-lg text-muted-foreground">
            ClinicalHours is a free directory of {count ? <span className="tabular-nums">{fmt(count)} </span> : null}
            hospitals, clinics and hospices in all 50 states, with application links and volunteer status where we can
            find it. Made for pre-med, pre-PA and pre-nursing students.
          </p>
          <div className="mt-8 max-w-[34rem]">
            <HomeSearch id="hero" />
          </div>

          <p className="mt-8 text-ui text-muted-foreground">
            Free. No account needed to search.
            {stats.hospitals && stats.clinics ? (
              <>
                {" "}
                <span className="tabular-nums">{fmt(stats.hospitals)}</span> hospitals,{" "}
                <span className="tabular-nums">{fmt(stats.clinics)}</span> clinics.
              </>
            ) : null}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Button asChild variant="secondary">
              <Link to="/auth?mode=signup">Create a free account</Link>
            </Button>
            <Link to="/opportunities?tour=1" className="link text-ui">
              Take a 30-second tour
            </Link>
            <Link to="/map" className="link text-ui">
              Or browse the map
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------- */
/* Answer block: a short, quotable definition for readers and answer engines  */
/* ------------------------------------------------------------------------- */

function AnswerBlock({ count }: { count: number | null }) {
  return (
    <Section spacing="md" contained aria-labelledby="what-title">
      <div className="max-w-[44rem]">
        <h2
          id="what-title"
          className="font-display text-[1.5rem] font-medium leading-[1.15] tracking-[-0.02em] text-foreground sm:text-h2"
        >
          What is ClinicalHours?
        </h2>
        <p className="mt-4 text-body-lg text-foreground">
          ClinicalHours is a free website for pre-med, pre-PA and pre-nursing students. It lists hospitals, clinics,
          hospices and EMT programs across the United States, shows how to apply to volunteer, and lets you log your
          clinical hours and journal entries in one place for your AMCAS or CASPA application.
        </p>
        <p className="mt-4 text-body text-muted-foreground">
          <strong className="font-semibold text-foreground">Clinical hours</strong> are time you spend in a healthcare
          setting around patients, such as volunteering, scribing, EMT or CNA work, or shadowing.
        </p>
        <ul className="mt-6 list-disc space-y-1 pl-5 text-body text-foreground marker:text-muted-foreground">
          <li>
            {count ? <span className="tabular-nums">{fmt(count)} listings</span> : "Listings"} in 50 states and DC
          </li>
          <li>Free to search, save and log hours</li>
          <li>Optional Premium adds AI writing tools</li>
        </ul>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------------- */
/* How it works: numbered process list                                        */
/* ------------------------------------------------------------------------- */

function HowItWorks() {
  return (
    <Section spacing="md" contained divider aria-labelledby="how-title">
      <SectionHeading id="how-title" title="How it works" description="Three steps from searching to your first logged shift." />
      <ol className="space-y-16 md:space-y-24">
        {STEPS.map((step, i) => (
          <li
            key={step.title}
            className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-12 lg:gap-12"
          >
            <div className={cn("lg:col-span-4", step.screen && i % 2 === 1 && "lg:order-2 lg:col-start-9")}>
              <span
                aria-hidden="true"
                className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-primary bg-background text-ui font-semibold tabular-nums text-primary"
              >
                {i + 1}
              </span>
              <h3 className="mt-3 text-h3 font-semibold text-foreground">
                <span className="sr-only">Step {i + 1}: </span>
                {step.title}
              </h3>
              <p className="mt-2 text-body text-muted-foreground">{step.body}</p>
              {step.link && (
                <p className="mt-3 text-ui">
                  <Link to={step.link.to} className="link">
                    {step.link.label}
                  </Link>
                </p>
              )}
              {i === STEPS.length - 1 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-ui text-muted-foreground">
                  <span>
                    Want a first draft of your 700-character descriptions?{" "}
                    <Link to="/amcas" className="link">
                      Try the AMCAS writer
                    </Link>
                  </span>
                  <Badge variant="premium">Premium</Badge>
                </div>
              )}
            </div>
            {step.screen && (
              <div className={cn("lg:col-span-8", i % 2 === 1 && "lg:order-1 lg:col-start-1 lg:row-start-1")}>
                <ProductScreenshot screen={step.screen} />
              </div>
            )}
          </li>
        ))}
      </ol>
    </Section>
  );
}

/* ------------------------------------------------------------------------- */
/* Browse by state: plain link columns                                        */
/* ------------------------------------------------------------------------- */

function BrowseByState() {
  return (
    <Section spacing="md" contained divider aria-labelledby="states-title">
      <SectionHeading
        id="states-title"
        title="Start with your state"
        description="These 12 have the most listings. Every state and DC has at least a few."
        action={
          <Link to="/clinical-volunteering" className="link">
            See all 50 states and DC
          </Link>
        }
      />
      <ul className="grid grid-cols-2 gap-x-8 border-t border-border sm:grid-cols-3 lg:grid-cols-4">
        {TOP_STATES.map((s) => (
          <li key={s.slug} className="border-b border-border">
            <Link
              to={stateHref(s)}
              className="group flex items-baseline justify-between gap-3 py-3 text-ui font-medium text-foreground"
            >
              <span className="decoration-1 underline-offset-[0.16em] group-hover:underline">{s.name}</span>
              <DataLabel className="text-muted-foreground">{s.abbr}</DataLabel>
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
    <Section spacing="md" contained divider aria-labelledby="faq-title">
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
        <FaqList faqs={FAQS} />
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

/* ------------------------------------------------------------------------- */
/* Closing band: one button, two sentences of story                           */
/* ------------------------------------------------------------------------- */

function ClosingBand() {
  return (
    <Section spacing="md" tone="sunken" aria-labelledby="proof-title" className="overflow-hidden border-t border-border">
      {/* The logo swirl, used once on this page: large, faint, cropped at the right edge. */}
      <img
        src={logoMark}
        alt=""
        aria-hidden="true"
        width={512}
        height={512}
        loading="lazy"
        decoding="async"
        className="pointer-events-none absolute -right-24 top-1/2 hidden h-96 w-96 -translate-y-1/2 select-none object-contain opacity-[0.08] md:block"
      />
      <div className="container relative">
        <div className="max-w-[40rem]">
          <h2
            id="proof-title"
            className="font-display text-[1.5rem] font-medium leading-[1.15] tracking-[-0.02em] text-foreground sm:text-h2"
          >
            Ready to find your first shift?
          </h2>
          <p className="mt-3 text-body-lg text-muted-foreground">
            We built ClinicalHours because finding clinical experience as a pre-med took far longer than it should
            have. Now every option is in one place, so you can spend your time volunteering.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button asChild size="lg">
              <Link to="/auth?mode=signup">Create a free account</Link>
            </Button>
            <span className="text-ui text-muted-foreground">Free. Takes about a minute.</span>
          </div>
        </div>
      </div>
    </Section>
  );
}

export default Home;
