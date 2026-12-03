import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { logger } from "@/lib/logger";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { RowList, Row } from "@/components/layout/RowList";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trackOpportunitySearch } from "@/lib/tracking";

const LINKS = [
  { to: "/opportunities", label: "Search opportunities", body: "Every listing, searchable by name, city or state." },
  { to: "/map", label: "The map", body: "Hospitals, clinics and hospices pinned near you." },
  { to: "/clinical-volunteering", label: "Browse by state", body: "Clinical volunteering in all 50 states and DC." },
  { to: "/tools", label: "Tools", body: "The hour tracker, the activity writers and a few others." },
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
    <PageShell>
      <SEO title="Page not found" noindex />
      <div className="max-w-[40rem] py-8 md:py-12">
        <p className="text-meta text-muted-foreground">
          Error <span className="tabular-nums">404</span>
        </p>
        <h1 className="mt-2 font-display text-[1.875rem] font-medium leading-[1.1] tracking-[-0.022em] text-foreground sm:text-h1">
          We couldn&apos;t find that page
        </h1>
        <p className="mt-3 text-body-lg text-muted-foreground">
          The link might be old, or the page moved. If you were looking for somewhere to volunteer, search by city
          instead.
        </p>

        <form role="search" onSubmit={onSubmit} className="mt-8">
          <label htmlFor="notfound-search" className="sr-only">
            City, state or ZIP code
          </label>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="notfound-search"
                type="search"
                enterKeyHint="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="City, state or ZIP code"
                className="pl-9"
              />
            </div>
            <Button type="submit" className="shrink-0">
              Search
            </Button>
          </div>
        </form>

        <h2 className="mt-12 text-h4 font-semibold text-foreground">Or try one of these</h2>
        <RowList className="mt-3" aria-label="Places to go from here">
          {LINKS.map((l) => (
            <Row key={l.to} to={l.to} title={l.label} description={l.body} />
          ))}
        </RowList>
        <p className="mt-6 text-ui">
          <Link to="/" className="link">
            Back to the home page
          </Link>
        </p>
      </div>
    </PageShell>
  );
};

export default NotFound;
