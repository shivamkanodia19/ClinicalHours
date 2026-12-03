import { useMemo } from "react";
import { BodySkeleton, ReportCard, ReportState } from "@/components/analytics/ReportCard";
import { fmtInt, fmtPct } from "@/lib/analytics/format";
import { wallSummary, type WallRow } from "@/lib/analytics/growth";
import { useProductUsage } from "@/lib/analytics/hooks";
import { resolveRange } from "@/lib/analytics/timeRanges";

function WallTable({ title, rows, firstHeader = "Surface" }: { title: string; rows: WallRow[]; firstHeader?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="px-5 pb-1 text-left text-xs font-medium text-muted-foreground">{title}</caption>
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th scope="col" className="px-5 pb-1 text-left font-medium">{firstHeader}</th>
            <th scope="col" className="px-2 pb-1 text-right font-medium">Shown</th>
            <th scope="col" className="px-2 pb-1 text-right font-medium">Clicks</th>
            <th scope="col" className="px-2 pb-1 text-right font-medium">Sign-ups</th>
            <th scope="col" className="px-5 pb-1 text-right font-medium">Conversion</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={r.key === "all" ? "border-t border-border font-medium" : undefined}>
              <th scope="row" className="px-5 py-1 text-left font-normal">{r.label}</th>
              <td className="px-2 py-1 text-right tabular-nums">{fmtInt(r.shown)}</td>
              <td className="px-2 py-1 text-right tabular-nums">{fmtInt(r.clicks)}</td>
              <td className="px-2 py-1 text-right tabular-nums">{fmtInt(r.signups)}</td>
              <td className="px-5 py-1 text-right tabular-nums">{r.rate == null ? "n/a" : fmtPct(r.rate, 1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Account wall funnel from tracked tool_used events (feature "wall"), last 7 and 30 days, independent of the page's date range. */
export function AccountWallCard() {
  const r7 = useMemo(() => resolveRange({ preset: "7d" }), []);
  const r30 = useMemo(() => resolveRange({ preset: "30d" }), []);
  const u7 = useProductUsage(r7);
  const u30 = useProductUsage(r30);
  return (
    <ReportCard
      title="Account gate"
      info="Sign-up sheets and nudges shown, button taps, and sign-ups completed in a session where one was shown, from tracked events (feature 'wall'). Read this with care: get_product_usage only counts events tied to a student account, so visitors who never sign up are mostly missing from 'Shown' and 'Clicks', and Conversion reads n/a when sign-ups exceed shown. A true shown count needs a server-side count of anonymous events (see docs/product/2026-12-account-wall.md)."
      description="Last 7 and 30 days, students who signed up"
      bodyClassName="space-y-5 px-0 pb-3"
    >
      <ReportState query={u30} skeleton={<div className="px-5 pb-3"><BodySkeleton rows={5} /></div>}>
        {(d30) => {
          const w7 = wallSummary(u7.data?.actions ?? []);
          const w30 = wallSummary(d30.actions);
          return (
            <>
              <WallTable title="Last 7 days, by surface" rows={[...w7.rows, w7.total]} />
              <WallTable title="Last 30 days, by surface" rows={[...w30.rows, w30.total]} />
              <WallTable title="Last 30 days, by what opened the sheet" rows={w30.triggers} firstHeader="Trigger" />
            </>
          );
        }}
      </ReportState>
    </ReportCard>
  );
}
