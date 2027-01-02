import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronRight, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Crumb, Faq } from "@/lib/seo/jsonld";
import { OPPORTUNITY_TYPE_LABEL } from "@/lib/seo/jsonld";
import type { HubItem, StateSummary } from "@/lib/seo/aggregate";
import { stateHubPath } from "@/lib/seo/usStates";
import { programLabel, type HubStatusSummary } from "@/lib/seo/hubStatus";
import { openNearbyHeading, type OpenNearby } from "@/lib/seo/listingCopy";
import { statusSentence } from "@/lib/seo/hubStatus";
import { openSearchLabel } from "@/lib/seo/openings";
import { TOP_STATES, stateHref } from "@/components/marketing/topStates";

/** Visual breadcrumb trail (pair with breadcrumbJsonLd for the structured version). */
export function Crumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1.5 text-meta text-muted-foreground">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={c.path} className="flex min-w-0 items-center gap-1.5">
              {last ? (
                <span aria-current="page" className="max-w-[18rem] truncate text-foreground">
                  {c.name}
                </span>
              ) : (
                <Link to={c.path} className="underline-offset-[0.16em] hover:text-foreground hover:underline">
                  {c.name}
                </Link>
              )}
              {!last && <ChevronRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Native <details> FAQ list: all answers stay in the DOM (crawlable), no JS needed. */
export function FaqList({ faqs, className }: { faqs: Faq[]; className?: string }) {
  return (
    <div className={cn("divide-y divide-border border-y border-border", className)}>
      {faqs.map((f) => (
        <details key={f.q} className="group">
          <summary className="flex cursor-pointer list-none items-start justify-between gap-4 py-4 text-left text-body font-semibold text-foreground [&::-webkit-details-marker]:hidden">
            <span className="underline-offset-[0.16em] group-hover:underline">{f.q}</span>
            <ChevronDown
              className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
              strokeWidth={1.75}
              aria-hidden
            />
          </summary>
          <p className="max-w-prose pb-5 text-body text-foreground group-open:animate-fade-in motion-reduce:animate-none">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

/**
 * One listing row linking to /opportunities/:slug. Render inside a RowList (`<ul>`).
 * The name link is stretched over the row; type is violet-ink text in the meta line.
 */
export function ListingRow({ item, showCity = true }: { item: HubItem; showCity?: boolean }) {
  return (
    <li className="group relative px-4 py-3 transition-[background-color] duration-150 hover:bg-accent focus-within:bg-accent">
      <Link
        to={`/opportunities/${item.slug}`}
        className="text-h4 font-semibold text-foreground decoration-1 underline-offset-[0.16em] after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:outline-none"
      >
        {item.name}
      </Link>
      <p className="mt-0.5 text-meta text-muted-foreground">
        <span className="text-indigo">{OPPORTUNITY_TYPE_LABEL[item.type] ?? item.type}</span>
        {showCity && item.city ? ` · ${item.city}` : ""}
      </p>
    </li>
  );
}

/** States with listing counts, as a multi-column divided list (counts right-aligned). */
export function StateLinkGrid({ states, limit }: { states: StateSummary[]; limit?: number }) {
  const list = typeof limit === "number" ? states.slice(0, limit) : states;
  return (
    <ul className="grid grid-cols-1 gap-x-10 border-t border-border sm:grid-cols-2 lg:grid-cols-3">
      {list.map((s) => (
        <li key={s.slug} className="border-b border-border">
          <Link
            to={stateHubPath(s)}
            className="group flex items-baseline justify-between gap-3 py-2.5 text-ui"
          >
            <span className="truncate font-medium text-foreground underline-offset-[0.16em] group-hover:underline">
              {s.name}
            </span>
            <span className="shrink-0 tabular-nums text-muted-foreground">{s.count.toLocaleString("en-US")}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Plain secondary stat: a number with a label under it (spec 6.12). No card, no icon.
 * Put several inside a StatRow from @/components/layout.
 */
export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-h3 font-semibold tabular-nums text-foreground">{value}</span>
      <span className="text-meta text-muted-foreground">{label}</span>
      {hint && <span className="text-meta text-muted-foreground">{hint}</span>}
    </div>
  );
}

/** NHS-style action link: a circled arrow plus bold text. Use for the one "next step" on a page. */
export function ActionLink({ to, children, className }: { to: string; children: ReactNode; className?: string }) {
  return (
    <Link to={to} className={cn("group inline-flex items-center gap-3 text-h4 font-semibold text-foreground", className)}>
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-[background-color] duration-150 group-hover:bg-primary-hover"
        aria-hidden
      >
        <ArrowRight className="h-4 w-4" strokeWidth={2} />
      </span>
      <span className="decoration-1 underline-offset-[0.16em] group-hover:underline">{children}</span>
    </Link>
  );
}

/** "Find a place near you": state links plus one action link. Plain section, no box. */
export function FindNearYou({ className }: { className?: string }) {
  return (
    <section aria-labelledby="near-you" className={cn("mt-12 border-t border-border pt-8", className)}>
      <h2 id="near-you" className="font-display text-[1.375rem] font-medium leading-tight tracking-[-0.02em] text-foreground sm:text-h3">
        Find a place to volunteer near you
      </h2>
      <p className="mt-2 max-w-prose text-body text-muted-foreground">
        Search hospitals, clinics, hospices and EMT programs by distance, or start with your state.
      </p>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-ui">
        {TOP_STATES.slice(0, 10).map((s) => (
          <li key={s.slug}>
            <Link to={stateHref(s)} className="link">
              {s.name}
            </Link>
          </li>
        ))}
        <li>
          <Link to="/clinical-volunteering" className="link">
            All states
          </Link>
        </li>
      </ul>
      <ActionLink to="/opportunities" className="mt-6">
        Search places near you
      </ActionLink>
    </section>
  );
}

/** Answer-first status block for a hub (same words as the prerender). Renders nothing when no listing is confirmed. */
export function StatusAnswerBlock({ place, summary, moreHref }: { place: string; summary: HubStatusSummary | null; moreHref: string }) {
  if (!summary) return null;
  return (
    <section aria-labelledby="hub-status" className="mb-10 max-w-3xl">
      <h2 id="hub-status" className="mb-3 font-display text-[1.375rem] font-medium leading-tight tracking-[-0.02em] text-foreground sm:text-h3">
        Volunteer application status in {place}
      </h2>
      <p className="mb-4 text-body text-foreground">{summary.answer}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] border-collapse text-ui">
          <thead>
            <tr className="border-b border-border text-left text-meta text-muted-foreground">
              <th className="py-2 pr-3 font-medium">Listing</th>
              <th className="py-2 pr-3 font-medium">Program</th>
              <th className="py-2 pr-3 font-medium">Status</th>
              <th className="py-2 pr-3 font-medium">Opens or deadline</th>
              <th className="py-2 font-medium">Checked</th>
            </tr>
          </thead>
          <tbody>
            {summary.rows.map((r) => (
              <tr key={r.slug} className="border-b border-border align-top">
                <td className="py-2 pr-3">
                  <Link to={`/opportunities/${r.slug}`} className="link">
                    {r.name}
                  </Link>
                </td>
                <td className="py-2 pr-3">{programLabel(r.program)}</td>
                <td className="py-2 pr-3">{r.statusLabel}</td>
                <td className="py-2 pr-3">{r.when}</td>
                <td className="py-2 tabular-nums">{r.checked}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {summary.hiddenRows > 0 && (
        <p className="mt-3 text-ui">
          <Link to={moreHref} className="link">
            {openSearchLabel(place)}
          </Link>
        </p>
      )}
    </section>
  );
}

/** "Accepting volunteers in {city or state}" list on a listing page (same words as the prerender). */
export function OpenNearbyBlock({ open }: { open: OpenNearby }) {
  return (
    <section aria-labelledby="open-nearby" id="open-nearby" className="scroll-mt-24">
      <h2 id="open-nearby" className="font-display text-[1.375rem] font-medium leading-tight tracking-[-0.02em] text-foreground sm:text-h3">
        {openNearbyHeading(open)}
      </h2>
      <ul className="mt-3 space-y-2 text-body">
        {open.places.map((p) => (
          <li key={p.slug}>
            <Link to={`/opportunities/${p.slug}`} className="link">
              {p.name}
            </Link>
            {p.city && open.scope === "state" ? `, ${p.city}` : ""}: {statusSentence(p.name, p.status)}
          </li>
        ))}
      </ul>
    </section>
  );
}
