import { Fragment, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { Section, SectionHeading } from "@/components/layout/Section";
import { Stat, StatRow } from "@/components/layout/Stat";
import { DataLabel } from "@/components/layout/DataLabel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ProductScreenshot } from "@/components/media/ProductScreenshot";
import { BackgroundHeroVideo, type BackgroundClip } from "@/components/media/BackgroundHeroVideo";

/** Full-bleed hero loop: hospital atrium, color-graded and dimmed at encode time (public/media/old-2.*). */
const HERO_BACKGROUND: BackgroundClip = { name: "old-2", description: "People crossing a sunlit hospital atrium" };
import { PRODUCT_SCREENS } from "@/components/media/screens";
import { getHumanClip } from "@/components/media/humanClips";
import { useSiteStats, STUDENT_COUNT_RPC as STUDENT_COUNT_ENABLED } from "@/components/marketing/useSiteStats";
import { TOP_STATES, stateHref } from "@/components/marketing/topStates";
import { hasStoredSession } from "@/components/marketing/storedSession";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, SUPPORT_EMAIL } from "@/lib/site";
import { trackOpportunitySearch } from "@/lib/tracking";
import { cn } from "@/lib/utils";
import logoMark from "@/assets/logo.png";

/* ------------------------------------------------------------------------- */
/* Content                                                                    */
/* ------------------------------------------------------------------------- */

const POPULAR_SEARCHES = ["Houston, TX", "Los Angeles, CA", "Chicago, IL", "New York, NY", "Phoenix, AZ"];

const FAQS: { q: string; a: string }[] = [
  {
    q: "What counts as clinical experience for pre-med, pre-PA and pre-nursing students?",
    a: "Clinical experience means time spent in a healthcare setting where you interact with patients or watch care happen up close: hospital and hospice volunteering, scribing, EMT or CNA work, medical assistant roles and physician shadowing. Admissions committees want to see that you understand what patient care actually involves.",
  },
  {
    q: "How many clinical hours do I need?",
    a: "There is no single official number. Most medical schools do not publish a minimum, and many successful applicants report a few hundred hours of clinical experience gathered steadily over time. PA programs usually set explicit patient-care hour requirements, which range from none to a couple of thousand hours. Always check each program you are applying to.",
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
    a: "Yes. The hour tracker keeps each experience with dates, hours, contact and notes, and exports everything in a format that maps to the AMCAS Work & Activities section.",
  },
  {
    q: "How accurate are the listings?",
    a: "Listings are built from public information about hospitals, clinics, hospices and EMT programs, and student reviews add first-hand detail. Volunteer programs change often, so confirm details with the site before applying. If something is out of date, tell us from any listing and we will fix it.",
  },
];

const STEPS: { title: string; body: string; link?: { to: string; label: string } }[] = [
  {
    title: "Find a place",
    body: "Search your city or ZIP. Before you get attached to one, check the minimum age and whether it takes students at all.",
    link: { to: "/opportunities", label: "Search opportunities" },
  },
  {
    title: "Call or apply",
    body: "Follow the steps on the listing. A lot of hospitals want a TB test, a background check and an orientation first, so start a few weeks before you want to begin. Mark each place as saved, applied or accepted so you know who you're waiting on.",
  },
  {
    title: "Log your hours",
    body: "After each shift, write down the date, the hours and one thing you saw. When AMCAS opens you export the list instead of digging through old notes.",
    link: { to: "/clinical-hours-tracker", label: "See how the hour tracker works" },
  },
];

const FEATURED_GUIDE = {
  slug: "how-many-clinical-hours-for-medical-school",
  title: "How many clinical hours do you need for medical school?",
  body: "There's no official minimum for MD or DO programs. This guide collects the ranges advisors actually give for clinical, shadowing and volunteer hours, with sources.",
};

const MORE_GUIDES = [
  { slug: "what-counts-as-clinical-experience", title: "What counts as clinical experience" },
  { slug: "how-to-find-physician-shadowing", title: "How to find physician shadowing, with an email template" },
  { slug: "hospice-volunteering-for-pre-meds", title: "Hospice volunteering: what you do and how to start" },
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
        description="Search 9,500+ hospitals, clinics, hospices and EMT programs for clinical volunteering, shadowing and clinical hours. Free for pre-med, pre-PA and pre-nursing students, with an hour tracker and AMCAS export."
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
      <ProductTour />
      <HowItWorks />
      <BrowseByState />
      <Guides />
      <Faq />
      <OurStory />
      <ProofBand opportunities={stats.opportunities} />
    </PageShell>
  );
}

/* ------------------------------------------------------------------------- */
/* Search (hero and closing band)                                            */
/* ------------------------------------------------------------------------- */

function HomeSearch({ id, size = "lg" }: { id: string; size?: "lg" | "md" }) {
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

  const lg = size === "lg";

  return (
    <form role="search" onSubmit={onSubmit} className="w-full">
      <label htmlFor={`home-search-${id}`} className={cn("mb-2 block text-ui font-medium text-foreground", !lg && "sr-only")}>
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
              "w-full rounded-md border border-border-strong bg-surface pl-9 pr-3 text-foreground transition-colors duration-150 ease-ledger placeholder:text-muted-foreground hover:border-foreground/60",
              lg ? "h-12 text-body" : "h-10 text-ui",
            )}
          />
        </div>
        <Button type="submit" size={lg ? "lg" : "default"} className="shrink-0">
          Search
        </Button>
      </div>
      {lg && (
        <p className="mt-3 text-meta leading-6 text-muted-foreground">
          <span className="mr-1">Try</span>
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
      )}
    </form>
  );
}

/* ------------------------------------------------------------------------- */
/* Hero                                                                       */
/* ------------------------------------------------------------------------- */

function CountValue({ value, ready }: { value: number | null; ready: boolean }) {
  if (value !== null) return <>{fmt(value)}</>;
  if (!ready) return <Skeleton className="h-6 w-16" aria-label="Loading" />;
  return <>Not available</>;
}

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
            Find clinical hours near you, then keep track of them.
          </h1>
          <p className="mt-6 max-w-[34rem] text-body-lg text-muted-foreground">
            A free directory of {count ? <span className="tabular-nums">{fmt(count)} </span> : null}hospitals, clinics,
            hospices and EMT programs in all 50 states. Search your city, see what's closest, and start calling
            this week.
          </p>
          <div className="mt-8 max-w-[34rem]">
            <HomeSearch id="hero" />
          </div>

          <StatRow className="mt-12">
            <Stat value={<CountValue value={stats.hospitals} ready={stats.ready} />} label="Hospitals" />
            <Stat value={<CountValue value={stats.clinics} ready={stats.ready} />} label="Clinics" />
            {STUDENT_COUNT_ENABLED && (
              <Stat value={<CountValue value={stats.students} ready={stats.ready} />} label="Students signed up" />
            )}
            <Stat value="50 + DC" label="States covered" />
          </StatRow>

          <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Button asChild variant="secondary">
              <Link to="/auth?mode=signup">Create a free account</Link>
            </Button>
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
/* Product tour: editorial, alternating text + real recordings                */
/* ------------------------------------------------------------------------- */

function ProductTour() {
  const rows = [
    {
      screen: PRODUCT_SCREENS.search,
      title: "Results come back sorted by distance",
      body: "Type a city or ZIP and every hospital, clinic, hospice and EMT program comes back closest first. Save the ones worth a call. You don't need an account to look around.",
      link: { to: "/opportunities", label: "Search opportunities" },
    },
    {
      screen: PRODUCT_SCREENS.detail,
      title: "Or zoom in on the map",
      body: "Every listing is pinned. Zoom into your town, or the one you'll be in for the summer, and click a pin to open the listing.",
      link: { to: "/map", label: "Browse the map" },
    },
  ];

  return (
    <Section spacing="md" contained divider aria-labelledby="tour-title">
      <SectionHeading
        id="tour-title"
        title="This is what searching looks like"
        description="Screenshots of the actual site."
      />
      <div className="space-y-16 md:space-y-24">
        {rows.map((row, i) => (
          <div key={row.screen.name} className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-12 lg:gap-12">
            <div className={cn("lg:col-span-4", i % 2 === 1 && "lg:order-2 lg:col-start-9")}>
              <h3 className="text-h3 font-semibold text-foreground">{row.title}</h3>
              <p className="mt-3 text-body text-muted-foreground">{row.body}</p>
              <p className="mt-4 text-ui">
                <Link to={row.link.to} className="link">
                  {row.link.label}
                </Link>
              </p>
            </div>
            <div className={cn("lg:col-span-8", i % 2 === 1 && "lg:order-1 lg:col-start-1 lg:row-start-1")}>
              <ProductScreenshot screen={row.screen} />
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------------- */
/* How it works: numbered process list                                        */
/* ------------------------------------------------------------------------- */

function HowItWorks() {
  const frontDesk = getHumanClip("human-3");
  return (
    <Section spacing="md" contained divider aria-labelledby="how-title">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-12 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <SectionHeading
            id="how-title"
            className="mb-0 lg:mb-8"
            title="How most students get their first shift"
            description="Three steps. Expect to wait a while for the volunteer office to call you back."
          />
          {frontDesk && (
            <figure className="hidden lg:block">
              <img
                src={frontDesk.poster}
                alt={frontDesk.alt}
                width={1920}
                height={1080}
                loading="lazy"
                decoding="async"
                className="aspect-[4/3] w-full rounded-lg border border-border object-cover"
              />
            </figure>
          )}
        </div>

        <ol className="lg:col-span-6 lg:col-start-7">
          {STEPS.map((step, i) => (
            <li key={step.title} className="relative pb-10 pl-14 last:pb-0">
              {i < STEPS.length - 1 && (
                <span aria-hidden="true" className="absolute bottom-0 left-4 top-9 w-px bg-border-strong" />
              )}
              <span
                aria-hidden="true"
                className="absolute left-0 top-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-primary bg-background text-ui font-semibold tabular-nums text-primary"
              >
                {i + 1}
              </span>
              <h3 className="pt-1 text-h3 font-semibold text-foreground">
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
            </li>
          ))}
        </ol>
      </div>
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
/* Guides: one featured, a few plain links                                    */
/* ------------------------------------------------------------------------- */

function Guides() {
  return (
    <Section spacing="md" contained divider aria-labelledby="guides-title">
      <SectionHeading
        id="guides-title"
        title="Read this before you call anyone"
        description="Short guides that start with the answer. Each one lists its sources."
        action={
          <Link to="/guides" className="link">
            All guides
          </Link>
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-12 lg:gap-12">
        <Link
          to={`/guides/${FEATURED_GUIDE.slug}`}
          className="group block rounded-lg border border-border bg-surface p-6 transition-colors duration-150 ease-ledger hover:border-border-strong md:p-8 lg:col-span-7"
        >
          <h3 className="font-display text-h2 font-medium text-foreground decoration-1 underline-offset-[0.12em] group-hover:underline">
            {FEATURED_GUIDE.title}
          </h3>
          <p className="mt-4 max-w-prose text-body-lg text-muted-foreground">{FEATURED_GUIDE.body}</p>
          <p className="mt-6 text-ui font-medium text-primary">Read the guide</p>
        </Link>
        <ul className="divide-y divide-border border-y border-border lg:col-span-5 lg:self-start">
          {MORE_GUIDES.map((g) => (
            <li key={g.slug}>
              <Link
                to={`/guides/${g.slug}`}
                className="block py-4 text-body font-medium text-foreground decoration-1 underline-offset-[0.16em] hover:underline"
              >
                {g.title}
              </Link>
            </li>
          ))}
        </ul>
      </div>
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
        <Accordion type="single" collapsible className="w-full border-t border-border">
          {FAQS.map((f, i) => (
            <AccordionItem key={f.q} value={`faq-${i}`} className="border-border">
              <AccordionTrigger className="gap-4 py-4 text-left text-body font-semibold text-foreground hover:no-underline">
                {f.q}
              </AccordionTrigger>
              <AccordionContent className="max-w-prose pb-5 text-body text-muted-foreground">{f.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------------- */
/* Story + proof band                                                         */
/* ------------------------------------------------------------------------- */

function OurStory() {
  return (
    <Section spacing="md" contained divider aria-labelledby="story-title">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-12 lg:gap-12">
        <h2
          id="story-title"
          className="font-display text-[1.5rem] font-medium leading-[1.15] tracking-[-0.02em] text-foreground sm:text-h2 lg:col-span-4"
        >
          Why we built this
        </h2>
        <div className="max-w-prose space-y-4 text-body-lg text-muted-foreground lg:col-span-7 lg:col-start-6">
          <p>
            As a pre-med, finding clinical experience took far longer than it should have. The openings were spread
            across hospital websites, old lists and word of mouth, and there was no easy way to tell which ones were
            real or open to students.
          </p>
          <p>
            An engineering student friend saw the same mess from the outside. Together we built ClinicalHours so the
            next student can see every option in one place and spend their time actually volunteering.
          </p>
        </div>
      </div>
    </Section>
  );
}

function ProofBand({ opportunities }: { opportunities: number | null }) {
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
            Search is free, and you don't need an account.
          </h2>
          <p className="mt-3 text-body-lg text-muted-foreground">
            {opportunities ? (
              <>
                <span className="tabular-nums">{fmt(opportunities)}</span> listings across all 50 states and DC.{" "}
              </>
            ) : (
              <>Listings across all 50 states and DC. </>
            )}
            Sign up only when you want to save places, track applications or log hours.
          </p>
          <div className="mt-8">
            <HomeSearch id="cta" size="md" />
          </div>
          <p className="mt-4 text-ui">
            <Link to="/auth?mode=signup" className="link">
              Create a free account
            </Link>
          </p>
        </div>
      </div>
    </Section>
  );
}

export default Home;
