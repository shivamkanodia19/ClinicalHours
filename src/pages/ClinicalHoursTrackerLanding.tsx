import { Link } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";
import { SummaryList } from "@/components/layout/SummaryList";
import { DataLabel } from "@/components/layout/DataLabel";
import { ProductScreenshot, PRODUCT_SCREENS } from "@/components/media";
import { getHumanClip } from "@/components/media/humanClips";
import { HOUR_TYPES } from "@/components/dashboard/hourTypes";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { absoluteUrl } from "@/lib/site";
import {
  TRACKER_DESCRIPTION,
  TRACKER_FAQ,
  TRACKER_HEADING,
  TRACKER_PATH,
  TRACKER_SESSION_FIELDS,
  TRACKER_TITLE,
} from "@/lib/seo/trackerCopy";

const PATH = TRACKER_PATH;
const TITLE = TRACKER_TITLE;
const DESCRIPTION = TRACKER_DESCRIPTION;

/** Real photo: a student with a stethoscope taking notes next to a patient. */
const HERO_PHOTO = getHumanClip("human-2");

const SESSION_FIELDS = TRACKER_SESSION_FIELDS;

const EXPORT_STEPS = [
  {
    title: "Log each session",
    text: "After each shift, add the organization, date and hours. Notes are optional.",
  },
  {
    title: "Open Export and pick a format",
    text: "Choose the AMCAS summary (.txt) or a spreadsheet (.csv). The file is built in your browser and downloads right away.",
  },
  {
    title: "Get one block per experience",
    text: "The summary groups sessions by organization and activity. Each block shows the AMCAS experience type, total hours, date range, session count, supervisors and up to five notes.",
  },
  {
    title: "Copy it into your application",
    text: "Use it to fill the experiences section of AMCAS, AACOMAS or CASPA. Always check the exact format each service asks for.",
  },
];

const FAQ = TRACKER_FAQ;

export default function ClinicalHoursTrackerLanding() {
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "ClinicalHours Clinical Hours Tracker",
      url: absoluteUrl(PATH),
      applicationCategory: "EducationalApplication",
      operatingSystem: "Web",
      description: DESCRIPTION,
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ];

  return (
    <PageShell>
      <div className="mx-auto w-full max-w-page">
        <SEO title={TITLE} description={DESCRIPTION} path={PATH} jsonLd={jsonLd} />

        {/* Hero */}
        <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 pb-12 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-7">
            <PageHeader
              className="mb-0 md:mb-0"
              title={TRACKER_HEADING}
              description="Add each shift the day you do it: where, how long, who supervised. When you apply, export one tidy summary for AMCAS, AACOMAS or CASPA."
            />
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Button asChild>
                <Link to="/hours">Start logging hours</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/opportunities">Find a place to volunteer</Link>
              </Button>
            </div>
            <p className="mt-4 text-meta text-muted-foreground">
              Free. You don't need an account to start. Export whenever you want.
            </p>
          </div>
          {HERO_PHOTO && (
            <figure className="lg:col-span-5">
              <img
                src={HERO_PHOTO.poster}
                alt={HERO_PHOTO.alt}
                width={HERO_PHOTO.width}
                height={HERO_PHOTO.height}
                loading="eager"
                decoding="async"
                className="aspect-[4/3] w-full rounded-lg border border-border object-cover"
              />
            </figure>
          )}
        </div>

        {/* What it tracks */}
        <Section spacing="sm" divider aria-labelledby="what-it-tracks">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-12 lg:gap-12">
            <SectionHeading
              id="what-it-tracks"
              className="lg:col-span-4"
              title="What you write down for each shift"
              description="The details your application asks for, saved while you still remember them."
            />
            <div className="lg:col-span-8">
              <SummaryList items={SESSION_FIELDS.map((f) => ({ label: f.title, value: f.text }))} />
              <div className="mt-6">
                <DataLabel as="p">Activity types</DataLabel>
                <p className="mt-2 text-ui text-foreground">{HOUR_TYPES.map((t) => t.label).join(" · ")}</p>
              </div>
            </div>
          </div>
        </Section>

        {/* Export */}
        <Section spacing="sm" divider aria-labelledby="export">
          <div className="grid gap-10 lg:grid-cols-2 lg:gap-12">
            <div>
              <SectionHeading
                id="export"
                title="Months of shifts become one summary per experience"
                description="Or a spreadsheet with one row per session, if you'd rather sort it yourself."
              />
              <ol className="relative space-y-6">
                {EXPORT_STEPS.map((s, i) => (
                  <li key={s.title} className="relative flex gap-4">
                    {i < EXPORT_STEPS.length - 1 && (
                      <span aria-hidden="true" className="absolute left-4 top-8 h-[calc(100%-0.5rem)] w-px bg-border" />
                    )}
                    <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-strong bg-background text-ui font-semibold tabular-nums text-foreground">
                      {i + 1}
                    </span>
                    <div className="pt-1">
                      <h3 className="font-sans text-h4 font-semibold text-foreground">{s.title}</h3>
                      <p className="mt-1 text-ui text-muted-foreground">{s.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <figure className="self-start overflow-hidden rounded-lg border border-border bg-surface">
              <div className="border-b border-border bg-surface-sunken px-4 py-2 font-mono text-meta text-muted-foreground">
                amcas-activities.txt
              </div>
              <pre
                aria-label="Example export file with sample data"
                className="overflow-x-auto whitespace-pre p-4 font-mono text-meta leading-relaxed text-foreground"
              >
                {`AMCAS WORK & ACTIVITIES SUMMARY
Total hours: 15.5  ·  Sessions: 4

────────────────────────────────
EXPERIENCE 1: Community hospital ED
Experience type: Community Service/
  Volunteer - Medical/Clinical
Total hours: 9.5  ·  Sessions: 3
Dates: Sep 2026 – Oct 2026
Contact / supervisor: J. Rivera

Notes and reflections:
  • Oct 12, 2026 (4h)
    Restocked trauma bays, walked
    families to triage, ...`}
              </pre>
              <figcaption className="border-t border-border px-4 py-2 text-meta text-muted-foreground">
                Sample data. Your file uses your own sessions. A CSV export is there too.
              </figcaption>
            </figure>
          </div>
        </Section>

        {/* Screenshot of the tracker */}
        <Section spacing="sm" divider aria-labelledby="find-and-log">
          <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-12 lg:gap-12">
            <SectionHeading
              id="find-and-log"
              className="mb-0 lg:col-span-4"
              title="Find the place first, then log hours against it"
              description="Search opportunities near you and save the ones you contact. When you log a shift, link it to the saved place so your outreach and hours sit together."
            />
            <div className="lg:col-span-8">
              <ProductScreenshot screen={PRODUCT_SCREENS.hours} />
            </div>
          </div>
        </Section>

        {/* Storage + premium */}
        <Section spacing="sm" divider aria-labelledby="storage">
          <SectionHeading id="storage" title="Where your hours are saved" />
          <SummaryList
            className="max-w-3xl"
            items={[
              { label: "Without an account", value: "Sessions are saved in this browser only. Clear your browser data and they're gone." },
              { label: "With a free account", value: "Sessions save to your profile and show up on every device you sign in on." },
              {
                label: "With Premium",
                value: (
                  <>
                    You can add a structured reflection to each session and draft AMCAS descriptions from them.{" "}
                    <Link to="/premium" className="link">
                      What Premium costs
                    </Link>
                  </>
                ),
              },
            ]}
          />
        </Section>

        {/* FAQ */}
        <Section spacing="sm" divider aria-labelledby="faq">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-12 lg:gap-12">
            <SectionHeading id="faq" className="mb-0 lg:col-span-4" title="Questions about tracking hours" />
            <Accordion type="single" collapsible className="lg:col-span-8">
              {FAQ.map((f, i) => (
                <AccordionItem key={f.q} value={`q${i}`}>
                  <AccordionTrigger className="text-left">{f.q}</AccordionTrigger>
                  <AccordionContent className="text-muted-foreground">{f.a}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </Section>

        {/* CTA */}
        <Section spacing="sm" divider aria-labelledby="cta">
          <div className="max-w-[60ch]">
            <h2 id="cta" className="font-display text-[1.5rem] font-medium leading-[1.15] tracking-[-0.02em] text-foreground sm:text-h2">
              Log your last shift now
            </h2>
            <p className="mt-2 text-body-lg text-muted-foreground">
              It takes about a minute: the place, the date, the hours. Add a note while it's fresh.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button asChild>
                <Link to="/hours">Open the hours tracker</Link>
              </Button>
              <Link to="/opportunities" className="link text-ui">
                Or find clinical opportunities near you
              </Link>
            </div>
          </div>
        </Section>
      </div>
    </PageShell>
  );
}
