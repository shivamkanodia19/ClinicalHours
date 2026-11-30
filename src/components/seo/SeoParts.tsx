import { Link } from "react-router-dom";
import { ArrowRight, ChevronRight, ChevronDown, MapPin, Building2, Stethoscope, HeartHandshake, Ambulance, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Crumb, Faq } from "@/lib/seo/jsonld";
import { OPPORTUNITY_TYPE_LABEL } from "@/lib/seo/jsonld";
import type { HubItem, StateSummary } from "@/lib/seo/aggregate";
import { stateHubPath } from "@/lib/seo/usStates";
import { Button } from "@/components/ui/button";
import { TOP_STATES, stateHref } from "@/components/marketing/topStates";

/** Visual breadcrumb trail (pair with breadcrumbJsonLd for the structured version). */
export function Crumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={c.path} className="flex items-center gap-1">
              {last ? (
                <span aria-current="page" className="text-foreground/80">
                  {c.name}
                </span>
              ) : (
                <Link
                  to={c.path}
                  className="rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {c.name}
                </Link>
              )}
              {!last && <ChevronRight className="h-3.5 w-3.5 opacity-60" aria-hidden />}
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
    <div className={cn("divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface", className)}>
      {faqs.map((f) => (
        <details key={f.q} className="group">
          <summary className="flex cursor-pointer list-none items-start justify-between gap-4 px-5 py-4 text-left font-medium text-foreground transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <span>{f.q}</span>
            <ChevronDown
              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
              aria-hidden
            />
          </summary>
          <p className="px-5 pb-5 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

const TYPE_ICON: Record<string, LucideIcon> = {
  hospital: Building2,
  clinic: Stethoscope,
  hospice: HeartHandshake,
  emt: Ambulance,
  volunteer: Users,
};

/** One listing row linking to /opportunities/:slug. */
export function ListingRow({ item, showCity = true }: { item: HubItem; showCity?: boolean }) {
  const Icon = TYPE_ICON[item.type] ?? Building2;
  return (
    <li>
      <Link
        to={`/opportunities/${item.slug}`}
        className="group flex items-center gap-3 rounded-xl border border-transparent px-3 py-3 transition-colors hover:border-border hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-brand-soft">
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-foreground group-hover:text-brand-soft">{item.name}</span>
          <span className="block truncate text-sm text-muted-foreground">
            {OPPORTUNITY_TYPE_LABEL[item.type] ?? item.type}
            {showCity && item.city ? ` · ${item.city}` : ""}
          </span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </li>
  );
}

/** Grid of state links with counts. */
export function StateLinkGrid({ states, limit }: { states: StateSummary[]; limit?: number }) {
  const list = typeof limit === "number" ? states.slice(0, limit) : states;
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {list.map((s) => (
        <li key={s.slug}>
          <Link
            to={stateHubPath(s)}
            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 transition-colors hover:border-border-strong hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex min-w-0 items-center gap-2">
              <MapPin className="h-4 w-4 shrink-0 text-brand-soft" aria-hidden />
              <span className="truncate font-medium text-foreground">{s.name}</span>
            </span>
            <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{s.count.toLocaleString("en-US")}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Compact stat tile. */
export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-5 shadow-elev-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-3xl font-semibold tabular-nums tracking-tight text-foreground">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** "Find opportunities near you" block linking to state hubs and search. */
export function FindNearYou() {
  return (
    <section
      aria-labelledby="near-you"
      className="relative mt-12 overflow-hidden rounded-2xl border border-border bg-surface p-6 shadow-elev-sm sm:p-8"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-brand-soft">
          <MapPin className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="near-you" className="font-display text-xl font-semibold text-foreground">
            Find clinical opportunities near you
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Search hospitals, clinics, hospices and EMT programs by distance, or start with your state.
          </p>
        </div>
      </div>
      <ul className="mt-5 flex flex-wrap gap-2">
        {TOP_STATES.slice(0, 10).map((s) => (
          <li key={s.slug}>
            <Link
              to={stateHref(s)}
              className="inline-flex rounded-full border border-border px-3 py-1 text-sm text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {s.name}
            </Link>
          </li>
        ))}
        <li>
          <Link
            to="/clinical-volunteering"
            className="inline-flex rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-sm text-brand-soft transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            All states
          </Link>
        </li>
      </ul>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button asChild>
          <Link to="/opportunities">
            Search opportunities <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/clinical-hours-tracker">Track your hours free</Link>
        </Button>
      </div>
    </section>
  );
}
