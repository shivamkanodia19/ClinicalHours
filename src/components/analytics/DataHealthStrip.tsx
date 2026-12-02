import { useMemo } from "react";
import { Activity, AlertTriangle, CheckCircle2, Clock, Filter, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { isBackendMissing } from "@/lib/analytics/api";
import { useDataHealth } from "@/lib/analytics/hooks";
import { fmtDate, fmtDateTime, fmtInt, fmtRelative } from "@/lib/analytics/format";
import { KNOWN_DATA_GAPS, overlapsRanges } from "@/lib/analytics/timeRanges";
import { useAnalyticsRange } from "@/lib/analytics/range";
import AnalyticsBackendBanner from "./AnalyticsBackendBanner";
import { InfoTip } from "./InfoTip";

function Item({
  icon: Icon,
  label,
  value,
  tone = "default",
  info,
}: {
  icon: typeof Activity;
  label: string;
  value: ReactNode;
  tone?: "default" | "good" | "warn";
  info?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Icon
        className={cn(
          "h-3.5 w-3.5 shrink-0",
          tone === "good" ? "text-success" : tone === "warn" ? "text-warning" : "text-muted-foreground",
        )}
        aria-hidden="true"
      />
      <span className="text-muted-foreground">{label}</span>
      <span className="truncate font-medium tabular-nums text-foreground">{value}</span>
      {info && <InfoTip label={`About ${label}`}>{info}</InfoTip>}
    </div>
  );
}

/**
 * Trust strip on every analytics page: freshness, how much raw traffic is
 * filtered out, gaps with zero clean events, and the student base.
 */
export function DataHealthStrip() {
  const { data, isLoading, isError, error } = useDataHealth();
  const { range } = useAnalyticsRange();

  const gapsInRange = useMemo(() => {
    const ranges = [...KNOWN_DATA_GAPS, ...(data?.zero_day_ranges ?? [])];
    return overlapsRanges(range.since, range.until, ranges);
  }, [data, range.since, range.until]);

  if (isError && isBackendMissing(error)) return <AnalyticsBackendBanner />;

  if (isLoading) {
    return (
      <div className="flex flex-wrap gap-4 rounded-2xl border border-border bg-surface px-4 py-3" aria-hidden="true">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-4 w-36" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-sm text-muted-foreground">
        <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
        Data health is unavailable right now.
      </div>
    );
  }

  const lastClean = data.last_clean_event_at ? new Date(data.last_clean_event_at) : null;
  const stale = !lastClean || Date.now() - lastClean.getTime() > 24 * 3_600_000;
  const knownGapOverlap = overlapsRanges(range.since, range.until, KNOWN_DATA_GAPS);
  const w = data.last_7d;

  return (
    <div className="space-y-2">
      <div
        className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-border bg-surface px-4 py-2.5 text-xs"
        aria-label="Data health"
      >
        <Item
          icon={stale ? AlertTriangle : CheckCircle2}
          tone={stale ? "warn" : "good"}
          label="Last clean event"
          value={<time dateTime={data.last_clean_event_at ?? undefined}>{fmtRelative(data.last_clean_event_at)}</time>}
          info={
            <>
              Last clean event: {fmtDateTime(data.last_clean_event_at)}. Last raw event: {fmtDateTime(data.last_event_at)}.
              Last v2 client event: {data.last_v2_event_at ? fmtDateTime(data.last_v2_event_at) : "none yet (v2 tracking not deployed)"}.
            </>
          }
        />
        <Item
          icon={Filter}
          label="Filtered (7d)"
          value={w.pct_filtered === null ? "—" : `${w.pct_filtered}%`}
          info={
            <>
              Share of the last 7 days&apos; raw events excluded from every report: bots {w.pct_bot ?? 0}% ({fmtInt(w.bot)}), internal
              staff/admin/hospital {w.pct_internal ?? 0}% ({fmtInt(w.internal)}), repeated page views within 3s {w.pct_dup ?? 0}% (
              {fmtInt(w.dup)}). {fmtInt(w.clean)} of {fmtInt(w.total)} events were clean. All time: {fmtInt(data.totals.dup)} duplicates
              removed.
            </>
          }
        />
        <Item
          icon={Clock}
          tone={data.zero_days_90d > 0 ? "warn" : "default"}
          label="Zero-data days (90d)"
          value={fmtInt(data.zero_days_90d)}
          info={
            data.zero_day_ranges.length > 0 ? (
              <>
                Complete Central-time days with no clean events:{" "}
                {data.zero_day_ranges.map((r) => (r.start === r.end ? fmtDate(r.start) : `${fmtDate(r.start)} – ${fmtDate(r.end)}`)).join("; ")}.
                These are shaded on charts.
              </>
            ) : (
              "Every day in the last 90 has clean events."
            )
          }
        />
        <Item
          icon={Users}
          label="Students"
          value={fmtInt(data.students)}
          info={`${fmtInt(data.students)} student accounts. ${fmtInt(data.internal_accounts)} internal accounts (admins, moderators, hospital/clinic staff, test and internal emails) are excluded everywhere.`}
        />
      </div>

      {gapsInRange.length > 0 && (
        <div role="note" className="flex items-start gap-2 rounded-xl border border-warning/25 bg-warning/[0.06] px-4 py-2.5 text-xs text-muted-foreground">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
          <p>
            <span className="font-medium text-foreground">This range includes days with no data.</span>{" "}
            {knownGapOverlap.length > 0
              ? `No rows were recorded in any table from ${fmtDate(KNOWN_DATA_GAPS[0].start)} to ${fmtDate(KNOWN_DATA_GAPS[0].end)} (outage or restore gap). `
              : ""}
            Totals and comparisons that cover these days are under-counted; the days are shaded on charts.
          </p>
        </div>
      )}
    </div>
  );
}

export default DataHealthStrip;
