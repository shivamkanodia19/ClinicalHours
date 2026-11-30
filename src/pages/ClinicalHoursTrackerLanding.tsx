import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  Clock,
  Cloud,
  Download,
  FileSpreadsheet,
  FileText,
  HardDrive,
  LayoutGrid,
  ListChecks,
  Search,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";
import { Reveal, RevealGroup, RevealItem } from "@/components/layout/Reveal";
import { HourTrackerPreview } from "@/components/tools/ToolPreviews";
import { ProductVideo, PRODUCT_CLIPS } from "@/components/media";
import { HOUR_TYPES } from "@/components/dashboard/hourTypes";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { absoluteUrl } from "@/lib/site";

const PATH = "/clinical-hours-tracker";
const TITLE = "Free Clinical Hours Tracker for Pre-Meds";
const DESCRIPTION =
  "Log shadowing, clinical volunteering and patient-care hours as you go, then export an organized summary or CSV for AMCAS, AACOMAS or CASPA. Free, no credit card.";

/** Real screen recording of finding an opportunity and adding it to the tracker. */
const SEARCH_CLIPS = PRODUCT_CLIPS.filter((c) => c.name === "dashboard-1");

/** Fields come straight from the HourTracker log form. */
const SESSION_FIELDS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  {
    icon: FileText,
    title: "Organization",
    text: "Type the hospital or clinic, or link a saved opportunity so it syncs with your dashboard.",
  },
  {
    icon: Calendar,
    title: "Date and hours",
    text: "One entry per session, in decimal hours. Totals update as you log.",
  },
  {
    icon: ListChecks,
    title: "Activity type",
    text: "Clinical volunteering, shadowing, paid clinical work, research and more, each mapped to its AMCAS experience type.",
  },
  {
    icon: UserRound,
    title: "Supervisor",
    text: "Keep the name of who you worked with, ready for the contact field on your application.",
  },
  {
    icon: BookOpen,
    title: "Notes",
    text: "A line or two about what you did, so your descriptions write themselves later.",
  },
  {
    icon: LayoutGrid,
    title: "Totals and charts",
    text: "See total hours, hours by category and an activity heatmap. Search or filter any session.",
  },
];

const EXPORT_STEPS = [
  {
    title: "Log each session",
    text: "After each shift, add the organization, date and hours. Notes are optional.",
  },
  {
    title: "Open Export and pick a format",
    text: "Choose the AMCAS summary (.txt) or a spreadsheet (.csv). The file is built in your browser and downloads straight away.",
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

const FAQ: Array<{ q: string; a: string }> = [
  {
    q: "Is the clinical hours tracker really free?",
    a: "Yes. Logging sessions, totals, the category breakdown, the activity heatmap and both exports (AMCAS summary and CSV) are free. Premium adds structured reflections and writing tools, but you never need it to track or export hours.",
  },
  {
    q: "Do I need an account?",
    a: "No. Without an account your sessions are saved in your current browser. Create a free account to save them to your profile so they follow you across devices.",
  },
  {
    q: "Can I use the export for AACOMAS or CASPA?",
    a: "Yes. The summary is plain text grouped by organization, with hours, dates, session counts and supervisors, and the CSV has one row per session. Those are the details AMCAS, AACOMAS and CASPA all ask for, so you can copy from either into any of them. Experience types follow AMCAS names, so check each service's own categories and character limits.",
  },
  {
    q: "What should count as clinical hours?",
    a: "Generally, clinical experience means direct interaction with patients, such as volunteering in an emergency department, working as a scribe, EMT or CNA, or hospice companionship. Shadowing is usually counted separately. Log it with its own activity type. Schools and programs define these differently, so check their guidance.",
  },
  {
    q: "Does ClinicalHours verify my hours?",
    a: "No. You are responsible for reporting accurate hours. Recording a supervisor for each experience makes it easy to list a contact who can confirm them.",
  },
  {
    q: "Where do I find opportunities to log?",
    a: "Search clinical volunteering, shadowing and other opportunities near you on ClinicalHours, save the ones you contact, and link them when you log a session.",
  },
];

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
    <PageShell background="aurora">
      <div className="mx-auto w-full max-w-6xl">
        <SEO title={TITLE} description={DESCRIPTION} path={PATH} jsonLd={jsonLd} />

        {/* Hero */}
        <div className="grid items-center gap-10 pb-8 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pb-12">
          <Reveal immediate>
            <PageHeader
              size="hero"
              className="mb-0 md:mb-0"
              eyebrow="Free clinical hours tracker"
              title={
                <>
                  Track every <span className="text-gradient-brand">clinical hour</span> for your application
                </>
              }
              description="Log shadowing, volunteering and clinical work as you go. When it's time to apply, export an organized summary for AMCAS, AACOMAS or CASPA."
            />
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Button size="lg" className="gap-2" asChild>
                <Link to="/hours">
                  Start logging hours <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link to="/opportunities">Find opportunities</Link>
              </Button>
            </div>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
              {["Free forever", "No account needed to start", "Export anytime"].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-success" aria-hidden="true" />
                  {t}
                </li>
              ))}
            </ul>
          </Reveal>
          <Reveal immediate delay={0.1}>
            <HourTrackerPreview className="mx-auto max-w-lg lg:max-w-none" />
            <p className="mt-2 text-center text-xs text-muted-foreground">Illustration with sample data</p>
          </Reveal>
        </div>

        {/* What it tracks */}
        <Section spacing="md" divider aria-labelledby="what-it-tracks">
          <SectionHeading
            id="what-it-tracks"
            eyebrow="What it tracks"
            title="Everything your application will ask about"
            description="Each session captures the details you'll need months later, when the hours are hard to remember."
          />
          <RevealGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" gap={0.05}>
            {SESSION_FIELDS.map((f) => (
              <RevealItem key={f.title} className="rounded-2xl border border-border bg-card p-5 shadow-elev-sm">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-primary/20 bg-primary/10">
                  <f.icon className="h-5 w-5 text-brand-soft" aria-hidden="true" />
                </div>
                <h3 className="font-display text-base font-semibold text-foreground">{f.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
              </RevealItem>
            ))}
          </RevealGroup>
          <Reveal className="mt-8">
            <p className="mb-3 text-sm font-medium text-foreground">Activity types</p>
            <div className="flex flex-wrap gap-2">
              {HOUR_TYPES.map((t) => (
                <Badge key={t.value} variant="soft">
                  {t.label}
                </Badge>
              ))}
            </div>
          </Reveal>
        </Section>

        {/* Export */}
        <Section spacing="md" divider aria-labelledby="export">
          <div className="grid gap-10 lg:grid-cols-2 lg:gap-14">
            <div>
              <SectionHeading
                id="export"
                eyebrow="Export"
                title="From logbook to application in one click"
                description="The export turns months of sessions into one tidy summary per experience, or a spreadsheet you can sort yourself."
                className="md:mb-8"
              />
              <ol className="space-y-5">
                {EXPORT_STEPS.map((s, i) => (
                  <Reveal as="li" key={s.title} delay={i * 0.04} className="flex gap-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-primary/10 text-sm font-semibold tabular-nums text-brand-soft">
                      {i + 1}
                    </span>
                    <div>
                      <h3 className="text-base font-semibold text-foreground">{s.title}</h3>
                      <p className="mt-0.5 text-sm text-muted-foreground">{s.text}</p>
                    </div>
                  </Reveal>
                ))}
              </ol>
            </div>

            <Reveal>
              <figure className="overflow-hidden rounded-2xl border border-border bg-card shadow-elev-md">
                <div className="flex items-center gap-2 border-b border-border px-4 py-3 text-xs text-muted-foreground">
                  <Download className="h-3.5 w-3.5 text-brand-soft" aria-hidden="true" />
                  amcas-activities.txt
                </div>
                <pre
                  aria-label="Example export file with sample data"
                  className="overflow-x-auto whitespace-pre p-4 font-mono text-[11px] leading-relaxed text-muted-foreground sm:text-xs"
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
                <figcaption className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
                  <span>Sample data. Your file uses your own sessions.</span>
                  <span className="inline-flex shrink-0 items-center gap-1">
                    <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" /> CSV also available
                  </span>
                </figcaption>
              </figure>
            </Reveal>
          </div>
        </Section>

        {/* Screen recording */}
        {SEARCH_CLIPS.length > 0 && (
          <Section spacing="md" divider aria-labelledby="find-and-log">
            <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.4fr] lg:gap-14">
              <SectionHeading
                id="find-and-log"
                eyebrow="Find, then log"
                title="Start with the right opportunity"
                description="Search clinical opportunities near you, add the ones you contact to your tracker, then link them when you log a session so your hours and outreach stay in one place."
                className="md:mb-0"
              />
              <Reveal>
                <ProductVideo clips={SEARCH_CLIPS} showTabs={false} />
              </Reveal>
            </div>
          </Section>
        )}

        {/* Storage + premium */}
        <Section spacing="sm" divider aria-labelledby="storage">
          <h2 id="storage" className="sr-only">
            Where your hours are saved
          </h2>
          <RevealGroup className="grid gap-4 md:grid-cols-3" gap={0.05}>
            <RevealItem className="rounded-2xl border border-border bg-card p-5 shadow-elev-sm">
              <HardDrive className="mb-3 h-5 w-5 text-brand-soft" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-foreground">Start as a guest</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Without an account, sessions are saved in this browser only.
              </p>
            </RevealItem>
            <RevealItem className="rounded-2xl border border-border bg-card p-5 shadow-elev-sm">
              <Cloud className="mb-3 h-5 w-5 text-brand-soft" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-foreground">Sync with a free account</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Signed in, sessions save to your profile and appear on every device.
              </p>
            </RevealItem>
            <RevealItem className="rounded-2xl border border-premium/25 bg-card p-5 shadow-elev-sm">
              <Sparkles className="mb-3 h-5 w-5 text-premium" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-foreground">Optional: Premium reflections</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Add a structured reflection to each session, then draft AMCAS descriptions from them.{" "}
                <Link to="/premium" className="text-brand-soft underline-offset-4 hover:underline">
                  Learn more
                </Link>
              </p>
            </RevealItem>
          </RevealGroup>
        </Section>

        {/* FAQ */}
        <Section spacing="md" divider aria-labelledby="faq">
          <div className="grid gap-8 lg:grid-cols-[1fr_1.6fr] lg:gap-14">
            <SectionHeading id="faq" eyebrow="FAQ" title="Questions about tracking hours" className="md:mb-0" />
            <Accordion type="single" collapsible>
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
        <Section spacing="md" divider aria-labelledby="cta">
          <Reveal className="relative mx-auto max-w-3xl overflow-hidden rounded-2xl border border-border bg-card px-6 py-10 text-center shadow-elev-md sm:px-10">
            <Clock className="mx-auto mb-4 h-8 w-8 text-brand-soft" aria-hidden="true" />
            <h2 id="cta" className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Log your first session in under a minute
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
              Your future self, writing AMCAS descriptions, will thank you.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Button size="lg" className="gap-2" asChild>
                <Link to="/hours">
                  Open the hours tracker <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button size="lg" variant="ghost" className="gap-2" asChild>
                <Link to="/opportunities">
                  <Search className="h-4 w-4" aria-hidden="true" /> Find clinical opportunities
                </Link>
              </Button>
            </div>
          </Reveal>
        </Section>
      </div>
    </PageShell>
  );
}
