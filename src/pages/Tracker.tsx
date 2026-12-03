import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Download, Search } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/layout/EmptyState";
import { TableSkeleton } from "@/components/layout/Skeletons";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TrackerGrid } from "@/components/tracker/TrackerGrid";
import { DirectoryStatusProvider } from "@/components/tracker/DirectoryStatus";
import { TrackerCards } from "@/components/tracker/TrackerCards";
import { AddFromClinicalHours } from "@/components/tracker/AddFromClinicalHours";
import { ImportButton } from "@/components/tracker/ImportDialog";
import { LegacyApplications } from "@/components/tracker/LegacyApplications";
import { useTrackerActions, useTrackerRows } from "@/components/tracker/useTrackerData";
import { rowsToCsv } from "@/lib/tracker/csv";
import {
  statusBreakdown,
  TRACKER_STATUSES,
  filterRows,
  formatShortDate,
  nextDeadline,
  sortRows,
  toISODate,
  type SortColumn,
  type SortDir,
  type TrackerStatus,
} from "@/lib/tracker/rows";
import { trackFeature } from "@/lib/tracking";

function useIsNarrow() {
  const query = "(max-width: 639px)";
  const [narrow, setNarrow] = useState(() => (typeof window !== "undefined" ? window.matchMedia(query).matches : false));
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return narrow;
}

export default function Tracker() {
  const { rows, signedIn, isLoading, isError, refreshFailed, refetch } = useTrackerRows();
  const actions = useTrackerActions();
  const narrow = useIsNarrow();
  const [searchParams] = useSearchParams();
  // /tracker?q=<name> (from the dashboard's "Coming up") opens with that place searched.
  const [query, setQuery] = useState(() => (searchParams.get("q") ?? "").slice(0, 200));
  // Long trackers hide finished rows by default; the student can always show them.
  const [showDoneChoice, setShowDoneChoice] = useState<boolean | null>(null);
  const [status, setStatus] = useState<TrackerStatus | "all">("all");
  const [sort, setSort] = useState<SortColumn | null>(null);
  const [dir, setDir] = useState<SortDir>("asc");
  const today = toISODate(new Date());

  useEffect(() => {
    if (signedIn) trackFeature("tracker", "viewed");
  }, [signedIn]);

  const hideDone = showDoneChoice === null ? rows.length > 15 : !showDoneChoice;
  const doneCount = useMemo(() => rows.filter((r) => r.status === "Archived" || r.status === "Rejected").length, [rows]);
  const visible = useMemo(() => {
    let filtered = filterRows(rows, { status, query });
    // An explicit status filter always wins over the hide toggle.
    if (hideDone && status === "all") filtered = filtered.filter((r) => r.status !== "Archived" && r.status !== "Rejected");
    return sort ? sortRows(filtered, sort, dir) : filtered;
  }, [rows, status, query, sort, dir, hideDone]);

  const breakdown = useMemo(() => statusBreakdown(rows), [rows]);
  const next = useMemo(() => nextDeadline(rows, today), [rows, today]);
  const existingOppIds = useMemo(() => new Set(rows.map((r) => r.opportunityId).filter((x): x is string => !!x)), [rows]);

  const onSort = (c: SortColumn) => {
    if (sort === c) setDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(c);
      setDir("asc");
    }
  };

  const exportCsv = (list: typeof visible = visible) => {
    const blob = new Blob([rowsToCsv(list)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `clinicalhours-tracker-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    trackFeature("tracker", "csv_export", { count: list.length });
  };

  const gridActions = { updateCell: actions.updateCell, deleteRow: actions.deleteRow, addCustom: actions.addCustom, convertTypedHours: actions.convertTypedHours };

  const directorySlugs = useMemo(() => rows.map((r) => (r.kind === "clinicalhours" ? r.slug : null)), [rows]);

  return (
    <DirectoryStatusProvider slugs={directorySlugs}>
      <PageShell>
        <SEO title="Application tracker" path="/tracker" noindex />
        <PageHeader title="Your applications" size="app" className="mb-3 md:mb-4" />

        {!signedIn ? (
          <EmptyState
            variant="plain"
            size="sm"
            title="Sign in to keep your application tracker"
            description="Save sites, add your own clinics and track deadlines and follow-ups."
            action={
              <Button asChild size="sm">
                <Link to="/auth?redirect=/tracker">Sign in</Link>
              </Button>
            }
          />
        ) : isLoading ? (
          <TableSkeleton />
        ) : isError ? (
          <EmptyState
            variant="plain"
            size="sm"
            title="Couldn't load your tracker"
            action={
              <Button size="sm" variant="secondary" onClick={() => void refetch()}>
                Try again
              </Button>
            }
          />
        ) : (
          <>
            {refreshFailed && (
              <p role="status" className="mb-2 text-ui text-muted-foreground">
                Couldn't refresh your tracker.{" "}
                <button type="button" className="link font-medium" onClick={() => void refetch()}>
                  Try again
                </button>
              </p>
            )}
            <p className="mb-2 overflow-x-auto whitespace-nowrap text-ui text-muted-foreground" aria-label="Summary">
              <span className="font-medium text-foreground tabular-nums">{rows.length}</span> {rows.length === 1 ? "site" : "sites"}
              {breakdown.map(({ status: st, count }) => (
                <span key={st}>
                  {" · "}
                  <span className="tabular-nums">{count}</span> {st}
                </span>
              ))}
              {next && (
                <span>
                  {" · "}Next deadline: <span className="text-foreground">{next.row.name}</span>, {formatShortDate(next.date)}
                </span>
              )}
            </p>

            <div className="mb-2 flex flex-wrap items-center gap-2">
              <div className="relative min-w-[10rem] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search your tracker" className="h-8 pl-7" />
              </div>
              <Select value={status} onValueChange={(v) => setStatus(v as TrackerStatus | "all")}>
                <SelectTrigger className="h-8 w-[9.5rem]" aria-label="Filter by status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  {TRACKER_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="ml-auto flex flex-wrap items-center gap-1">
                <AddFromClinicalHours existingOpportunityIds={existingOppIds} onAdd={actions.addSaved} />
                <ImportButton onImport={actions.importRows} existingNames={rows.map((r) => r.name)} />
                <Button size="sm" variant="ghost" onClick={() => exportCsv()} disabled={visible.length === 0}>
                  <Download className="mr-1 h-3.5 w-3.5" aria-hidden />
                  Export CSV ({visible.length} shown)
                </Button>
                {visible.length !== rows.length && (
                  <Button size="sm" variant="ghost" onClick={() => exportCsv(rows)}>
                    Export all {rows.length}
                  </Button>
                )}
              </div>
            </div>

            {doneCount > 0 && (
              <p className="mb-2 text-ui text-muted-foreground">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={hideDone}
                    onChange={(e) => setShowDoneChoice(!e.target.checked)}
                    className="h-3.5 w-3.5"
                  />
                  Hide archived and rejected ({doneCount})
                </label>
              </p>
            )}

            {rows.length > 0 && visible.length === 0 && (
              <p className="mb-2 text-ui text-muted-foreground">
                No rows match.{" "}
                <button type="button" className="link" onClick={() => { setQuery(""); setStatus("all"); }}>
                  Clear filters
                </button>
              </p>
            )}

            {narrow ? (
              <TrackerCards rows={visible} actions={gridActions} today={today} />
            ) : (
              <TrackerGrid rows={visible} sort={sort} dir={dir} onSort={onSort} actions={gridActions} today={today} />
            )}

            <LegacyApplications />
          </>
        )}
      </PageShell>
    </DirectoryStatusProvider>
  );
}
