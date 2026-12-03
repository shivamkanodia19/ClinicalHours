import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { AnalyticsHeader } from "@/components/analytics/AnalyticsHeader";
import { KpiCard } from "@/components/analytics/KpiCard";
import { ReportCard, ReportState } from "@/components/analytics/ReportCard";
import { TrendChart } from "@/components/analytics/TrendChart";
import { AccountsCard } from "@/components/analytics/OwnerCards";

import { Skeleton } from "@/components/ui/skeleton";
import { DEFINITIONS } from "@/lib/analytics/definitions";
import { fmtInt, fmtNumber, fmtPct } from "@/lib/analytics/format";
import { useChartGaps, useOverview, useTimeseries } from "@/lib/analytics/hooks";
import { useAnalyticsRange } from "@/lib/analytics/range";
import type { OverviewMetricKey, OverviewMetrics } from "@/lib/analytics/api";

interface KpiDef {
  key: OverviewMetricKey;
  label: string;
  format?: (n: number | null) => string;
  rate?: boolean;
  sub?: (m: OverviewMetrics) => string | null;
}

const KPIS: KpiDef[] = [
  { key: "visitors", label: "Visitors", sub: (m) => `${fmtInt(m.anon_visitors)} not signed in` },
  { key: "sessions", label: "Sessions", sub: (m) => `${fmtInt(m.page_views)} page views` },
  { key: "new_signups", label: "New signups" },
  {
    key: "visitor_to_signup_rate",
    label: "Visitor → signup",
    format: (n) => fmtPct(n, 2),
    rate: true,
    sub: () => "signups ÷ anonymous visitors",
  },
  { key: "active_students", label: "Active students" },
  { key: "returning_students", label: "Returning students", sub: () => "active on 2+ days" },
  {
    key: "opportunity_views",
    label: "Opportunity views",
    sub: (m) => `${fmtInt(m.opportunity_page_views)} detail page views`,
  },
  { key: "outbound_apply_clicks", label: "Outbound apply clicks" },
  { key: "searches", label: "Searches" },
  { key: "saves", label: "Saves" },
  { key: "hours_logged", label: "Hours logged", format: (n) => fmtNumber(n), sub: (m) => `${fmtInt(m.hours_entries)} entries` },
  // "Applications submitted" and "internal applies started" are hidden: /apply/:slug redirects to the listing, so there is no internal apply flow to count.
];

export default function OverviewPage() {
  const { range } = useAnalyticsRange();
  const overview = useOverview(range);
  const gaps = useChartGaps();

  const visitors = useTimeseries("visitors", range);
  const signups = useTimeseries("signups", range);
  const wau = useTimeseries("wau", range);
  const mau = useTimeseries("mau", range);
  const applyClicks = useTimeseries("outbound_apply_clicks", range);

  const m = overview.data;
  const prevLabel = useMemo(() => `prev. ${range.days}d`, [range.days]);

  return (
    <div className="space-y-6">
      <AnalyticsHeader
        title="Overview"
        description="Real student-side traffic only: bots, staff, admins, hospital accounts and test accounts are filtered out on the server. Days and ranges are Central time; each change compares with the same days shifted back."
      />

      <AccountsCard />

      {overview.isError && !m ? (
        <ReportCard title="Key metrics">
          <ReportState query={overview}>{() => null}</ReportState>
        </ReportCard>
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {KPIS.map((k) => {
            const cur = m ? (m[k.key] as number | null) : null;
            const prev = m ? (m.previous[k.key] as number | null) : null;
            const fmt = k.format ?? fmtInt;
            return (
              <KpiCard
                key={k.key}
                label={k.label}
                loading={!m}
                value={fmt(cur)}
                current={cur}
                previous={prev}
                previousLabel={prevLabel}
                formatPrevious={fmt}
                deltaMode={k.rate ? "points" : "relative"}
                definition={DEFINITIONS[k.key as keyof typeof DEFINITIONS]}
                sub={m && k.sub ? k.sub(m) : undefined}
              />
            );
          })}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <ReportCard title="Visitors" info={DEFINITIONS.visitors} description={`Distinct browsers per ${range.granularity}`}>
          <ReportState query={visitors} skeleton={<Skeleton className="h-[220px] w-full" />}>
            {(data) => (
              <TrendChart
                ariaLabel="Visitors over time"
                granularity={range.granularity}
                gaps={gaps}
                series={[{ key: "visitors", label: "Visitors", data, color: 1 }]}
              />
            )}
          </ReportState>
        </ReportCard>

        <ReportCard title="New signups" info={DEFINITIONS.signups} description={`Student accounts created per ${range.granularity}`}>
          <ReportState query={signups} skeleton={<Skeleton className="h-[220px] w-full" />}>
            {(data) => (
              <TrendChart
                ariaLabel="New student signups over time"
                granularity={range.granularity}
                gaps={gaps}
                series={[{ key: "signups", label: "Signups", data, color: 1 }]}
              />
            )}
          </ReportState>
        </ReportCard>

        <ReportCard
          title="Weekly and monthly active students"
          info={
            <>
              {DEFINITIONS.wau} {DEFINITIONS.mau}
            </>
          }
          description="Trailing 7- and 30-day distinct active students"
        >
          <ReportState
            query={{
              data: wau.data && mau.data ? { wau: wau.data, mau: mau.data } : undefined,
              isLoading: wau.isLoading || mau.isLoading,
              isError: wau.isError || mau.isError,
              error: wau.error ?? mau.error,
              refetch: () => {
                wau.refetch();
                mau.refetch();
              },
            }}
            skeleton={<Skeleton className="h-[244px] w-full" />}
          >
            {(d) => (
              <TrendChart
                ariaLabel="Weekly and monthly active students over time"
                granularity={range.granularity}
                gaps={gaps}
                series={[
                  { key: "mau", label: "Monthly active (MAU)", data: d.mau, color: 1 },
                  { key: "wau", label: "Weekly active (WAU)", data: d.wau, color: 2 },
                ]}
              />
            )}
          </ReportState>
        </ReportCard>

        <ReportCard
          title="Outbound apply clicks"
          info={DEFINITIONS.outbound_apply_clicks}
          description="Clicks to an opportunity's own site"
          actions={
            <Link
              to="/analytics/content"
              className="inline-flex items-center gap-1 text-xs text-brand-soft hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Top opportunities <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          }
        >
          <ReportState query={applyClicks} skeleton={<Skeleton className="h-[220px] w-full" />}>
            {(data) => (
              <>
                <TrendChart
                  ariaLabel="Outbound apply clicks over time"
                  granularity={range.granularity}
                  gaps={gaps}
                  series={[{ key: "apply", label: "Apply clicks", data, color: 1 }]}
                />
                {data.every((p) => p.value === 0) && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    No clicks recorded yet. This event starts when the v2 tracking call sites are deployed.
                  </p>
                )}
              </>
            )}
          </ReportState>
        </ReportCard>
      </div>
    </div>
  );
}
