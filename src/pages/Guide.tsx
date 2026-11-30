import { useCallback, useEffect, useMemo, useState, type MouseEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { Callout, EmptyState, PageShell, Row, RowList } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { ActionLink, Crumbs, FaqList, FindNearYou } from "@/components/seo/SeoParts";
import { GUIDES, GUIDE_BY_SLUG, relatedGuides } from "@/lib/seo/guideContent";
import { formatGuideDate, guidePath, readingMinutes } from "@/lib/seo/guides";
import { renderGuideMarkdown } from "@/lib/seo/markdown";
import { articleJsonLd, breadcrumbJsonLd, faqJsonLd } from "@/lib/seo/jsonld";

/**
 * Long-form typography for rendered markdown. Base styles on <article> already set the serif
 * h2, Hanken h3, paragraph rhythm, lists and underlined links; this adds the guide measure and
 * table / code treatment (spec 6.14). Tokens only.
 */
const GUIDE_PROSE = [
  "max-w-prose text-body-lg text-foreground",
  "[&_h2]:mb-3 [&_h2]:mt-12 [&_h2]:scroll-mt-28 [&_h3]:mb-2 [&_h3]:mt-8 [&_h3]:scroll-mt-28 [&_strong]:font-semibold",
  "[&_p]:my-4 [&_ul]:my-4 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1.5 [&_li]:pl-1 [&_li::marker]:text-muted-foreground",
  "[&_blockquote]:my-6 [&_blockquote]:text-foreground",
  "[&_hr]:my-10 [&_hr]:border-border",
  "[&_.guide-table]:my-6 [&_.guide-table]:overflow-x-auto [&_.guide-table]:rounded-lg [&_.guide-table]:border [&_.guide-table]:border-border [&_.guide-table]:bg-surface",
  "[&_table]:!m-0 [&_table]:w-full [&_table]:min-w-[32rem] [&_table]:text-ui",
  "[&_th]:border-b [&_th]:border-border [&_th]:bg-surface-sunken [&_th]:px-4 [&_th]:py-2.5 [&_th]:text-left [&_th]:text-meta [&_th]:font-medium [&_th]:text-muted-foreground",
  "[&_td]:border-b [&_td]:border-border [&_td]:px-4 [&_td]:py-3 [&_td]:align-top [&_tr:last-child_td]:border-0",
  "[&_code]:rounded-sm [&_code]:bg-surface-sunken [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[0.875em]",
].join(" ");

/** Highlights the h2 currently in view (USWDS in-page navigation). */
function useScrollSpy(ids: string[]) {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);
  const key = ids.join("|");
  useEffect(() => {
    if (typeof window === "undefined" || !("IntersectionObserver" in window) || !ids.length) return;
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-96px 0px -65% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return active;
}

/** /guides/:slug */
export default function Guide() {
  const { slug = "" } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const guide = GUIDE_BY_SLUG[slug];
  const rendered = useMemo(() => (guide ? renderGuideMarkdown(guide.body) : null), [guide]);
  const related = useMemo(() => (guide ? relatedGuides(guide, 3) : []), [guide]);
  const siblings = useMemo(
    () => (guide ? GUIDES.filter((g) => (g.category ?? null) === (guide.category ?? null)) : []),
    [guide],
  );
  const tocIds = useMemo(() => (rendered ? rendered.toc.map((t) => t.id) : []), [rendered]);
  const activeId = useScrollSpy(tocIds);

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
          title="We couldn't find that guide"
          description="It may have been renamed. The full list is on the guides page."
          action={
            <>
              <Button asChild>
                <Link to="/guides">All guides</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/opportunities">Search places near you</Link>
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
  const showToc = rendered.toc.length > 2;
  const nextGuide = related[0];

  return (
    <PageShell>
      <SEO title={guide.title} description={guide.description} path={path} type="article" jsonLd={jsonLd} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[13rem_minmax(0,1fr)_13rem] xl:gap-12">
        {/* In this guide (siblings in the same topic) */}
        <nav aria-label="Guides in this topic" className="hidden lg:block">
          <div className="sticky top-[calc(var(--nav-height)+1.5rem)]">
            <p className="text-ui font-semibold text-foreground">{guide.category ?? "Guides"}</p>
            <ul className="mt-3 border-l border-border text-ui">
              {siblings.map((g) => {
                const current = g.slug === guide.slug;
                return (
                  <li key={g.slug}>
                    {current ? (
                      <span
                        aria-current="page"
                        className="-ml-px block border-l-2 border-foreground py-1.5 pl-3 font-semibold text-foreground"
                      >
                        {g.title}
                      </span>
                    ) : (
                      <Link
                        to={guidePath(g.slug)}
                        className="block py-1.5 pl-3 text-muted-foreground underline-offset-[0.16em] hover:text-foreground hover:underline"
                      >
                        {g.title}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="mt-4 text-ui">
              <Link to="/guides" className="link">
                All guides
              </Link>
            </p>
          </div>
        </nav>

        <article className="min-w-0">
          <header className="mb-8 max-w-prose">
            <Crumbs items={crumbs} />
            <h1 className="mt-6 font-display text-[1.875rem] font-medium leading-[1.1] tracking-[-0.022em] text-foreground sm:text-h1">
              {guide.title}
            </h1>
            <p className="mt-3 text-meta text-muted-foreground tabular-nums">
              Updated <time dateTime={guide.updated}>{formatGuideDate(guide.updated)}</time> · {readingMinutes(guide.body)} min read
            </p>
            {guide.description && <p className="mt-4 text-body-lg text-muted-foreground">{guide.description}</p>}
          </header>

          {guide.summary && (
            <section aria-label="Short answer" className="max-w-prose">
              <Callout variant="info" title="Short answer">
                <p className="m-0 text-body-lg">{guide.summary}</p>
              </Callout>
            </section>
          )}

          {showToc && (
            <nav aria-label="On this page" className="mt-8 max-w-prose border-l border-border pl-4 xl:hidden">
              <p className="text-ui font-semibold text-foreground">On this page</p>
              <ol className="mt-2 space-y-1.5 text-ui">
                {rendered.toc.map((t) => (
                  <li key={t.id}>
                    <a href={`#${t.id}`} className="text-muted-foreground underline-offset-[0.16em] hover:text-foreground hover:underline">
                      {t.text}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          )}

          {/* Content is first-party markdown from src/content/guides (trusted, build-time). */}
          <div
            className={`mt-8 ${GUIDE_PROSE}`}
            onClick={onContentClick}
            dangerouslySetInnerHTML={{ __html: rendered.html }}
          />

          {guide.faqs.length > 0 && (
            <section aria-labelledby="faq" className="mt-12 max-w-prose">
              <h2 id="faq" className="!mt-0 mb-4">
                Common questions
              </h2>
              <FaqList faqs={guide.faqs} />
            </section>
          )}

          {nextGuide && (
            <section aria-labelledby="next-step" className="mt-12 max-w-prose border-t border-border pt-8">
              <h2 id="next-step" className="!mt-0 mb-4 font-sans text-h4 font-semibold">
                Next step
              </h2>
              <ActionLink to={guidePath(nextGuide.slug)}>{nextGuide.title}</ActionLink>
            </section>
          )}

          <div className="max-w-prose">
            <FindNearYou />
          </div>

          {related.length > 1 && (
            <section aria-labelledby="related" className="mt-12 max-w-prose">
              <h2 id="related" className="!mt-0 mb-4 font-sans text-h4 font-semibold">
                Related guides
              </h2>
              <RowList aria-labelledby="related">
                {related.map((g) => (
                  <Row
                    key={g.slug}
                    title={g.title}
                    to={guidePath(g.slug)}
                    description={<span className="line-clamp-1">{g.description}</span>}
                  />
                ))}
              </RowList>
            </section>
          )}
        </article>

        {/* On this page (scrollspy), wide screens only */}
        {showToc && (
          <nav aria-label="On this page" className="hidden xl:block">
            <div className="sticky top-[calc(var(--nav-height)+1.5rem)]">
              <p className="text-ui font-semibold text-foreground">On this page</p>
              <ol className="mt-3 border-l border-border text-meta">
                {rendered.toc.map((t) => {
                  const current = activeId === t.id;
                  return (
                    <li key={t.id}>
                      <a
                        href={`#${t.id}`}
                        aria-current={current ? "location" : undefined}
                        className={
                          current
                            ? "-ml-px block border-l-2 border-primary py-1 pl-3 font-semibold text-foreground"
                            : "block py-1 pl-3 text-muted-foreground underline-offset-[0.16em] hover:text-foreground hover:underline"
                        }
                      >
                        {t.text}
                      </a>
                    </li>
                  );
                })}
              </ol>
            </div>
          </nav>
        )}
      </div>
    </PageShell>
  );
}
