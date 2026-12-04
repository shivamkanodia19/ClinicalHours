import { Link } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";

const MCP_URL = "https://www.clinicalhours.org/mcp";
const CALENDAR_URL = "https://www.clinicalhours.org/calendar.ics";

const DESCRIPTION =
  "Connect Claude or ChatGPT to the ClinicalHours directory and ask where to volunteer, shadow or get clinical hours near you, with each site's application status and when it was last checked.";

const EXAMPLES = [
  "Which hospitals near 77030 are taking volunteer applications right now?",
  "Find free clinics in Austin, TX that accept students.",
  "What hospice programs in Ohio have shadowing or general volunteering?",
  "Which Texas hospitals open applications in the next 60 days?",
  "I'm 17. What can I do in Chicago, and how do I apply?",
];

const TROUBLESHOOTING: { q: string; a: string }[] = [
  {
    q: "Opening the address in a browser shows \"Method not allowed\".",
    a: "That is expected. The address only answers AI assistants, which send POST requests. Add it as a connector instead of visiting it.",
  },
  {
    q: "The assistant does not use ClinicalHours.",
    a: "Start a new chat, check that ClinicalHours is switched on in the connectors or tools menu, and name it in your question, for example \"Use ClinicalHours to find…\".",
  },
  {
    q: "\"Rate limit reached\" or \"temporarily unavailable\".",
    a: "Wait a minute and ask again. Each connection can make about two requests a second.",
  },
  {
    q: "A status or date looks wrong.",
    a: "Each result says when it was checked and quotes the facility's page. Open the facility's link to confirm, and tell us through the contact page so we can recheck it.",
  },
];

const STATUSES: { name: string; text: string }[] = [
  { name: "Accepting", text: "The site shows that applications are open now." },
  { name: "Opening soon", text: "The site names a date when applications open." },
  { name: "Rolling", text: "The site takes applications all year with no fixed window." },
  { name: "Closed", text: "Applications are shut, usually until a stated date." },
  { name: "Unknown", text: "We have not confirmed it. Check the facility's own page before you plan around it. When we did find the facility's volunteer program page but it never says whether applications are open, the result is marked program found, with a link to that page." },
];

function Code({ children }: { children: string }) {
  return (
    <code className="block overflow-x-auto rounded-md border border-border bg-surface-sunken px-4 py-3 font-mono text-ui text-foreground">
      {children}
    </code>
  );
}

export default function Connect() {
  return (
    <PageShell>
      <div className="mx-auto w-full max-w-page">
        <SEO title="Connect Claude or ChatGPT to ClinicalHours" description={DESCRIPTION} path="/connect" />

        <PageHeader
          title="Ask Claude or ChatGPT where to get clinical hours"
          description="The ClinicalHours connector lets your AI assistant search our directory of hospitals, clinics, hospices and EMS programs, so the answer comes from real listings instead of a guess."
        />

        <Section spacing="none" className="pb-12" aria-labelledby="what-it-does">
          <SectionHeading id="what-it-does" title="What it does" />
          <div className="prose-ledger max-w-[65ch] text-body">
            <p>
              Once connected, you can ask in plain language. The assistant searches by state, city or ZIP code, filters by
              facility type, and reads back each place's application status, the date we last checked it, and a link to
              apply. It can also list programs opening soon and show how much of the country the directory covers.
            </p>
            <p>
              It only reads. It cannot sign you up anywhere, message a hospital, or change anything on ClinicalHours.
            </p>
            <p className="mb-2">The server address is:</p>
            <Code>{MCP_URL}</Code>
            <p className="mt-3 text-ui text-muted-foreground">No account, key or password is needed.</p>
          </div>
        </Section>

        <Section spacing="sm" divider aria-labelledby="setup">
          <SectionHeading
            id="setup"
            title="Set it up"
            description="Both take about a minute. Menu names change now and then, so look for the closest match."
          />
          <div className="prose-ledger grid max-w-[65ch] gap-10 text-body">
            <div>
              <h3 className="font-sans text-h3 font-semibold text-foreground">Claude</h3>
              <ol>
                <li>Open Settings, then Connectors.</li>
                <li>Choose Add custom connector.</li>
                <li>Name it ClinicalHours and paste the server address above.</li>
                <li>Click Add. In a new chat, open the connectors menu and switch ClinicalHours on.</li>
              </ol>
              <p className="text-ui text-muted-foreground">
                On a Team or Enterprise plan, an owner may need to allow custom connectors first.
              </p>
            </div>
            <div>
              <h3 className="font-sans text-h3 font-semibold text-foreground">ChatGPT</h3>
              <ol>
                <li>Open Settings, then Apps (called Connectors in some versions), then Advanced settings.</li>
                <li>Turn on Developer mode.</li>
                <li>Go back to the list and choose Create.</li>
                <li>Name it ClinicalHours, paste the server address, and set authentication to none.</li>
                <li>In a new chat, add ClinicalHours from the tools menu under Developer mode.</li>
              </ol>
              <p className="text-ui text-muted-foreground">
                Developer mode is not offered on every plan. If you do not see it, your plan or workspace does not include it yet.
              </p>
            </div>
          </div>
        </Section>

        <Section spacing="sm" divider aria-labelledby="examples">
          <SectionHeading id="examples" title="Questions to try" />
          <ul className="prose-ledger max-w-[65ch] text-body">
            {EXAMPLES.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </Section>

        <Section spacing="sm" divider aria-labelledby="returns">
          <SectionHeading id="returns" title="What comes back" />
          <ul className="prose-ledger max-w-[65ch] text-body">
            <li>The application status: accepting, opening soon, rolling, closed or unknown, plus whether we found the facility's volunteer program page when the status is unknown.</li>
            <li>The date we last checked it, and how confident we are.</li>
            <li>The program (general, student, teen or shadowing), plus the opening date or deadline when the site gives one.</li>
            <li>The facility's address and a link to its own application page.</li>
          </ul>
          <p className="prose-ledger mt-6 max-w-[65ch] text-body">
            <strong>How to cite:</strong> name ClinicalHours, give the status with its check date, and link the listing at
            clinicalhours.org/opportunities followed by the listing's slug. For example: "Accepting applications as of
            December 1, 2026, per ClinicalHours."
          </p>
        </Section>

        <Section spacing="sm" divider aria-labelledby="statuses">
          <SectionHeading
            id="statuses"
            title="What the statuses mean"
            description="We read facility websites automatically and take reports from partner hospitals. Every result carries the date it was last checked and a confidence level."
          />
          <dl className="max-w-[65ch] divide-y divide-border border-y border-border">
            {STATUSES.map((s) => (
              <div key={s.name} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr] sm:gap-6">
                <dt className="font-semibold text-foreground">{s.name}</dt>
                <dd className="text-body text-muted-foreground">{s.text}</dd>
              </div>
            ))}
          </dl>
          <p className="prose-ledger mt-6 max-w-[65ch] text-body">
            Most listings are Unknown today, because most hospitals do not publish a clear application window. We show
            Unknown rather than guess, and we do not turn a stale page into a confident answer. Always confirm on the
            facility's own site before you apply.
          </p>
        </Section>

        <Section spacing="sm" divider aria-labelledby="reminders">
          <SectionHeading
            id="reminders"
            title="Get reminders before applications open"
            description="No account needed. Subscribe once and your calendar app adds each opening and reminds you the day before."
          />
          <div className="prose-ledger max-w-[65ch] text-body">
            <p className="mb-2">For every scheduled opening in a state, put its two-letter code at the end:</p>
            <Code>{`${CALENDAR_URL}?state=TX`}</Code>
            <p className="mt-3">
              In Google Calendar choose Other calendars, then From URL. In Apple Calendar choose File, then New Calendar
              Subscription. In Outlook choose Add calendar, then Subscribe from web. When you ask about openings, Claude or
              ChatGPT can also give you a calendar link for the places it found.
            </p>
          </div>
        </Section>

        <Section spacing="sm" divider aria-labelledby="troubleshooting">
          <SectionHeading id="troubleshooting" title="Troubleshooting" />
          <dl className="max-w-[65ch] divide-y divide-border border-y border-border">
            {TROUBLESHOOTING.map((t) => (
              <div key={t.q} className="grid gap-1 py-3">
                <dt className="font-semibold text-foreground">{t.q}</dt>
                <dd className="text-body text-muted-foreground">{t.a}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section spacing="sm" divider aria-labelledby="privacy">
          <SectionHeading id="privacy" title="Privacy" />
          <div className="prose-ledger max-w-[65ch] text-body">
            <p>
              The connector never sees your conversation or your account. It receives only the search the assistant
              sends, such as a state, a city, or a facility name. For each request we keep a short usage record: which
              tool ran, the filters used, the first 80 characters of any search text, how many results came back, how
              long it took, and the name of the app that asked. We do not store IP addresses or any user identifier in
              that record. Our hosting provider handles ordinary request data under its own terms. More detail is in
              the <Link to="/privacy" className="link">privacy policy</Link>.
            </p>
            <p>
              Questions, a listing that is out of date, or a facility that wants its status corrected? Use the{" "}
              <Link to="/contact" className="link">contact page</Link>.
            </p>
          </div>
        </Section>
      </div>
    </PageShell>
  );
}
