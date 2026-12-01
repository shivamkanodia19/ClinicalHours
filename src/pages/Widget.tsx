import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Section, SectionHeading } from "@/components/layout/Section";
import { Button } from "@/components/ui/button";
import { type DatasetSummary } from "@/lib/seo/aggregate";
import { widgetSnippet } from "@/lib/seo/widget";

const PATH = "/widget";
const DESCRIPTION =
  "Add a free, always-current list of clinical volunteering sites for your city to your advising page, club site or blog. Copy one snippet; it updates itself every week.";
const SELECT =
  "flex h-10 w-full rounded-md border border-input bg-surface px-3 py-2 text-ui text-foreground hover:border-foreground/60";

/** Written by scripts/prerender-seo.ts at build time. */
async function loadSummary(): Promise<DatasetSummary> {
  const res = await fetch("/seo-data/summary.json", { headers: { Accept: "application/json" } });
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) throw new Error("summary unavailable");
  return (await res.json()) as DatasetSummary;
}

export default function Widget() {
  const { data, isError } = useQuery({ queryKey: ["seo-summary"], queryFn: loadSummary, staleTime: 60 * 60 * 1000 });
  const states = useMemo(() => [...(data?.states ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [data]);
  const [stateSlug, setStateSlug] = useState("texas");
  const [citySlug, setCitySlug] = useState("");
  const [copied, setCopied] = useState(false);

  const st = states.find((s) => s.slug === stateSlug);
  const cities = useMemo(() => [...(st?.cities ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [st]);
  const city = cities.find((c) => c.slug === citySlug);
  const snippet = st ? widgetSnippet({ stateSlug: st.slug, stateName: st.name, abbr: st.abbr, city }) : "";
  // Vite dev serves public/embed.html only by its file name; Vercel serves it at /embed (cleanUrls).
  const previewSrc = st ? `${import.meta.env.DEV ? "/embed.html" : "/embed"}?state=${st.slug}${city ? `&city=${city.slug}` : ""}` : "";

  const copy = async () => {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <PageShell>
      <div className="mx-auto w-full max-w-page">
        <SEO title="Free clinical volunteering widget for advising pages" description={DESCRIPTION} path={PATH} />
        <PageHeader title="Put live clinical volunteering listings on your site" description={DESCRIPTION} />

        <Section spacing="none" className="pb-12" aria-labelledby="pick">
          <SectionHeading id="pick" title="Pick a place" />
          {isError ? (
            <p className="text-body text-muted-foreground">Couldn't load locations. Refresh to try again.</p>
          ) : (
            <div className="grid max-w-xl gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-ui">
                State
                <select
                  className={SELECT}
                  value={stateSlug}
                  onChange={(e) => {
                    setStateSlug(e.target.value);
                    setCitySlug("");
                  }}
                >
                  {states.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-ui">
                City (optional)
                <select className={SELECT} value={citySlug} onChange={(e) => setCitySlug(e.target.value)}>
                  <option value="">Whole state</option>
                  {cities.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name} ({c.count})
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </Section>

        {st && (
          <>
            <Section spacing="sm" divider aria-labelledby="preview">
              <SectionHeading id="preview" title="Preview" />
              <iframe
                key={previewSrc}
                src={previewSrc}
                title="Widget preview"
                width="100%"
                height={420}
                className="max-w-[560px] border-0"
              />
            </Section>

            <Section spacing="sm" divider aria-labelledby="snippet">
              <SectionHeading
                id="snippet"
                title="Copy the snippet"
                description="Paste it into any page that accepts HTML. Keep the link under the widget: it tells students where the list comes from."
              />
              <pre className="max-w-[65ch] overflow-x-auto whitespace-pre-wrap break-all rounded-md border border-border bg-surface p-3 font-mono text-meta">
                {snippet}
              </pre>
              <Button className="mt-3" onClick={copy}>
                {copied ? "Copied" : "Copy snippet"}
              </Button>
            </Section>

            <Section spacing="sm" divider aria-labelledby="faq">
              <SectionHeading id="faq" title="Good to know" />
              <div className="prose-ledger max-w-[65ch] text-body">
                <p>It's free, with no account or key. The list refreshes every week after we re-check volunteer programs.</p>
                <p>
                  Sites with a confirmed volunteer status show an "Accepting" or "Opening soon" badge. Everything else is
                  listed without one, so students should confirm on each site's own page.
                </p>
                <p>It collects nothing about your visitors and sets no cookies.</p>
              </div>
            </Section>
          </>
        )}
      </div>
    </PageShell>
  );
}
