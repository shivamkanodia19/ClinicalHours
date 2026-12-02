import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { localDate, pendingShifts, type PendingShift } from "@/lib/pendingShifts";
import { fetchRecentEntries, fetchSchedules, fetchSkips, type ShiftSchedule } from "@/lib/shiftSchedules";

export interface ShiftsState {
  /** Signed in and the shift tables exist. False while loading, for guests, or before the migration is applied. */
  available: boolean;
  loading: boolean;
  schedules: ShiftSchedule[];
  pending: PendingShift[];
  refresh: () => Promise<void>;
}

/** Schedules, skips and recent entries for the signed-in student, with the pending shifts worked out from them. */
export function useShifts(): ShiftsState {
  const { user, isGuest } = useAuth();
  const qc = useQueryClient();
  const uid = !isGuest && user ? user.id : undefined;
  const today = localDate();

  const schedulesQ = useQuery({
    queryKey: ["shifts", "schedules", uid],
    enabled: !!uid,
    staleTime: 30_000,
    retry: 1,
    queryFn: () => fetchSchedules(uid!),
  });
  const schedules = schedulesQ.data ?? null;
  const ids = useMemo(() => (schedules ?? []).map((s) => s.id).join(","), [schedules]);

  const skipsQ = useQuery({
    queryKey: ["shifts", "skips", uid, ids],
    enabled: !!uid && !!schedules && schedules.length > 0,
    staleTime: 30_000,
    queryFn: () => fetchSkips(ids.split(",")),
  });
  const entriesQ = useQuery({
    queryKey: ["shifts", "entries", uid, today],
    enabled: !!uid && !!schedules && schedules.length > 0,
    staleTime: 30_000,
    queryFn: () => fetchRecentEntries(uid!, today),
  });

  const ready = !!schedules && (schedules.length === 0 || (!!skipsQ.data && !!entriesQ.data));
  const pending = useMemo(() => {
    if (!schedules || !ready || schedules.length === 0) return [];
    const now = new Date();
    return pendingShifts(schedules, entriesQ.data ?? [], today, skipsQ.data ?? [], now.getHours() * 60 + now.getMinutes());
  }, [schedules, ready, entriesQ.data, skipsQ.data, today]);

  return {
    available: !!uid && schedules !== null && !schedulesQ.isError,
    loading: !!uid && (schedulesQ.isLoading || (!!schedules && schedules.length > 0 && !ready && !skipsQ.isError && !entriesQ.isError)),
    schedules: schedules ?? [],
    pending,
    refresh: async () => {
      await qc.invalidateQueries({ queryKey: ["shifts"] });
    },
  };
}
