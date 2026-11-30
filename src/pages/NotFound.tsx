import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Compass, MapPin, Search } from "lucide-react";
import { logger } from "@/lib/logger";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { Reveal } from "@/components/layout/Reveal";
import { Button } from "@/components/ui/button";
import { trackOpportunitySearch } from "@/lib/tracking";

const LINKS = [
  { to: "/opportunities", label: "Browse opportunities", body: "Every listing, sorted by distance." },
  { to: "/map", label: "Opportunity map", body: "Hospitals and clinics near you." },
  { to: "/clinical-volunteering", label: "Browse by state", body: "Clinical volunteering in every state." },
  { to: "/tools", label: "Tools", body: "Hour tracker, AMCAS writer and more." },
];

const NotFound = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [q, setQ] = useState("");

  useEffect(() => {
    logger.warn("404 Error: User attempted to access non-existent route", { path: location.pathname });
  }, [location.pathname]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    if (term) trackOpportunitySearch(term, Number.NaN, { source: "not_found" });
    navigate(term ? `/opportunities?q=${encodeURIComponent(term)}` : "/opportunities");
  };

  return (
    <PageShell background="aurora">
      <SEO title="Page not found" noindex />
      <div className="mx-auto flex max-w-2xl flex-col items-center py-10 text-center md:py-16">
        <Reveal immediate>
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-brand-soft">
            <Compass className="h-6 w-6" aria-hidden="true" />
          </span>
        </Reveal>
        <Reveal immediate delay={0.05}>
          <p className="eyebrow mt-6">Error 404</p>
          <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            We couldn&apos;t find that page
          </h1>
          <p className="mx-auto mt-3 max-w-md text-base text-muted-foreground">
            The link may be broken or the page may have moved. Try searching for clinical opportunities instead.
          </p>
        </Reveal>

        <Reveal immediate delay={0.1} className="mt-8 w-full max-w-lg">
          <form role="search" onSubmit={onSubmit}>
            <label htmlFor="notfound-search" className="sr-only">
              City, state or ZIP code
            </label>
            <div className="flex items-center gap-2 rounded-2xl border border-border-strong bg-surface p-1.5 shadow-elev-md focus-within:border-primary/60 focus-within:shadow-glow">
              <MapPin className="ml-2.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                id="notfound-search"
                type="search"
                enterKeyHint="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="City, state or ZIP code"
                className="h-10 min-w-0 flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              <Button type="submit" className="shrink-0 gap-2">
                <Search className="h-4 w-4" aria-hidden="true" />
                Search
              </Button>
            </div>
          </form>
        </Reveal>

        <Reveal delay={0.15} className="mt-10 w-full">
          <ul className="grid gap-3 text-left sm:grid-cols-2">
            {LINKS.map((l) => (
              <li key={l.to}>
                <Link
                  to={l.to}
                  className="group flex h-full items-start justify-between gap-3 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>
                    <span className="block text-sm font-medium text-foreground">{l.label}</span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{l.body}</span>
                  </span>
                  <ArrowRight
                    className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
          <Button asChild variant="link" className="mt-6">
            <Link to="/">Back to home</Link>
          </Button>
        </Reveal>
      </div>
    </PageShell>
  );
};

export default NotFound;
