import { Fragment, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { usePath } from "@/components/profile/usePath";
import { showsAmcasTools } from "@/lib/path";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { Section, SectionHeading } from "@/components/layout/Section";
import { Button } from "@/components/ui/button";
import { FaqList } from "@/components/seo/SeoParts";
import { useSiteStats } from "@/components/marketing/useSiteStats";
import { TOP_STATES, stateHref } from "@/components/marketing/topStates";
import { BackgroundHeroVideo, type BackgroundClip } from "@/components/media/BackgroundHeroVideo";
import { SearchDemo } from "@/components/landing/SearchDemo";
import { Journey, type JourneyStep } from "@/components/landing/Journey";
import { DrawnRule } from "@/components/landing/demoParts";
import { hasStoredSession } from "@/components/marketing/storedSession";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, SCHEMA_EMAIL, HOME_LAST_UPDATED } from "@/lib/site";
import { trackOpportunitySearch } from "@/lib/tracking";
import { MAP_AVAILABLE } from "@/lib/mapbox";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------------- */
/* Content                                                                    */
/* ------------------------------------------------------------------------- */

/** Footage for the hero frame: hospital atrium, color-graded and dimmed at encode time (public/media/old-2.*). */
const HERO_BACKGROUND: BackgroundClip = { name: "old-2", description: "People crossing a sunlit hospital atrium" };

const POPULAR_SEARCHES = ["Houston, TX", "Los Angeles, CA", "Chicago, IL"];

const FAQS: { q: string; a: string }[] = [
  {
    q: "What is ClinicalHours?",
    a: "ClinicalHours is a free website for pre-med, pre-PA and pre-nursing students. It lists hospitals, clinics, hospices and EMT programs across the United States, shows how to apply to volunteer, and lets you log clinical hours and journal entries in one place for your AMCAS or CASPA application.",
  },
  {
    q: "How do I find clinical volunteering near me?",
    a: "Search your city or ZIP on ClinicalHours. Add your city, ZIP code or location and results sort by distance; otherwise they are A to Z. Each one shows whether each hospital, clinic or hospice is taking volunteers. Open a listing to see the application link, then save it to your tracker. You do not need an account to search.",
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
    a: "Listings are built from public information about hospitals, clinics, hospices and EMT programs, and students can add reviews with first-hand detail. Volunteer programs change often, so confirm details with the site before applying. If something is out of date, tell us from any listing and we will fix it.",
  },
];

const STEPS: {
  title: string;
  body: string;
  link?: { to: string; label: string };
}[] = [
  {
    title: "Find it",
    body: "Search your city. Where we've checked a program's own site, you'll see its status and the date.",
    link: { to: "/opportunities", label: "Search opportunities" },
  },
  {
    title: "Apply",
    body: "Save it, apply, and set a follow-up date.",
    link: MAP_AVAILABLE
      ? { to: "/map", label: "Or browse the map" }
      : {
          to: "/volunteer-openings",
          label: "Hospitals accepting volunteers now",
        },
  },
  {
    title: "Hear back",
    body: "Mark it accepted and keep the orientation date.",
    link: {
      to: "/volunteer-openings",
      label: "Hospitals accepting volunteers now",
    },
  },
  {
    title: "Log the shift",
    body: "Date, hours, a note. Your total moves toward your goal.",
    link: { to: "/clinical-hours-tracker", label: "See the hour tracker" },
  },
  {
    title: "Write it down",
    body: "A line while it's fresh. It's all there when applications open.",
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
    <PageShell background="plain" contained={false} offsetNav={false} navOverlay mainClassName="pb-0 md:pb-0">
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

/**
 * The atrium footage behind the hero and the closing band: video, a readability scrim (darker on the
 * text side) and optional fades into the paper background so the footage never ends on a hard edge.
 * The parent must be `relative isolate overflow-hidden`; content sits above it.
 */
function VideoBackdrop({ fadeTop = false, fadeBottom = false }: { fadeTop?: boolean; fadeBottom?: boolean }) {
  return (
    <>
      <BackgroundHeroVideo clip={HERO_BACKGROUND} className="-z-20" />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(18,14,12,0.62)_0%,rgba(18,14,12,0.7)_60%,rgba(18,14,12,0.45)_100%)] md:bg-[linear-gradient(90deg,rgba(18,14,12,0.82)_0%,rgba(18,14,12,0.6)_45%,rgba(18,14,12,0.2)_100%)]"
      />
      {fadeTop && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 -z-10 h-40 bg-gradient-to-t from-transparent via-background/70 to-background md:h-56"
        />
      )}
      {fadeBottom && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 -z-10 h-56 bg-gradient-to-b from-transparent via-background/70 to-background md:h-72"
        />
      )}
    </>
  );
}

function Hero({ stats }: { stats: ReturnType<typeof useSiteStats> }) {
  const count = stats.opportunities;
  return (
    <>
      <section
        aria-labelledby="hero-title"
        className="relative isolate flex min-h-[min(100svh,56rem)] items-center overflow-hidden pb-40 pt-[calc(var(--nav-height)+2.5rem)] md:pb-56 md:pt-[calc(var(--nav-height)+4rem)]"
      >
        <VideoBackdrop fadeBottom />
        {/* "dark" scopes the dark-theme tokens to the hero so text and the search box stay legible on video. */}
        <div className="dark container grid grid-cols-[minmax(0,1fr)] lg:grid-cols-12">
          <div className="lg:col-span-7 xl:col-span-6">
            <h1
              id="hero-title"
              className="font-display text-display font-medium text-foreground max-sm:text-[2.25rem] max-sm:leading-[1.08]"
            >
              Find clinical volunteering near you. Track every hour.
            </h1>
            <p className="mt-5 max-w-[34rem] text-body-lg text-muted-foreground md:mt-6">
              A free directory of {count ? <span className="tabular-nums">{fmt(count)} </span> : null}
              hospitals, clinics and hospices for pre-med, pre-PA and pre-nursing students.
            </p>
            <div className="mt-7 max-w-[34rem] md:mt-8">
              <HomeSearch id="hero" />
            </div>
            <p className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-ui text-muted-foreground">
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
      {/* The example sheet rises out of the faded footage, bridging the hero and the page. */}
      <div className="container relative z-10 -mt-28 md:-mt-40">
        <SearchDemo className="mx-auto max-w-3xl shadow-[0_24px_60px_-20px_rgba(18,14,12,0.35)]" />
      </div>
    </>
  );
}

/* ------------------------------------------------------------------------- */
/* Answer block: a short, quotable definition for readers and answer engines  */
/* ------------------------------------------------------------------------- */

function AnswerBlock({ count }: { count: number | null }) {
  return (
    <Section spacing="sm" contained aria-labelledby="what-title" className="md:py-20">
      <DrawnRule className="mb-10 md:mb-14" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-12 lg:gap-x-14">
        <h2
          id="what-title"
          className="font-display text-[1.5rem] font-medium leading-[1.15] tracking-[-0.02em] text-foreground sm:text-h2 lg:col-span-4"
        >
          What is ClinicalHours?
        </h2>
        <div className="max-w-[44rem] lg:col-span-7 lg:col-start-6">
          <p className="text-body-lg text-foreground">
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
      </div>
    </Section>
  );
}
/* ------------------------------------------------------------------------- */
/* How it works: numbered process list                                        */
/* ------------------------------------------------------------------------- */

function HowItWorks() {
  const mdPath = showsAmcasTools(usePath());
  const steps: JourneyStep[] = STEPS.map((step, i) => ({
    title: step.title,
    body: step.body,
    extra: (
      <>
        {step.link && (
          <p className="mt-3 text-ui">
            <Link to={step.link.to} className="link">
              {step.link.label}
            </Link>
          </p>
        )}
        {i === STEPS.length - 1 && mdPath && (
          <p className="mt-3 text-ui text-muted-foreground">
            Need a first draft of your 700-character descriptions?{" "}
            <Link to="/amcas" className="link">
              Try the AMCAS writer
            </Link>{" "}
            (Premium)
          </p>
        )}
      </>
    ),
  }));
  return (
    <Section spacing="md" contained aria-labelledby="how-title">
      <DrawnRule className="mb-10 md:mb-14" />
      <SectionHeading
        id="how-title"
        title="One listing, start to finish"
        description="Follow one example from search to your application."
      />
      <Journey steps={steps} />
    </Section>
  );
}
/* ------------------------------------------------------------------------- */
/* Browse by state: a slow row of links                                       */
/* ------------------------------------------------------------------------- */

function BrowseByState() {
  return (
    <Section spacing="md" contained aria-labelledby="states-title">
      <DrawnRule className="mb-10 md:mb-14" />
      <SectionHeading
        id="states-title"
        title="Start with your state"
        description="The 12 with the most listings. Every state and DC has some."
        action={
          <Link to="/clinical-volunteering" className="link">
            See all 50 states and DC
          </Link>
        }
      />
      <ul className="grid grid-cols-2 gap-x-8 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-12">
        {TOP_STATES.map((s) => (
          <li key={s.slug} className="border-t border-border">
            <Link
              to={stateHref(s)}
              className="group flex items-baseline justify-between gap-3 py-3.5 text-body font-medium text-foreground transition-colors duration-150 ease-ledger hover:text-primary"
            >
              <span className="transition-transform duration-200 ease-ledger group-hover:translate-x-1 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0">
                {s.name}
              </span>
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
    <section
      aria-labelledby="proof-title"
      className="relative isolate overflow-hidden pb-40 pt-48 md:pb-56 md:pt-64"
    >
      <VideoBackdrop fadeTop fadeBottom />
      {/* Same footage and dark tokens as the hero, so the page opens and closes on one picture. */}
      <div className="dark container">
        <div className="max-w-[40rem]">
          <h2
            id="proof-title"
            className="font-display text-[1.75rem] font-medium leading-[1.12] tracking-[-0.02em] text-foreground sm:text-h1"
          >
            Ready to find your first shift?
          </h2>
          <p className="mt-3 text-body-lg text-muted-foreground">
            Every option in one place, so you can spend your time volunteering.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button asChild size="lg">
              <Link to="/auth?mode=signup">Create a free account</Link>
            </Button>
            <span className="text-ui text-muted-foreground">Free. Takes about a minute.</span>
          </div>
        </div>
      </div>
    </section>
  );
}

export default Home;
