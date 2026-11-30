import { useCallback, useMemo, type MouseEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { BookOpen, CalendarDays, Clock } from "lucide-react";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { Section, SectionHeading } from "@/components/layout/Section";
import { Reveal } from "@/components/layout/Reveal";
import { Button } from "@/components/ui/button";
import { Crumbs, FaqList, FindNearYou } from "@/components/seo/SeoParts";
import { GUIDE_BY_SLUG, relatedGuides } from "@/lib/seo/guideContent";
import { formatGuideDate, guidePath, readingMinutes } from "@/lib/seo/guides";
import { renderGuideMarkdown } from "@/lib/seo/markdown";
import { articleJsonLd, breadcrumbJsonLd, faqJsonLd } from "@/lib/seo/jsonld";

/** Long-form typography for rendered markdown (no typography plugin; tokens only). */
const GUIDE_PROSE = [
  "text-base leading-relaxed text-foreground/90",
  "[&_h2]:mt-12 [&_h2]:mb-4 [&_h2]:scroll-mt-28 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-foreground",
  "[&_h3]:mt-8 [&_h3]:mb-3 [&_h3]:scroll-mt-28 [&_h3]:font-display [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-foreground",
  "[&_p]:my-4 [&_strong]:font-semibold [&_strong]:text-foreground",
  "[&_a]:text-brand-soft [&_a]:underline [&_a]:decoration-primary/40 [&_a]:underline-offset-2 hover:[&_a]:decoration-primary",
  "[&_ul]:my-4 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6 [&_ol]:my-4 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-6 [&_li]:pl-1 [&_li::marker]:text-muted-foreground",
  "[&_blockquote]:my-6 [&_blockquote]:rounded-xl [&_blockquote]:border [&_blockquote]:border-border [&_blockquote]:bg-surface [&_blockquote]:px-5 [&_blockquote]:py-1 [&_blockquote]:text-muted-foreground",
  "[&_hr]:my-10 [&_hr]:border-border",
  "[&_.guide-table]:my-6 [&_.guide-table]:overflow-x-auto [&_.guide-table]:rounded-2xl [&_.guide-table]:border [&_.guide-table]:border-border [&_.guide-table]:bg-surface",
  "[&_table]:w-full [&_table]:min-w-[36rem] [&_table]:text-sm [&_th]:border-b [&_th]:border-border [&_th]:px-4 [&_th]:py-3 [&_th]:text-left [&_th]:font-medium [&_th]:text-muted-foreground",
  "[&_td]:border-b [&_td]:border-border [&_td]:px-4 [&_td]:py-3 [&_td]:align-top [&_tr:last-child_td]:border-0",
  "[&_code]:rounded [&_code]:bg-surface-overlay [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[0.9em]",
].join(" ");

/** /guides/:slug */
export default function Guide() {
  const { slug = "" } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const guide = GUIDE_BY_SLUG[slug];
  const rendered = useMemo(() => (guide ? renderGuideMarkdown(guide.body) : null), [guide]);
  const related = useMemo(() => (guide ? relatedGuides(guide, 3) : []), [guide]);

  // Internal links in rendered markdown → client-side navigation.
  const onContentClick = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest("a");
      const href = a?.getAttribute("href");
      if (!a || !href || !href.startsWith("/") || a.target === "_blank") return;
      e.preventDefault();
      navigate(href);
    },
    [navigate],
  );

  if (!guide || !rendered) {
    return (
      <PageShell>
        <SEO title="Guide not found" path={`/guides/${slug}`} noindex />
        <EmptyState
          icon={BookOpen}
          title="We couldn't find that guide"
          description="Browse all guides or find opportunities near you."
          action={
            <>
              <Button asChild>
                <Link to="/guides">All guides</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/opportunities">Browse opportunities</Link>
              </Button>
            </>
          }
        />
      </PageShell>
    );
  }

  const path = guidePath(guide.slug);
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Guides", path: "/guides" },
    { name: guide.title, path },
  ];
  const jsonLd = [
    articleJsonLd({ title: guide.title, description: guide.description, path, updated: guide.updated }),
    breadcrumbJsonLd(crumbs),
    ...(guide.faqs.length ? [faqJsonLd(guide.faqs)] : []),
  ];

  return (
    <PageShell>
      <SEO title={guide.title} description={guide.description} path={path} type="article" jsonLd={jsonLd} />
      <article className="mx-auto max-w-3xl">
        <header className="mb-8">
          <Crumbs items={crumbs} />
          <p className="eyebrow mb-3 mt-6">{guide.category ?? "Guide"}</p>
          <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
            {guide.title}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4" aria-hidden />
              Updated <time dateTime={guide.updated}>{formatGuideDate(guide.updated)}</time>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4" aria-hidden />
              {readingMinutes(guide.body)} min read
            </span>
          </div>
        </header>

        {guide.summary && (
          <Reveal immediate>
            <section
              aria-label="Short answer"
              className="rounded-2xl border border-primary/25 bg-primary/[0.06] p-5 shadow-elev-sm sm:p-6"
            >
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-brand-soft">Short answer</p>
              <p className="text-base leading-relaxed text-foreground sm:text-lg">{guide.summary}</p>
            </section>
          </Reveal>
        )}

        {rendered.toc.length > 2 && (
          <nav aria-label="On this page" className="mt-8 rounded-2xl border border-border bg-surface p-5">
            <p className="mb-2 text-sm font-semibold text-foreground">On this page</p>
            <ol className="space-y-1.5 text-sm">
              {rendered.toc.map((t) => (
                <li key={t.id}>
                  <a href={`#${t.id}`} className="text-muted-foreground transition-colors hover:text-brand-soft">
                    {t.text}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}

        {/* Content is first-party markdown from src/content/guides (trusted, build-time). */}
        <div
          className={`mt-6 ${GUIDE_PROSE}`}
          onClick={onContentClick}
          dangerouslySetInnerHTML={{ __html: rendered.html }}
        />

        <FindNearYou />

        {guide.faqs.length > 0 && (
          <Section spacing="sm" aria-labelledby="faq">
            <SectionHeading id="faq" eyebrow="FAQ" title="Frequently asked questions" />
            <FaqList faqs={guide.faqs} />
          </Section>
        )}
      </article>

      {related.length > 0 && (
        <Section spacing="sm" divider aria-labelledby="related" className="mx-auto max-w-5xl">
          <SectionHeading id="related" title="Related guides" />
          <ul className="grid gap-3 md:grid-cols-3">
            {related.map((g) => (
              <li key={g.slug}>
                <Link
                  to={guidePath(g.slug)}
                  className="group flex h-full flex-col rounded-2xl border border-border bg-surface p-5 transition-colors hover:border-border-strong hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="font-display font-semibold text-foreground group-hover:text-brand-soft">{g.title}</span>
                  <span className="mt-2 line-clamp-3 text-sm text-muted-foreground">{g.description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </PageShell>
  );
}
