import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  MapPin,
  PenLine,
  Search,
  Sparkles,
  Star,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { Section, SectionHeading } from "@/components/layout/Section";
import { AuroraBackground } from "@/components/layout/AuroraBackground";
import { Reveal, RevealGroup, RevealItem } from "@/components/layout/Reveal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ProductVideo } from "@/components/media/ProductVideo";
import { posterFor } from "@/components/media/mediaSources";
import { useSiteStats, roundedPlus, STUDENT_COUNT_RPC as STUDENT_COUNT_ENABLED } from "@/components/marketing/useSiteStats";
import { TOP_STATES, stateHref } from "@/components/marketing/topStates";
import { hasStoredSession } from "@/components/marketing/storedSession";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, SUPPORT_EMAIL } from "@/lib/site";
import { trackOpportunitySearch } from "@/lib/tracking";
import { cn } from "@/lib/utils";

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

const STEPS = [
  {
    icon: Search,
    title: "Search near you",
    body: "Type a city or ZIP to see hospitals, clinics, hospices and EMT programs sorted by distance, or explore them on the map.",
  },
  {
    icon: Bookmark,
    title: "Save and apply",
    body: "Save the programs that fit, follow each one's application steps, and track every status from interested to accepted.",
  },
  {
    icon: Clock,
    title: "Log hours and write",
    body: "Record your shifts and reflections as you go, then export them when it is time to write your application.",
  },
];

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

      <Hero opportunities={stats.opportunities} />
      <StatsRow stats={stats} />
      <Features />
      <BrowseByState />
      <HowItWorks />
      <Faq />
      <FinalCta />
      <OurStory />
    </PageShell>
  );
}

/* ------------------------------------------------------------------------- */
/* Hero                                                                       */
/* ------------------------------------------------------------------------- */

function HeroSearch({ id, size = "lg" }: { id: string; size?: "lg" | "md" }) {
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
      <label htmlFor={`home-search-${id}`} className="sr-only">
        City, state or ZIP code
      </label>
      <div
        className={cn(
          "flex items-center gap-2 rounded-2xl border border-border-strong bg-surface/90 p-1.5 shadow-elev-md transition-shadow",
          "focus-within:border-primary/60 focus-within:shadow-glow",
        )}
      >
        <MapPin className="ml-2.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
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
            "min-w-0 flex-1 bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none",
            size === "lg" ? "h-11 text-base" : "h-10 text-sm",
          )}
        />
        <Button type="submit" size={size === "lg" ? "lg" : "default"} className="shrink-0 gap-2 px-4 sm:px-5">
          <Search className="h-4 w-4" aria-hidden="true" />
          <span>Search</span>
        </Button>
      </div>
      {size === "lg" && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-1 gap-y-1.5 text-sm text-muted-foreground">
          <span className="mr-1">Popular:</span>
          {POPULAR_SEARCHES.map((city) => (
            <Link
              key={city}
              to={`/opportunities?q=${encodeURIComponent(city)}`}
              onClick={() => trackOpportunitySearch(city, Number.NaN, { source: "home_popular" })}
              className="rounded-full px-2 py-0.5 transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {city}
            </Link>
          ))}
        </div>
      )}
    </form>
  );
}

function Hero({ opportunities }: { opportunities: number | null }) {
  const countText = opportunities ? `${roundedPlus(opportunities)} ` : "";
  return (
    <section className="relative isolate overflow-hidden" aria-labelledby="hero-title">
      <AuroraBackground variant="section" grid />
      <div className="container flex flex-col items-center pt-[calc(var(--nav-height)+3.5rem)] text-center sm:pt-[calc(var(--nav-height)+5rem)]">
        <div className="flex min-h-[min(58dvh,560px)] w-full max-w-3xl flex-col items-center justify-center">
          <Reveal immediate>
            <Badge variant="soft" className="mb-6 gap-1.5 rounded-full px-3 py-1 text-xs font-medium">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Free for pre-med, pre-PA and pre-nursing students
            </Badge>
          </Reveal>
          <Reveal immediate delay={0.05}>
            <h1
              id="hero-title"
              className="font-display text-4xl font-semibold leading-[1.05] tracking-tightest text-foreground sm:text-5xl md:text-6xl lg:text-7xl"
            >
              Find clinical hours <span className="text-gradient-brand">near you.</span>
            </h1>
          </Reveal>
          <Reveal immediate delay={0.1}>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              The free national directory of {countText}hospitals, clinics, hospices and EMT programs for pre-med,
              pre-PA and pre-nursing students.
            </p>
          </Reveal>
          <Reveal immediate delay={0.15} className="mt-8 w-full max-w-xl">
            <HeroSearch id="hero" />
          </Reveal>
          <Reveal immediate delay={0.2} className="mt-6 flex flex-col items-center gap-3 sm:flex-row">
            <Button asChild variant="outline" size="lg" className="gap-2">
              <Link to="/auth?mode=signup">
                Create free account
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="ghost" size="lg">
              <Link to="/map">Explore the map</Link>
            </Button>
          </Reveal>
        </div>

        <Reveal immediate delay={0.25} className="mt-10 w-full max-w-5xl pb-16 sm:mt-14 md:pb-24">
          <div className="relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-x-10 -top-10 bottom-0 -z-10 rounded-[2rem] opacity-70"
              style={{
                background:
                  "radial-gradient(60% 55% at 50% 20%, hsl(var(--primary) / 0.18), transparent 70%)",
              }}
            />
            <ProductVideo priority />
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------- */
/* Stats                                                                      */
/* ------------------------------------------------------------------------- */

function StatsRow({ stats }: { stats: ReturnType<typeof useSiteStats> }) {
  type Stat = { key: string; value: number | string | null; label: string; dynamic: boolean };
  const items: Stat[] = [
    { key: "listings", value: stats.opportunities, label: "Opportunities listed", dynamic: true },
    { key: "hospitals", value: stats.hospitals, label: "Hospitals", dynamic: true },
    { key: "clinics", value: stats.clinics, label: "Clinics", dynamic: true },
    ...(STUDENT_COUNT_ENABLED ? [{ key: "students", value: stats.students, label: "Students", dynamic: true }] : []),
    { key: "states", value: "50 + DC", label: "States covered", dynamic: false },
    { key: "free", value: "$0", label: "To search and track", dynamic: false },
  ];
  // Layout is decided statically (no items appearing/disappearing after fetch => no shift).
  const visible = items;

  return (
    <section aria-label="ClinicalHours by the numbers" className="border-y border-border bg-surface/40">
      <div className="container">
        <dl className="mx-auto grid max-w-5xl grid-cols-2 divide-border sm:grid-cols-3 lg:flex lg:justify-between lg:divide-x">
          {visible.map((s, i) => (
            <div
              key={s.key}
              className={cn(
                "flex flex-col items-center gap-1 px-4 py-6 text-center lg:flex-1 lg:py-8",
                visible.length % 2 === 1 && i === visible.length - 1 && "col-span-2 sm:col-span-1",
              )}
            >
              <dt className="order-2 text-xs text-muted-foreground sm:text-sm">{s.label}</dt>
              <dd className="order-1 font-display text-2xl font-semibold tabular-nums tracking-tight text-foreground sm:text-3xl">
                {typeof s.value === "number" ? (
                  roundedPlus(s.value)
                ) : s.value ? (
                  s.value
                ) : stats.ready ? (
                  "—"
                ) : (
                  <Skeleton className="mx-auto h-8 w-20" aria-label="Loading" />
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------- */
/* Features (bento)                                                           */
/* ------------------------------------------------------------------------- */

function BentoCard({
  className,
  icon: Icon,
  title,
  body,
  href,
  cta,
  badge,
  children,
}: {
  className?: string;
  icon: typeof Search;
  title: string;
  body: string;
  href: string;
  cta: string;
  badge?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <RevealItem className={cn("h-full", className)}>
      <Link
        to={href}
        className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-elev-sm transition-colors hover:border-border-strong hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        {children && (
          <div className="relative flex min-h-40 flex-1 flex-col overflow-hidden border-b border-border">{children}</div>
        )}
        <div className="flex flex-col p-5 sm:p-6">
          <div className="mb-3 flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-brand-soft">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <h3 className="font-display text-lg font-semibold text-foreground">{title}</h3>
            {badge}
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-soft">
            {cta}
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </div>
      </Link>
    </RevealItem>
  );
}

function PosterCrop({ name, alt, position = "top" }: { name: string; alt: string; position?: string }) {
  return (
    <img
      src={posterFor(name)}
      alt={alt}
      width={1920}
      height={1100}
      loading="lazy"
      decoding="async"
      className="aspect-[16/8] w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
      style={{ objectPosition: position }}
    />
  );
}

function TrackerMock() {
  const cols = [
    { label: "Saved", n: 4, tone: "bg-foreground/20" },
    { label: "Applied", n: 2, tone: "bg-indigo/60" },
    { label: "Accepted", n: 1, tone: "bg-primary" },
  ];
  return (
    <div aria-hidden="true" className="grid flex-1 grid-cols-3 gap-2 bg-background/40 p-4">
      {cols.map((c) => (
        <div key={c.label} className="flex flex-col gap-1.5 rounded-lg border border-border bg-surface p-2">
          <div className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
            <span className={cn("h-1.5 w-1.5 rounded-full", c.tone)} />
            {c.label}
          </div>
          {Array.from({ length: Math.min(c.n, 3) }).map((_, i) => (
            <div key={i} className="h-4 rounded bg-surface-raised" />
          ))}
        </div>
      ))}
    </div>
  );
}

function HoursMock() {
  const bars = [30, 55, 40, 70, 48, 85, 62];
  return (
    <div aria-hidden="true" className="flex flex-1 flex-col justify-between bg-background/40 p-4">
      <div className="flex items-baseline justify-between">
        <span className="font-display text-2xl font-semibold tabular-nums text-foreground">142.5</span>
        <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">
          <Download className="h-3 w-3" /> AMCAS
        </span>
      </div>
      <div className="flex h-14 items-end gap-1.5">
        {bars.map((h, i) => (
          <div key={i} className="flex-1 rounded-sm bg-primary/70" style={{ height: `${h}%` }} />
        ))}
      </div>
    </div>
  );
}

function WriterMock() {
  return (
    <div aria-hidden="true" className="flex flex-1 flex-col gap-2 bg-background/40 p-4">
      <div className="h-2 w-1/3 rounded bg-premium/40" />
      <div className="h-2 w-full rounded bg-foreground/15" />
      <div className="h-2 w-[92%] rounded bg-foreground/15" />
      <div className="h-2 w-[85%] rounded bg-foreground/15" />
      <div className="h-2 w-[60%] rounded bg-foreground/15" />
      <div className="mt-auto flex items-center gap-1.5 text-[10px] text-muted-foreground">
        <PenLine className="h-3 w-3" /> 700 characters
      </div>
    </div>
  );
}

function ReviewsMock() {
  return (
    <div aria-hidden="true" className="flex flex-1 flex-col justify-center gap-3 bg-background/40 p-4">
      {[5, 4].map((n, i) => (
        <div key={i} className="rounded-lg border border-border bg-surface p-2.5">
          <div className="mb-1.5 flex gap-0.5">
            {Array.from({ length: 5 }).map((_, s) => (
              <Star
                key={s}
                className={cn("h-3 w-3", s < n ? "fill-warning text-warning" : "text-foreground/20")}
              />
            ))}
          </div>
          <div className="h-1.5 w-4/5 rounded bg-foreground/15" />
        </div>
      ))}
    </div>
  );
}

function Features() {
  return (
    <Section spacing="lg" contained aria-labelledby="features-title">
      <SectionHeading
        id="features-title"
        eyebrow="Everything in one place"
        title="From first search to submitted application"
        description="ClinicalHours replaces scattered hospital pages, spreadsheets and notes with one calm workspace."
        align="center"
      />
      <RevealGroup className="grid gap-4 md:grid-cols-6" gap={0.06}>
        <BentoCard
          className="md:col-span-4"
          icon={MapPin}
          title="Search and map"
          body="Every listing sorted by distance from your city or ZIP, with type filters and a nationwide map of hospitals, clinics, hospices and EMT programs."
          href="/opportunities"
          cta="Browse opportunities"
        >
          <PosterCrop name="dashboard-2" alt="The ClinicalHours opportunity map showing clustered hospitals and clinics" position="center 35%" />
        </BentoCard>
        <BentoCard
          className="md:col-span-2"
          icon={ClipboardList}
          title="Save and track"
          body="Save programs and move each one from saved to applied to accepted, so nothing slips."
          href="/auth?mode=signup"
          cta="Start tracking free"
        >
          <TrackerMock />
        </BentoCard>
        <BentoCard
          className="md:col-span-2"
          icon={Clock}
          title="Hour tracker"
          body="Log shifts, contacts and reflections as you go, then export everything for AMCAS Work & Activities."
          href="/clinical-hours-tracker"
          cta="See the tracker"
        >
          <HoursMock />
        </BentoCard>
        <BentoCard
          className="md:col-span-2"
          icon={PenLine}
          title="AMCAS description writer"
          body="Turn your logged experiences into focused 700-character activity descriptions."
          href="/amcas"
          cta="Try the writer"
          badge={
            <Badge variant="premium" className="ml-auto">
              Premium
            </Badge>
          }
        >
          <WriterMock />
        </BentoCard>
        <BentoCard
          className="md:col-span-2"
          icon={Star}
          title="Reviews from students"
          body="Read what other pre-health students say about each program, ask questions, and share what you learn."
          href="/opportunities"
          cta="Read reviews"
        >
          <ReviewsMock />
        </BentoCard>
      </RevealGroup>
    </Section>
  );
}

/* ------------------------------------------------------------------------- */
/* Browse by state                                                            */
/* ------------------------------------------------------------------------- */

function BrowseByState() {
  return (
    <Section spacing="md" contained divider aria-labelledby="states-title">
      <SectionHeading
        id="states-title"
        eyebrow="Browse by state"
        title="Clinical volunteering across the country"
        description="Listings in all 50 states and Washington, DC. Start with the states that have the most opportunities."
        action={
          <Button asChild variant="outline" size="sm">
            <Link to="/clinical-volunteering">All states</Link>
          </Button>
        }
      />
      <RevealGroup as="ul" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" gap={0.03}>
        {TOP_STATES.map((s) => (
          <RevealItem as="li" key={s.slug}>
            <Link
              to={stateHref(s)}
              className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3.5 transition-colors hover:border-border-strong hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-8 w-9 shrink-0 items-center justify-center rounded-md bg-surface-overlay text-xs font-semibold text-brand-soft">
                  {s.abbr}
                </span>
                <span className="truncate text-sm font-medium text-foreground">{s.name}</span>
              </span>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                aria-hidden="true"
              />
            </Link>
          </RevealItem>
        ))}
      </RevealGroup>
    </Section>
  );
}

/* ------------------------------------------------------------------------- */
/* How it works                                                               */
/* ------------------------------------------------------------------------- */

function HowItWorks() {
  return (
    <Section spacing="lg" contained divider aria-labelledby="how-title">
      <SectionHeading id="how-title" eyebrow="How it works" title="Three steps to your first shift" align="center" />
      <RevealGroup as="ul" className="relative grid gap-4 md:grid-cols-3" gap={0.08}>
        {STEPS.map((step, i) => (
          <RevealItem as="li" key={step.title} className="relative">
            <div className="h-full rounded-2xl border border-border bg-surface p-6 shadow-elev-sm">
              <div className="mb-5 flex items-center justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-brand-soft">
                  <step.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="font-display text-sm font-semibold tabular-nums text-muted-foreground">
                  0{i + 1}
                </span>
              </div>
              <h3 className="font-display text-lg font-semibold text-foreground">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
            </div>
          </RevealItem>
        ))}
      </RevealGroup>
    </Section>
  );
}

/* ------------------------------------------------------------------------- */
/* FAQ                                                                        */
/* ------------------------------------------------------------------------- */

function Faq() {
  return (
    <Section spacing="lg" contained divider aria-labelledby="faq-title">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
        <SectionHeading
          id="faq-title"
          eyebrow="FAQ"
          title="Questions students ask"
          description={
            <>
              Something else?{" "}
              <Link to="/contact" className="text-brand-soft underline-offset-4 hover:underline">
                Contact us
              </Link>
              .
            </>
          }
          className="lg:mb-0"
        />
        <Reveal>
          <Accordion type="single" collapsible className="w-full">
            {FAQS.map((f, i) => (
              <AccordionItem key={f.q} value={`faq-${i}`} className="border-border">
                <AccordionTrigger className="gap-4 py-5 text-left font-display text-base font-medium text-foreground hover:no-underline sm:text-lg">
                  {f.q}
                </AccordionTrigger>
                <AccordionContent className="pb-5 text-sm leading-relaxed text-muted-foreground sm:text-base">
                  {f.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Reveal>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------------- */
/* Final CTA + story                                                          */
/* ------------------------------------------------------------------------- */

function FinalCta() {
  return (
    <Section spacing="md" contained aria-labelledby="cta-title">
      <Reveal>
        <div className="relative isolate overflow-hidden rounded-3xl border border-border-strong bg-surface px-6 py-14 text-center shadow-elev-md sm:px-12 sm:py-20">
          <AuroraBackground variant="section" grid />
          <h2
            id="cta-title"
            className="mx-auto max-w-2xl font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl md:text-5xl"
          >
            Your next clinical experience is closer than you think.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base text-muted-foreground sm:text-lg">
            Search for free. Create an account when you are ready to save, track and log hours.
          </p>
          <div className="mx-auto mt-8 max-w-lg">
            <HeroSearch id="cta" size="md" />
          </div>
          <ul className="mx-auto mt-6 flex max-w-lg flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
            {["No account needed to search", "Free hour tracker", "AMCAS export"].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-brand-soft" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
          <Button asChild size="lg" className="mt-8 gap-2">
            <Link to="/auth?mode=signup">
              Create free account
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </Reveal>
    </Section>
  );
}

function OurStory() {
  return (
    <Section spacing="md" contained aria-labelledby="story-title" className="pb-20 md:pb-28">
      <Reveal className="mx-auto max-w-2xl">
        <p className="eyebrow mb-3">Our story</p>
        <h2 id="story-title" className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Built by students who went through it
        </h2>
        <div className="mt-5 space-y-4 text-base leading-relaxed text-muted-foreground">
          <p>
            As a pre-med student, finding clinical experience was harder than it needed to be. Opportunities were
            scattered across hospital websites, outdated lists and word of mouth, with no clear way to tell what was
            real or open to students.
          </p>
          <p>
            Together with an engineering student who saw the missing structure, we built ClinicalHours to put real
            clinical opportunities in one clear, reliable place, for every student still navigating the process.
          </p>
        </div>
      </Reveal>
    </Section>
  );
}

export default Home;
