import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Section, SectionHeading } from "@/components/layout/Section";
import { Skeleton } from "@/components/ui/skeleton";
import { localDayIso } from "@/lib/checkedDate";
import { OPEN_NOW_CAVEAT, OPEN_NOW_HEADING, openNowAllYear, openNowLead } from "@/lib/seo/homeCopy";
import { loadOpenings, openingsPreview, previewStatus, shortDate } from "@/lib/seo/openings";

const fmt = (n: number) => n.toLocaleString("en-US");

/** A few real, dated openings from the build-time snapshot. Renders nothing if there is no snapshot. */
export function OpenNow() {
  const { data, isLoading } = useQuery({
    queryKey: ["seo-openings"],
    queryFn: loadOpenings,
    staleTime: 10 * 60_000,
    retry: 1,
  });
  const rows = data ? openingsPreview(data.items, localDayIso(new Date())) : [];
  if (!isLoading && rows.length === 0) return null;

  return (
    <Section spacing="sm" contained aria-labelledby="open-title" className="md:py-16">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-12 lg:gap-x-14">
        <div className="lg:col-span-4">
          <SectionHeading id="open-title" title={OPEN_NOW_HEADING} className="mb-3" />
          {data && (
            <p className="text-body text-muted-foreground">
              {openNowLead(fmt(data.counts.accepting), fmt(data.counts.opening_soon))}
              <Link to="/opportunities?open=1" className="link">
                {openNowAllYear(fmt(data.counts.rolling))}
              </Link>
              . {OPEN_NOW_CAVEAT}
            </p>
          )}
        </div>
        <div className="lg:col-span-8">
          <ul className="divide-y divide-border border-y border-border" aria-busy={isLoading || undefined}>
            {isLoading
              ? [0, 1, 2, 3].map((i) => (
                  <li key={i} className="py-4">
                    <Skeleton className="h-5 w-2/3" />
                    <Skeleton className="mt-2 h-4 w-1/3" />
                  </li>
                ))
              : rows.map((r) => (
                  <li key={r.slug} className="group relative flex items-start justify-between gap-4 py-4">
                    <div className="min-w-0">
                      <Link
                        to={`/opportunities/${r.slug}`}
                        className="text-body font-semibold text-foreground decoration-1 underline-offset-[0.16em] after:absolute after:inset-0 group-hover:underline"
                      >
                        {r.name}
                      </Link>
                      <p className="text-meta text-muted-foreground">
                        {r.place}
                        {r.program === "student_volunteer" ? ", student program" : ""}
                        {r.program === "shadowing" ? ", shadowing" : ""}
                      </p>
                    </div>
                    <p className="shrink-0 text-right">
                      <span className="flex items-center justify-end gap-2 text-ui font-medium text-foreground">
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 rounded-full ${r.status === "accepting" ? "bg-success" : "bg-info"}`}
                        />
                        {previewStatus(r)}
                      </span>
                      <span className="font-mono text-meta text-muted-foreground">Checked {shortDate(r.checked_on!)}</span>
                    </p>
                  </li>
                ))}
          </ul>
          {data && (
            <p className="mt-4 text-ui">
              <Link to="/volunteer-openings" className="link">
                See all {fmt(data.counts.accepting + data.counts.opening_soon)} open or opening soon
              </Link>
            </p>
          )}
        </div>
      </div>
    </Section>
  );
}
