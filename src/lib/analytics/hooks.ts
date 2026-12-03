import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  fetchAcquisition,
  fetchAccountBreakdown,
  fetchDashboardExtras,
  fetchMcpUsage,
  fetchContentEngagement,
  fetchDataHealth,
  fetchGrowthBreakdown,
  fetchGrowthOverview,
  fetchListingHealth,
  fetchProductUsage,
  fetchRetentionCohorts,
  fetchSignupFunnel,
  fetchStudentDetail,
  fetchStudentList,
  fetchStudentOverview,
  fetchTimeseries,
  isBackendMissing,
  type Granularity,
  type StudentListParams,
  type TimeseriesMetric,
} from "./api";
import { KNOWN_DATA_GAPS, type ResolvedRange } from "./timeRanges";

const ROOT = "analytics-v2";

export const analyticsKeys = {
  all: [ROOT] as const,
  health: () => [ROOT, "health"] as const,
  overview: (s: string, u: string) => [ROOT, "overview", s, u] as const,
  series: (m: TimeseriesMetric, s: string, u: string, g: Granularity) => [ROOT, "series", m, s, u, g] as const,
  acquisition: (s: string, u: string) => [ROOT, "acquisition", s, u] as const,
  funnel: (s: string, u: string) => [ROOT, "funnel", s, u] as const,
  content: (s: string, u: string) => [ROOT, "content", s, u] as const,
  students: (p: StudentListParams) => [ROOT, "students", p] as const,
  student: (id: string) => [ROOT, "student", id] as const,
  retention: (w: number) => [ROOT, "retention", w] as const,
  growth: (s: string, u: string) => [ROOT, "growth", s, u] as const,
  usage: (s: string, u: string) => [ROOT, "usage", s, u] as const,
  breakdown: (s: string, u: string) => [ROOT, "breakdown", s, u] as const,
  listings: () => [ROOT, "listings"] as const,
  accounts: () => [ROOT, "accounts"] as const,
  extras: (s: string, u: string) => [ROOT, "extras", s, u] as const,
  mcp: (d: number) => [ROOT, "mcp", d] as const,
};

/** Don't retry when the backend is not migrated or access is denied. */
const retry = (count: number, error: unknown) => {
  if (isBackendMissing(error)) return false;
  if (error && typeof error === "object" && "kind" in error && (error as { kind: string }).kind === "forbidden") return false;
  return count < 1;
};

/**
 * Range-keyed queries use the ISO minute so "now" doesn't refetch on every
 * render: resolveRange() is memoized by the caller, but rounding keeps keys stable.
 */
const keyOf = (d: Date) => d.toISOString().slice(0, 16);

const base = { retry, staleTime: 60_000, refetchOnWindowFocus: false } as const;

export function useDataHealth() {
  return useQuery({ queryKey: analyticsKeys.health(), queryFn: fetchDataHealth, ...base, staleTime: 5 * 60_000 });
}

export function useOverview(r: ResolvedRange) {
  return useQuery({
    queryKey: analyticsKeys.overview(keyOf(r.since), keyOf(r.until)),
    queryFn: () => fetchStudentOverview(r.since, r.until),
    placeholderData: keepPreviousData,
    ...base,
  });
}

export function useTimeseries(metric: TimeseriesMetric, r: ResolvedRange, enabled = true) {
  return useQuery({
    queryKey: analyticsKeys.series(metric, keyOf(r.since), keyOf(r.until), r.granularity),
    queryFn: () => fetchTimeseries(metric, r.since, r.until, r.granularity),
    placeholderData: keepPreviousData,
    enabled,
    ...base,
  });
}

export function useAcquisition(r: ResolvedRange) {
  return useQuery({
    queryKey: analyticsKeys.acquisition(keyOf(r.since), keyOf(r.until)),
    queryFn: () => fetchAcquisition(r.since, r.until),
    placeholderData: keepPreviousData,
    ...base,
  });
}

export function useFunnel(r: ResolvedRange) {
  return useQuery({
    queryKey: analyticsKeys.funnel(keyOf(r.since), keyOf(r.until)),
    queryFn: () => fetchSignupFunnel(r.since, r.until),
    placeholderData: keepPreviousData,
    ...base,
  });
}

export function useContent(r: ResolvedRange) {
  return useQuery({
    queryKey: analyticsKeys.content(keyOf(r.since), keyOf(r.until)),
    queryFn: () => fetchContentEngagement(r.since, r.until),
    placeholderData: keepPreviousData,
    ...base,
  });
}

export function useStudentList(params: StudentListParams) {
  return useQuery({
    queryKey: analyticsKeys.students(params),
    queryFn: () => fetchStudentList(params),
    placeholderData: keepPreviousData,
    ...base,
    staleTime: 30_000,
  });
}

export function useStudentDetail(id: string | undefined) {
  return useQuery({
    queryKey: analyticsKeys.student(id ?? ""),
    queryFn: () => fetchStudentDetail(id as string),
    enabled: Boolean(id),
    ...base,
  });
}

export function useRetention(weeks: number) {
  return useQuery({
    queryKey: analyticsKeys.retention(weeks),
    queryFn: () => fetchRetentionCohorts(weeks),
    placeholderData: keepPreviousData,
    ...base,
  });
}

export function useGrowth(r: ResolvedRange) {
  return useQuery({
    queryKey: analyticsKeys.growth(keyOf(r.since), keyOf(r.until)),
    queryFn: () => fetchGrowthOverview(r.since, r.until),
    placeholderData: keepPreviousData,
    ...base,
  });
}

export function useProductUsage(r: ResolvedRange) {
  return useQuery({
    queryKey: analyticsKeys.usage(keyOf(r.since), keyOf(r.until)),
    queryFn: () => fetchProductUsage(r.since, r.until),
    placeholderData: keepPreviousData,
    ...base,
  });
}

export function useGrowthBreakdown(r: ResolvedRange) {
  return useQuery({
    queryKey: analyticsKeys.breakdown(keyOf(r.since), keyOf(r.until)),
    queryFn: () => fetchGrowthBreakdown(r.since, r.until),
    placeholderData: keepPreviousData,
    ...base,
  });
}

export function useListingHealth() {
  return useQuery({ queryKey: analyticsKeys.listings(), queryFn: fetchListingHealth, ...base, staleTime: 5 * 60_000 });
}

export function useAccountBreakdown() {
  return useQuery({ queryKey: analyticsKeys.accounts(), queryFn: fetchAccountBreakdown, ...base, staleTime: 5 * 60_000 });
}

export function useDashboardExtras(r: ResolvedRange) {
  return useQuery({
    queryKey: analyticsKeys.extras(keyOf(r.since), keyOf(r.until)),
    queryFn: () => fetchDashboardExtras(r.since, r.until),
    placeholderData: keepPreviousData,
    ...base,
  });
}

/** Super admin only; the query errors with kind "forbidden" for other admins. */
export function useMcpUsage(days = 30) {
  return useQuery({ queryKey: analyticsKeys.mcp(days), queryFn: () => fetchMcpUsage(days), ...base, staleTime: 5 * 60_000 });
}

/** Zero-clean-event day ranges from get_data_health plus the documented outage. */
export function useChartGaps(): { start: string; end: string }[] {
  const { data } = useDataHealth();
  return useMemo(() => {
    const list = [...KNOWN_DATA_GAPS.map((g) => ({ start: g.start, end: g.end })), ...(data?.zero_day_ranges ?? [])];
    const seen = new Set<string>();
    return list.filter((g) => {
      const k = `${g.start}|${g.end}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [data]);
}
