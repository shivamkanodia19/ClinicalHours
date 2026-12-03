import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Crown, Download, Loader2, MessageSquare, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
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
import { analyticsErrorMessage, type StudentSegment } from "@/lib/analytics/api";
import { fetchAllStudents360, fetchStudentListWithFallback, type StudentList360Params, type StudentRow360 } from "@/lib/analytics/student360";
import { pathLabel } from "@/lib/analytics/student360Logic";
import { SEGMENT_INFO } from "@/lib/analytics/definitions";
import { exportToCsv } from "@/lib/analytics/exportCsv";
import { fmtDate, fmtInt, fmtNumber, fmtRelative } from "@/lib/analytics/format";
import { centralDayOf, centralStamp } from "@/lib/analytics/centralTime";
import { HEARD_OPTIONS, heardShortLabel } from "@/lib/heardAbout";
import { PATH_CHOICES } from "@/lib/path";

const PAGE_SIZE = 50;
const SEGMENTS: (StudentSegment | "all")[] = ["all", "new", "active", "cooling", "dormant", "never"];
const SORTS = ["last_active", "joined", "name", "school", "city", "path", "heard", "sessions", "saves", "hours", "feedback"] as const;
type Sort = (typeof SORTS)[number];
/** Columns that read best A to Z first. */
const ASC_FIRST = new Set<Sort>(["name", "school", "city", "path", "heard"]);

const SEGMENT_VARIANT: Record<StudentSegment, "soft" | "success" | "warning" | "secondary" | "outline"> = {
  new: "soft", active: "success", cooling: "warning", dormant: "secondary", never: "outline",
};

export function SegmentBadge({ segment }: { segment: StudentSegment }) {
  return (
    <Badge variant={SEGMENT_VARIANT[segment] ?? "outline"} className="whitespace-nowrap font-normal">
      {SEGMENT_INFO[segment]?.label ?? segment}
    </Badge>
  );
}

const heardCell = (r: StudentRow360) => (r.heard_key === "none" ? null : heardShortLabel(r.heard_key));

const CSV_COLUMNS: { key: keyof StudentRow360 | "heard_label" | "path_label"; label: string }[] = [
  { key: "user_id", label: "User ID" },
  { key: "full_name", label: "Name" },
  { key: "email", label: "Email" },
  { key: "university", label: "School" },
  { key: "graduation_year", label: "Graduation year" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "path_label", label: "Path" },
  { key: "heard_label", label: "Heard about us" },
  { key: "heard_detail", label: "Heard about us (detail)" },
  { key: "joined_at", label: "Joined (CT)" },
  { key: "last_active_at", label: "Last active (CT)" },
  { key: "sessions", label: "Sessions" },
  { key: "saves", label: "Saved places" },
  { key: "hours_logged", label: "Hours logged" },
  { key: "feedback_count", label: "Feedback notes" },
  { key: "segment", label: "Segment" },
  { key: "is_premium", label: "Premium" },
  { key: "is_internal", label: "Internal / test" },
];

function SortHeader({ label, sort, current, desc, onSort, className }: { label: string; sort: Sort; current: Sort; desc: boolean; onSort: (s: Sort) => void; className?: string }) {
  const active = sort === current;
  const Arrow = desc ? ArrowDown : ArrowUp;
  return (
    <TableHead className={className} aria-sort={active ? (desc ? "descending" : "ascending") : "none"}>
      <button
        type="button"
        onClick={() => onSort(sort)}
        className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", active && "text-foreground")}
      >
        {label}
        {active && <Arrow className="h-3 w-3" aria-hidden="true" />}
      </button>
    </TableHead>
  );
}

export default function StudentsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const segment = SEGMENTS.includes(params.get("segment") as StudentSegment) ? (params.get("segment") as StudentSegment | "all") : "all";
  const sort = (SORTS.includes(params.get("sort") as Sort) ? params.get("sort") : "last_active") as Sort;
  const dirParam = params.get("dir");
  const desc = dirParam ? dirParam === "desc" : !ASC_FIRST.has(sort);
  const heard = params.get("heard") ?? "all";
  const path = params.get("path") ?? "all";
  const fb = params.get("fb") ?? "all";
  const includeInternal = params.get("internal") === "1";
  const page = Math.max(0, Number(params.get("page") ?? 0) || 0);

  const [searchInput, setSearchInput] = useState(q);
  const [exporting, setExporting] = useState(false);

  const update = (patch: Record<string, string | null>, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "" || v === "all") next.delete(k);
      else next.set(k, v);
    }
    if (resetPage) next.delete("page");
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if (searchInput === q) return;
    const id = window.setTimeout(() => update({ q: searchInput.trim() || null }), 300);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const filters = useMemo<Omit<StudentList360Params, "limit" | "offset">>(
    () => ({ search: q, segment, sort, desc, heard, path, hasFeedback: fb === "yes" ? true : fb === "no" ? false : null, includeInternal }),
    [q, segment, sort, desc, heard, path, fb, includeInternal],
  );
  const list = useQuery({
    queryKey: ["admin-student-list", filters, page],
    queryFn: () => fetchStudentListWithFallback({ ...filters, limit: PAGE_SIZE, offset: page * PAGE_SIZE }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: false,
  });
  const total = list.data?.total ?? 0;
  const rows = list.data?.rows ?? [];
  const degraded = list.data?.degraded ?? false;
  const from = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const to = Math.min(total, (page + 1) * PAGE_SIZE);
  const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1);

  const onSort = (s: Sort) => {
    if (s === sort) update({ dir: desc ? "asc" : "desc" });
    else update({ sort: s === "last_active" ? null : s, dir: null });
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const all = await fetchAllStudents360(filters);
      if (all.length === 0) {
        toast.info("No students match these filters.");
        return;
      }
      exportToCsv(
        all.map((r) => ({ ...r, path_label: pathLabel(r.path), heard_label: heardCell(r), joined_at: centralStamp(r.joined_at), last_active_at: centralStamp(r.last_active_at) })),
        CSV_COLUMNS as { key: never; label: string }[],
        `clinicalhours-students-${centralDayOf(new Date())}.csv`,
      );
      toast.success(`Exported ${fmtInt(all.length)} students`);
    } catch (e) {
      toast.error(`Export failed: ${analyticsErrorMessage(e)}`);
    } finally {
      setExporting(false);
    }
  };

  const clearAll = () => {
    setSearchInput("");
    setParams(new URLSearchParams(), { replace: true });
  };

  return (
    <div className="space-y-6">
      <AnalyticsHeader
        title="Students"
        range={false}
        description="Students only, paged on the server: admins, staff and test accounts are left out unless you switch them on. Click a row for the full profile."
        actions={
          <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={handleExport} disabled={exporting || total === 0}>
            {exporting ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
            {exporting ? "Exporting…" : "Export CSV"}
          </Button>
        }
      />
      {degraded && (
        <div role="status" className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-muted-foreground">
          Basic list. The student 360 database update (migration 20261217000100) is not applied yet, so the school, city, path, heard-about, feedback columns and their filters are unavailable.
        </div>
      )}

      <ReportCard
        title={list.data ? `${fmtInt(total)} ${includeInternal ? "accounts (including test and staff)" : "students (excludes staff, admins, test)"}` : "Students"}
        info={
          <>
            Last active = the later of the last sign-in and the last tracked event. Sessions are distinct tracked sessions, all time. Test and staff accounts are hidden unless you switch them on. Segments:{" "}
            {Object.values(SEGMENT_INFO).map((s) => `${s.label}: ${s.description.toLowerCase()}`).join(" ")}
          </>
        }
        bodyClassName="px-0 pb-0"
      >
        <div className="flex flex-col gap-2 px-5 pb-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input type="search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search name, email, school or city" aria-label="Search students" className="pl-9" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={segment} onValueChange={(v) => update({ segment: v })}>
              <SelectTrigger className="w-[9.5rem]" aria-label="Segment"><SelectValue /></SelectTrigger>
              <SelectContent>
                {SEGMENTS.map((s) => <SelectItem key={s} value={s}>{s === "all" ? "All segments" : SEGMENT_INFO[s].label}</SelectItem>)}
              </SelectContent>
            </Select>
            {!degraded && (
              <>
                <Select value={heard} onValueChange={(v) => update({ heard: v })}>
                  <SelectTrigger className="w-[11rem]" aria-label="How they heard about us"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Heard about us: any</SelectItem>
                    {HEARD_OPTIONS.map((o) => <SelectItem key={o.key} value={o.key}>{heardShortLabel(o.key)}</SelectItem>)}
                    <SelectItem value="none">Didn&apos;t answer</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={path} onValueChange={(v) => update({ path: v })}>
                  <SelectTrigger className="w-[9.5rem]" aria-label="Path"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any path</SelectItem>
                    {PATH_CHOICES.map((c) => <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>)}
                    <SelectItem value="none">No path set</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={fb} onValueChange={(v) => update({ fb: v })}>
                  <SelectTrigger className="w-[10.5rem]" aria-label="Feedback"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Feedback: any</SelectItem>
                    <SelectItem value="yes">Sent feedback</SelectItem>
                    <SelectItem value="no">No feedback</SelectItem>
                  </SelectContent>
                </Select>
                <Button type="button" size="sm" variant={includeInternal ? "default" : "outline"} aria-pressed={includeInternal} className="h-10" onClick={() => update({ internal: includeInternal ? null : "1" })}>
                  Show test accounts
                </Button>
              </>
            )}
          </div>
        </div>

        {list.isLoading && !list.data ? (
          <div className="px-5 pb-5"><TableSkeleton rows={8} cols={6} /></div>
        ) : list.isError && !list.data ? (
          <div className="px-5 pb-5"><ReportError error={list.error} onRetry={() => list.refetch()} /></div>
        ) : rows.length === 0 ? (
          <div className="px-5 pb-5">
            <EmptyState icon={Users} size="sm" title="No students match" description="Try a different search or filter." action={<Button variant="outline" size="sm" onClick={clearAll}>Clear filters</Button>} />
          </div>
        ) : (
          <div className={cn("overflow-x-auto border-t border-border transition-opacity", list.isFetching && "opacity-70")}>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <SortHeader label="Student" sort="name" current={sort} desc={desc} onSort={onSort} className="pl-5" />
                  <SortHeader label="School" sort="school" current={sort} desc={desc} onSort={onSort} className="hidden lg:table-cell" />
                  {!degraded && <SortHeader label="City" sort="city" current={sort} desc={desc} onSort={onSort} className="hidden xl:table-cell" />}
                  {!degraded && <SortHeader label="Path" sort="path" current={sort} desc={desc} onSort={onSort} className="hidden xl:table-cell" />}
                  {!degraded && <SortHeader label="Heard via" sort="heard" current={sort} desc={desc} onSort={onSort} className="hidden xl:table-cell" />}
                  <SortHeader label="Last active" sort="last_active" current={sort} desc={desc} onSort={onSort} />
                  <SortHeader label="Sessions" sort="sessions" current={sort} desc={desc} onSort={onSort} className="hidden text-right sm:table-cell" />
                  <SortHeader label="Saved" sort="saves" current={sort} desc={desc} onSort={onSort} className="text-right" />
                  <SortHeader label="Hours" sort="hours" current={sort} desc={desc} onSort={onSort} className="hidden text-right md:table-cell" />
                  {!degraded && <SortHeader label="Feedback" sort="feedback" current={sort} desc={desc} onSort={onSort} className="hidden text-right md:table-cell" />}
                  <TableHead className="pr-5">
                    <span className="inline-flex items-center gap-1">
                      Segment
                      <InfoTip label="Segment definitions">
                        {Object.values(SEGMENT_INFO).map((s) => (
                          <span key={s.label} className="block"><strong className="font-medium">{s.label}:</strong> {s.description}</span>
                        ))}
                      </InfoTip>
                    </span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.user_id} className="cursor-pointer" onClick={() => navigate(`/analytics/students/${r.user_id}`)}>
                    <TableCell className="max-w-[16rem] pl-5">
                      <Link
                        to={`/analytics/students/${r.user_id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1.5 font-medium text-foreground hover:text-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="truncate">{r.full_name || "Unnamed student"}</span>
                        {r.is_premium && <Crown className="h-3.5 w-3.5 shrink-0 text-premium" aria-label="Premium" />}
                        {r.is_internal && <Badge variant="warning" className="px-1.5 py-0 text-[10px] font-normal">Test</Badge>}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">{r.email ?? "—"}</p>
                    </TableCell>
                    <TableCell className="hidden max-w-[13rem] lg:table-cell">
                      <p className="truncate text-sm">{r.university ?? "—"}</p>
                      <p className="text-xs text-muted-foreground">{r.graduation_year ? `Class of ${r.graduation_year}` : ""}</p>
                    </TableCell>
                    {!degraded && <TableCell className="hidden whitespace-nowrap xl:table-cell">{[r.city, r.state].filter(Boolean).join(", ") || "—"}</TableCell>}
                    {!degraded && <TableCell className="hidden whitespace-nowrap xl:table-cell">{pathLabel(r.path) ?? "—"}</TableCell>}
                    {!degraded && (
                      <TableCell className="hidden max-w-[10rem] xl:table-cell" title={r.heard_detail ?? undefined}>
                        <span className="block truncate">{heardCell(r) ?? "—"}</span>
                      </TableCell>
                    )}
                    <TableCell className="whitespace-nowrap text-muted-foreground" title={r.last_active_at ? fmtDate(r.last_active_at) : undefined}>{fmtRelative(r.last_active_at)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{fmtInt(r.sessions)}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmtInt(r.saves)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">{fmtNumber(r.hours_logged)}</TableCell>
                    {!degraded && (
                      <TableCell className="hidden text-right tabular-nums md:table-cell">
                        {r.feedback_count > 0 ? <span className="inline-flex items-center gap-1"><MessageSquare className="h-3 w-3 text-brand-soft" aria-hidden="true" />{r.feedback_count}</span> : <span className="text-muted-foreground">0</span>}
                      </TableCell>
                    )}
                    <TableCell className="pr-5"><SegmentBadge segment={r.segment as StudentSegment} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {total > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 text-sm">
            <p className="tabular-nums text-muted-foreground">{fmtInt(from)}–{fmtInt(to)} of {fmtInt(total)}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => update({ page: page - 1 > 0 ? String(page - 1) : null }, false)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" aria-hidden="true" /></Button>
              <Button variant="outline" size="sm" disabled={page >= lastPage} onClick={() => update({ page: String(page + 1) }, false)} aria-label="Next page"><ChevronRight className="h-4 w-4" aria-hidden="true" /></Button>
            </div>
          </div>
        )}
      </ReportCard>
    </div>
  );
}
