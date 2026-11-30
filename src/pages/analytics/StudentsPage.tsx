import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowDown, ChevronLeft, ChevronRight, Crown, Download, Loader2, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { AnalyticsHeader } from "@/components/analytics/AnalyticsHeader";
import { ReportCard, ReportError } from "@/components/analytics/ReportCard";
import { InfoTip } from "@/components/analytics/InfoTip";
import { EmptyState } from "@/components/layout/EmptyState";
import { TableSkeleton } from "@/components/layout/Skeletons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  analyticsErrorMessage,
  fetchAllStudents,
  type StudentListRow,
  type StudentSegment,
  type StudentSort,
} from "@/lib/analytics/api";
import { SEGMENT_INFO } from "@/lib/analytics/definitions";
import { exportToCsv } from "@/lib/analytics/exportCsv";
import { fmtDate, fmtInt, fmtNumber, fmtRelative } from "@/lib/analytics/format";
import { useStudentList } from "@/lib/analytics/hooks";

const PAGE_SIZE = 50;

const SEGMENTS: (StudentSegment | "all")[] = ["all", "new", "active", "cooling", "dormant", "never"];

const SORTS: { value: StudentSort; label: string }[] = [
  { value: "last_seen", label: "Last seen" },
  { value: "joined", label: "Joined" },
  { value: "name", label: "Name (A–Z)" },
  { value: "sessions", label: "Sessions (30d)" },
  { value: "saves", label: "Saves" },
  { value: "apply_clicks", label: "Apply clicks" },
  { value: "hours", label: "Hours logged" },
  { value: "applications", label: "Applications" },
];

const SEGMENT_VARIANT: Record<StudentSegment, "soft" | "success" | "warning" | "secondary" | "outline"> = {
  new: "soft",
  active: "success",
  cooling: "warning",
  dormant: "secondary",
  never: "outline",
};

export function SegmentBadge({ segment }: { segment: StudentSegment }) {
  return (
    <Badge variant={SEGMENT_VARIANT[segment] ?? "outline"} className="whitespace-nowrap font-normal">
      {SEGMENT_INFO[segment]?.label ?? segment}
    </Badge>
  );
}

const CSV_COLUMNS: { key: keyof StudentListRow; label: string }[] = [
  { key: "user_id", label: "User ID" },
  { key: "full_name", label: "Name" },
  { key: "email", label: "Email" },
  { key: "university", label: "University" },
  { key: "graduation_year", label: "Graduation year" },
  { key: "state", label: "State" },
  { key: "joined_at", label: "Joined" },
  { key: "last_seen_at", label: "Last seen" },
  { key: "segment", label: "Segment" },
  { key: "sessions_30d", label: "Sessions (30d)" },
  { key: "saves", label: "Saves" },
  { key: "apply_clicks", label: "Outbound apply clicks" },
  { key: "hours_logged", label: "Hours logged" },
  { key: "applications", label: "Applications" },
  { key: "is_premium", label: "Premium" },
];

function SortHeader({
  label,
  sort,
  current,
  onSort,
  className,
}: {
  label: string;
  sort: StudentSort;
  current: StudentSort;
  onSort: (s: StudentSort) => void;
  className?: string;
}) {
  const active = sort === current;
  return (
    <TableHead className={className} aria-sort={active ? (sort === "name" ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={() => onSort(sort)}
        className={cn(
          "inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active && "text-foreground",
        )}
      >
        {label}
        {active && <ArrowDown className={cn("h-3 w-3", sort === "name" && "rotate-180")} aria-hidden="true" />}
      </button>
    </TableHead>
  );
}

export default function StudentsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const segment = (SEGMENTS.includes(params.get("segment") as StudentSegment) ? params.get("segment") : "all") as
    | StudentSegment
    | "all";
  const sort = (SORTS.some((s) => s.value === params.get("sort")) ? params.get("sort") : "last_seen") as StudentSort;
  const page = Math.max(0, Number(params.get("page") ?? 0) || 0);

  const [searchInput, setSearchInput] = useState(q);
  const [exporting, setExporting] = useState<{ loaded: number; total: number } | null>(null);

  const update = (patch: Record<string, string | null>, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "" || (k === "segment" && v === "all") || (k === "sort" && v === "last_seen")) next.delete(k);
      else next.set(k, v);
    }
    if (resetPage) next.delete("page");
    setParams(next, { replace: true });
  };

  // Debounced search -> URL
  useEffect(() => {
    if (searchInput === q) return;
    const id = window.setTimeout(() => update({ q: searchInput.trim() || null }), 300);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const listParams = useMemo(
    () => ({ search: q, segment, sort, limit: PAGE_SIZE, offset: page * PAGE_SIZE }),
    [q, segment, sort, page],
  );
  const list = useStudentList(listParams);
  const total = list.data?.total ?? 0;
  const rows = list.data?.rows ?? [];
  const from = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const to = Math.min(total, (page + 1) * PAGE_SIZE);
  const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1);

  const handleExport = async () => {
    setExporting({ loaded: 0, total });
    try {
      const all = await fetchAllStudents({ search: q, segment, sort }, (loaded, t) => setExporting({ loaded, total: t }));
      if (all.length === 0) {
        toast.info("No students match these filters.");
        return;
      }
      const stamp = new Date().toISOString().slice(0, 10);
      exportToCsv(all, CSV_COLUMNS, `clinicalhours-students-${segment}-${stamp}.csv`);
      toast.success(`Exported ${fmtInt(all.length)} students`);
    } catch (e) {
      toast.error(`Export failed: ${analyticsErrorMessage(e)}`);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      <AnalyticsHeader
        title="Students"
        range={false}
        description="Every student account (internal and test accounts excluded), paged on the server."
        actions={
          <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={handleExport} disabled={!!exporting || total === 0}>
            {exporting ? (
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            {exporting ? `Exporting ${fmtInt(exporting.loaded)}/${fmtInt(exporting.total)}` : "Export CSV"}
          </Button>
        }
      />

      <ReportCard
        title={list.data ? `${fmtInt(total)} students` : "Students"}
        info={
          <>
            Last seen = the later of the last sign-in and the last clean event. Sessions are distinct clean sessions in the last 30
            days. Apply clicks are outbound clicks to an opportunity&apos;s site. Segments:{" "}
            {Object.values(SEGMENT_INFO)
              .map((s) => `${s.label}: ${s.description.toLowerCase()}`)
              .join(" ")}
          </>
        }
        bodyClassName="px-0 pb-0"
      >
        <div className="flex flex-col gap-2 px-5 pb-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, email or university"
              aria-label="Search students"
              className="pl-9"
            />
          </div>
          <div className="flex gap-2">
            <Select value={segment} onValueChange={(v) => update({ segment: v })}>
              <SelectTrigger className="w-full sm:w-[10.5rem]" aria-label="Segment">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SEGMENTS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s === "all" ? "All segments" : SEGMENT_INFO[s].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={(v) => update({ sort: v })}>
              <SelectTrigger className="w-full sm:w-[11rem]" aria-label="Sort by">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORTS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    Sort: {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {list.isLoading && !list.data ? (
          <div className="px-5 pb-5">
            <TableSkeleton rows={8} cols={6} />
          </div>
        ) : list.isError && !list.data ? (
          <div className="px-5 pb-5">
            <ReportError error={list.error} onRetry={() => list.refetch()} />
          </div>
        ) : rows.length === 0 ? (
          <div className="px-5 pb-5">
            <EmptyState
              icon={Users}
              size="sm"
              title="No students match"
              description="Try a different search or segment."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchInput("");
                    update({ q: null, segment: "all" });
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          </div>
        ) : (
          <div className={cn("overflow-x-auto border-t border-border transition-opacity", list.isFetching && "opacity-70")}>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <SortHeader label="Student" sort="name" current={sort} onSort={(s) => update({ sort: s })} className="pl-5" />
                  <TableHead className="hidden lg:table-cell">University</TableHead>
                  <SortHeader label="Joined" sort="joined" current={sort} onSort={(s) => update({ sort: s })} className="hidden md:table-cell" />
                  <SortHeader label="Last seen" sort="last_seen" current={sort} onSort={(s) => update({ sort: s })} />
                  <SortHeader label="Sessions" sort="sessions" current={sort} onSort={(s) => update({ sort: s })} className="hidden text-right sm:table-cell" />
                  <SortHeader label="Saves" sort="saves" current={sort} onSort={(s) => update({ sort: s })} className="text-right" />
                  <SortHeader label="Apply" sort="apply_clicks" current={sort} onSort={(s) => update({ sort: s })} className="hidden text-right md:table-cell" />
                  <SortHeader label="Hours" sort="hours" current={sort} onSort={(s) => update({ sort: s })} className="hidden text-right md:table-cell" />
                  <SortHeader label="Apps" sort="applications" current={sort} onSort={(s) => update({ sort: s })} className="hidden text-right lg:table-cell" />
                  <TableHead className="pr-5">
                    <span className="inline-flex items-center gap-1">
                      Segment
                      <InfoTip label="Segment definitions">
                        {Object.values(SEGMENT_INFO).map((s) => (
                          <span key={s.label} className="block">
                            <strong className="font-medium">{s.label}:</strong> {s.description}
                          </span>
                        ))}
                      </InfoTip>
                    </span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow
                    key={r.user_id}
                    className="cursor-pointer"
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest("a,button")) return;
                      navigate(`/analytics/students/${r.user_id}`);
                    }}
                  >
                    <TableCell className="max-w-[16rem] pl-5">
                      <Link
                        to={`/analytics/students/${r.user_id}`}
                        className="flex items-center gap-1.5 font-medium text-foreground hover:text-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="truncate">{r.full_name || "Unnamed student"}</span>
                        {r.is_premium && <Crown className="h-3.5 w-3.5 shrink-0 text-premium" aria-label="Premium" />}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">{r.email ?? "—"}</p>
                    </TableCell>
                    <TableCell className="hidden max-w-[14rem] lg:table-cell">
                      <p className="truncate text-sm">{r.university ?? "—"}</p>
                      <p className="text-xs text-muted-foreground">
                        {[r.graduation_year ? `Class of ${r.graduation_year}` : null, r.state].filter(Boolean).join(" · ") || "—"}
                      </p>
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{fmtDate(r.joined_at)}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground" title={r.last_seen_at ?? undefined}>
                      {fmtRelative(r.last_seen_at)}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{fmtInt(r.sessions_30d)}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmtInt(r.saves)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">{fmtInt(r.apply_clicks)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">{fmtNumber(r.hours_logged)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums lg:table-cell">{fmtInt(r.applications)}</TableCell>
                    <TableCell className="pr-5">
                      <SegmentBadge segment={r.segment} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {total > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 text-sm">
            <p className="tabular-nums text-muted-foreground">
              {fmtInt(from)}–{fmtInt(to)} of {fmtInt(total)}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0}
                onClick={() => update({ page: page - 1 > 0 ? String(page - 1) : null }, false)}
                aria-label="Previous page"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= lastPage}
                onClick={() => update({ page: String(page + 1) }, false)}
                aria-label="Next page"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </ReportCard>
    </div>
  );
}
