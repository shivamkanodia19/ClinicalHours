import { Link } from "react-router-dom";
import { ExternalLink, SearchX } from "lucide-react";
import { AnalyticsHeader } from "@/components/analytics/AnalyticsHeader";
import { BarList, type BarListColumn } from "@/components/analytics/BarList";
import { ReportCard, ReportState, EmptyNote, BodySkeleton } from "@/components/analytics/ReportCard";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PageRow, SearchRow, UsageRow } from "@/lib/analytics/api";
import { fmtInt, fmtNumber, humanize } from "@/lib/analytics/format";
import { useContent } from "@/lib/analytics/hooks";
import { useAnalyticsRange } from "@/lib/analytics/range";

const NOT_YET = "Opportunity, search, filter and tool events start when the v2 tracking call sites are deployed; there is no history before that.";

const searchCols: BarListColumn<SearchRow>[] = [
  { key: "count", label: "Searches", value: (r) => r.count },
  { key: "visitors", label: "Visitors", value: (r) => r.visitors, hideOnMobile: true },
  { key: "avg", label: "Avg results", value: (r) => r.avg_results ?? null, format: (n) => fmtNumber(n) },
];

const zeroCols: BarListColumn<SearchRow>[] = [
  { key: "count", label: "Searches", value: (r) => r.count },
  { key: "visitors", label: "Visitors", value: (r) => r.visitors },
];

const pageCols: BarListColumn<PageRow>[] = [
  { key: "views", label: "Views", value: (r) => r.views },
  { key: "visitors", label: "Visitors", value: (r) => r.visitors },
];

const usageCols: BarListColumn<UsageRow>[] = [
  { key: "count", label: "Uses", value: (r) => r.count },
  { key: "visitors", label: "Visitors", value: (r) => r.visitors },
];

export default function ContentPage() {
  const { range } = useAnalyticsRange();
  const content = useContent(range);
  const d = content.data;

  return (
    <div className="space-y-6">
      <AnalyticsHeader
        title="Content & search"
        description="What students look at, save, click through to and search for, and what they can't find."
      />

      <ReportCard
        title="Top opportunities"
        info="Views and viewers from opportunity_viewed events, saves from saved_opportunities rows created in range, apply clicks from outbound_apply_click events. Ordered by views, then saves, then apply clicks. Top 25."
        bodyClassName="px-0 pb-2"
      >
        <ReportState
          query={{ ...content, data: d?.top_opportunities }}
          skeleton={<div className="px-5 pb-3"><BodySkeleton rows={6} /></div>}
          isEmpty={(rows) => rows.length === 0}
          empty={<div className="px-5 pb-3"><EmptyNote>No opportunity activity in this range. {NOT_YET}</EmptyNote></div>}
        >
          {(rows) => (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-5">Opportunity</TableHead>
                    <TableHead className="hidden md:table-cell">Location</TableHead>
                    <TableHead className="text-right">Views</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Viewers</TableHead>
                    <TableHead className="text-right">Saves</TableHead>
                    <TableHead className="pr-5 text-right">Apply clicks</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((o) => (
                    <TableRow key={o.opp_id}>
                      <TableCell className="max-w-[18rem] pl-5">
                        {o.slug ? (
                          <Link
                            to={`/opportunities/${o.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group inline-flex max-w-full items-center gap-1 text-foreground hover:text-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className="truncate">{o.name ?? "Unknown opportunity"}</span>
                            <ExternalLink className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
                          </Link>
                        ) : (
                          <span className="truncate text-muted-foreground">{o.name ?? "Deleted opportunity"}</span>
                        )}
                        {o.type && <p className="text-xs capitalize text-muted-foreground">{humanize(o.type)}</p>}
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground md:table-cell">
                        {[o.city, o.state].filter(Boolean).join(", ") || "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{fmtInt(o.views)}</TableCell>
                      <TableCell className="hidden text-right tabular-nums text-muted-foreground sm:table-cell">{fmtInt(o.viewers)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtInt(o.saves)}</TableCell>
                      <TableCell className="pr-5 text-right tabular-nums">{fmtInt(o.apply_clicks)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </ReportState>
      </ReportCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <ReportCard title="Top searches" info="opportunity_search events grouped by lower-cased query. Top 25.">
          <ReportState query={{ ...content, data: d?.top_searches }}>
            {(rows) => (
              <BarList
                caption="Top searches"
                rows={rows}
                rowKey={(r) => r.query}
                label={(r) => r.query}
                labelHeader="Query"
                columns={searchCols}
                empty={<EmptyNote>No searches in this range. {NOT_YET}</EmptyNote>}
              />
            )}
          </ReportState>
        </ReportCard>

        <ReportCard
          title="Searches with no results"
          info="Queries where at least one search returned zero results: demand ClinicalHours can't meet yet."
          tone="accent"
          actions={<SearchX className="h-4 w-4 text-brand-soft" aria-hidden="true" />}
        >
          <ReportState query={{ ...content, data: d?.zero_result_searches }}>
            {(rows) => (
              <BarList
                caption="Zero-result searches"
                rows={rows}
                rowKey={(r) => r.query}
                label={(r) => r.query}
                labelHeader="Query"
                columns={zeroCols}
                empty={<EmptyNote>No zero-result searches in this range.</EmptyNote>}
              />
            )}
          </ReportState>
        </ReportCard>

        <ReportCard
          title="Top pages"
          info="Clean page views and distinct visitors by path. /apply/:id and /waitlist/:slug are grouped. Top 30."
          className="lg:col-span-2"
        >
          <ReportState query={{ ...content, data: d?.top_pages }}>
            {(rows) => (
              <BarList
                caption="Top pages"
                rows={rows}
                rowKey={(r) => r.path}
                label={(r) => <span className="font-mono text-xs">{r.path}</span>}
                labelHeader="Path"
                columns={pageCols}
                limit={15}
              />
            )}
          </ReportState>
        </ReportCard>

        <ReportCard title="Filter usage" info="filter_changed events by filter name.">
          <ReportState query={{ ...content, data: d?.filter_usage }}>
            {(rows) => (
              <BarList
                caption="Filter usage"
                rows={rows}
                rowKey={(r) => r.key}
                label={(r) => humanize(r.key)}
                labelHeader="Filter"
                columns={usageCols}
                empty={<EmptyNote>No filter changes recorded in this range.</EmptyNote>}
              />
            )}
          </ReportState>
        </ReportCard>

        <ReportCard title="Tool usage" info="tool_used events by tool (AMCAS, competencies, costs, quiz, map, secondaries).">
          <ReportState query={{ ...content, data: d?.tool_usage }}>
            {(rows) => (
              <BarList
                caption="Tool usage"
                rows={rows}
                rowKey={(r) => r.key}
                label={(r) => humanize(r.key)}
                labelHeader="Tool"
                columns={usageCols}
                empty={<EmptyNote>No tool usage recorded in this range.</EmptyNote>}
              />
            )}
          </ReportState>
        </ReportCard>
      </div>
    </div>
  );
}
