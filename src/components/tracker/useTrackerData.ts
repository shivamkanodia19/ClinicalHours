import { useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast as sonnerToast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { trackFeature } from "@/lib/tracking";
import { addDaysISO, formatShortDate, mergeRows, toISODate, type CustomInput, type SavedInput, type TrackerRow } from "@/lib/tracker/rows";
import { logHoursHref, statusFollowUp, typedHoursEntry, untrackedTypedHours } from "@/lib/tracker/nextStep";
import { insertableRow, isBareCustomRow, isBareSavedRow, offerUndo } from "@/lib/undoRemove";
import { toDbPatch, type EditableField } from "@/lib/tracker/patch";
import type { ImportRow } from "@/lib/tracker/csv";
import { hoursBySite, type HoursEntryLike } from "@/lib/hoursMatching";
import { hoursPhrase } from "@/components/dashboard/goals";
import type { HourLogLike } from "@/components/dashboard/dashboardValue";
import { displayName } from "@/components/opportunities/opportunityUtils";
import { scheduleHref, shiftFeatureAvailable } from "@/lib/shiftSchedules";

interface TrackerData {
  saved: SavedInput[];
  custom: CustomInput[];
  /** Every logged shift: hours are tied to a site by opportunity_id or, for free text, by normalized name. */
  entries: HoursEntryLike[];
}

const SAVED_SELECT =
  "id, opportunity_id, status, notes, deadline, reminder_date, applied_on, contact_name, contact_email, role_title, created_at, opportunities (id, name, slug, type, location, website)";

export const trackerKey = (userId: string | undefined) => ["tracker", userId] as const;

/** Read-only rows for the grid and the dashboard widget. Guests get an empty, disabled query. */
export function useTrackerRows() {
  const { user, isGuest } = useAuth();
  const signedIn = !!user && !isGuest;
  const query = useQuery({
    queryKey: trackerKey(user?.id),
    enabled: signedIn,
    staleTime: 60_000,
    queryFn: async (): Promise<TrackerData> => {
      const uid = user!.id;
      const [savedRes, customRes, hoursRes] = await Promise.all([
        supabase.from("saved_opportunities").select(SAVED_SELECT).eq("user_id", uid).order("created_at", { ascending: false }),
        supabase.from("tracker_items").select("*").eq("user_id", uid).order("created_at", { ascending: false }),
        fetchAllRows(() =>
          supabase.from("experience_entries").select("opportunity_id, hours, custom_organization_name, opportunities:opportunity_id (name)").eq("user_id", uid).order("id"),
        ),
      ]);
      if (savedRes.error) throw savedRes.error;
      if (customRes.error) throw customRes.error;
      if (hoursRes.error) throw hoursRes.error;
      return { saved: (savedRes.data ?? []) as unknown as SavedInput[], custom: (customRes.data ?? []) as CustomInput[], entries: (hoursRes.data ?? []) as HoursEntryLike[] };
    },
  });
  const rows = useMemo(() => {
    if (!query.data) return [];
    const sites = query.data.saved.map((s) => {
      const opp = Array.isArray(s.opportunities) ? s.opportunities[0] : s.opportunities;
      return { opportunityId: s.opportunity_id, names: [opp?.name, opp?.name ? displayName(opp.name) : null] };
    });
    // Own clinics count logged hours too (matched by name); saved sites come first so a name is never counted twice.
    const customSites = query.data.custom.map((c) => ({ opportunityId: c.id, names: [c.organization_name] }));
    return mergeRows(query.data.saved, query.data.custom, hoursBySite(query.data.entries, [...sites, ...customSites]));
  }, [query.data]);
  // Every logged place as the hours code sees it (name from the directory row or the typed name), for "hours but no tracker row".
  const hourLogs = useMemo<HourLogLike[]>(
    () =>
      (query.data?.entries ?? []).map((e) => {
        const opp = (e as { opportunities?: { name?: string } | Array<{ name?: string }> | null }).opportunities;
        const oppName = Array.isArray(opp) ? opp[0]?.name : opp?.name;
        return {
          organization_id: e.opportunity_id,
          organization: oppName ? displayName(oppName) : (e.custom_organization_name ?? ""),
          activity_type: "",
          session_date: "",
          hours: Number(e.hours) || 0,
        };
      }),
    [query.data],
  );
  return {
    rows,
    hourLogs,
    signedIn,
    isLoading: signedIn && query.isLoading,
    // The full error is for "nothing to show"; a failed refetch with data kept is `refreshFailed`.
    isError: query.isError && !query.data,
    refreshFailed: query.isError && !!query.data,
    refetch: query.refetch,
  };
}

/** Optimistic mutations. Each one updates the cache first and rolls back with a toast on error. */
export function useTrackerActions() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const key = trackerKey(user?.id);

  const snapshot = () => qc.getQueryData<TrackerData>(key);
  const write = (fn: (d: TrackerData) => TrackerData) =>
    qc.setQueryData<TrackerData>(key, (d) => (d ? fn(d) : d));
  const rollback = (prev: TrackerData | undefined, title: string) => {
    if (prev) qc.setQueryData(key, prev);
    toast({ title, variant: "destructive" });
  };
  /** A write that matched no row: the row was removed on another device. Show the latest list instead of a false success. */
  const rowGone = () => {
    void qc.invalidateQueries({ queryKey: key });
    toast({ title: "That row was changed on another device", description: "Showing the latest list.", variant: "destructive" });
  };

  const updateCell = useCallback(
    async (row: TrackerRow, field: EditableField, raw: string): Promise<boolean> => {
      if (!user) return false;
      const res = toDbPatch(row.kind, field, raw);
      if ("reason" in res) {
        if (res.reason !== "readonly") toast({ title: res.reason, variant: "destructive" });
        return false;
      }
      const today = toISODate(new Date());
      // Moving to Applied also stamps "Applied on" (when empty), in the same write.
      const next = field === "status" ? statusFollowUp(row, String(res.patch.status) as TrackerRow["status"], today) : null;
      const patch = next ? { ...res.patch, ...next.extraPatch } : res.patch;
      const prev = snapshot();
      const apply = <T extends { id: string }>(list: T[]) => list.map((x) => (x.id === row.id ? { ...x, ...patch } : x));
      write((d) => (row.kind === "custom" ? { ...d, custom: apply(d.custom) } : { ...d, saved: apply(d.saved) }));

      const { data: updated, error } =
        row.kind === "custom"
          ? await supabase.from("tracker_items").update(patch).eq("id", row.id).eq("user_id", user.id).select("id")
          : await supabase.from("saved_opportunities").update(patch).eq("id", row.id).eq("user_id", user.id).select("id");
      if (error) {
        rollback(prev, "Couldn't save that change");
        return false;
      }
      if (!updated || updated.length === 0) {
        rowGone();
        return false;
      }
      if (field === "status") {
        trackFeature("tracker", "status_changed", { from: row.status, to: String(res.patch.status), kind: row.kind });
        if (next?.offer === "follow-up" && next.followUpDate) {
          const date = next.followUpDate;
          sonnerToast.success("Marked Applied. Follow up in 1 week?", {
            duration: 10000,
            action: { label: `Set ${formatShortDate(date)}`, onClick: () => void updateCell({ ...row, status: "Applied", appliedOn: row.appliedOn ?? today }, "followUp", date) },
          });
        } else if (next?.offer === "log-hours") {
          sonnerToast.success("Congrats. Log your first shift there?", {
            duration: 10000,
            action: { label: "Log hours", onClick: () => navigate(logHoursHref(row)) },
          });
        }
        // Accepted: offer the weekly shift (only when the shift tables exist, so the button never leads nowhere).
        if (res.patch.status === "Accepted") {
          void shiftFeatureAvailable(user.id).then((ok) => {
            if (!ok) return;
            sonnerToast("When do you volunteer there? Set it once and confirm each shift with one tap.", {
              duration: 12000,
              action: { label: "Set a weekly shift", onClick: () => navigate(scheduleHref({ opportunityId: row.kind === "clinicalhours" ? row.opportunityId : null, name: row.name })) },
            });
          });
        }
      } else {
        trackFeature("tracker", "cell_edited", { column: field, kind: row.kind });
      }
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, qc],
  );

  const addCustom = useCallback(
    async (name: string): Promise<boolean> => {
      const organization_name = name.trim().slice(0, 200);
      if (!user || !organization_name) return false;
      const prev = snapshot();
      const now = new Date().toISOString();
      const item: CustomInput = {
        id: crypto.randomUUID(),
        organization_name,
        role_title: null,
        location: null,
        website: null,
        status: "Saved",
        applied_on: null,
        deadline: null,
        follow_up_on: null,
        contact_name: null,
        contact_email: null,
        hours: null,
        notes: null,
        created_at: now,
      };
      write((d) => ({ ...d, custom: [item, ...d.custom] }));
      const { error } = await supabase.from("tracker_items").insert({ id: item.id, user_id: user.id, organization_name, status: "Saved" });
      if (error) {
        rollback(prev, "Couldn't add that clinic");
        return false;
      }
      trackFeature("tracker", "row_added", { kind: "custom" });
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, qc],
  );

  const addSaved = useCallback(
    async (opp: { id: string; name: string; slug: string | null; type: string | null; location: string | null; website: string | null }) => {
      if (!user) return false;
      const prev = snapshot();
      const item: SavedInput = {
        id: crypto.randomUUID(),
        opportunity_id: opp.id,
        status: "Saved",
        notes: null,
        deadline: null,
        reminder_date: null,
        applied_on: null,
        contact_name: null,
        contact_email: null,
        role_title: null,
        created_at: new Date().toISOString(),
        opportunities: opp,
      };
      write((d) => ({ ...d, saved: [item, ...d.saved] }));
      const { error } = await supabase
        .from("saved_opportunities")
        .insert({ id: item.id, user_id: user.id, opportunity_id: opp.id, status: "Saved" });
      if (error) {
        rollback(prev, error.code === "23505" ? "Already on your tracker" : "Couldn't add that site");
        return false;
      }
      trackFeature("tracker", "row_added", { kind: "clinicalhours" });
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, qc],
  );

  const deleteRow = useCallback(
    async (row: TrackerRow): Promise<boolean> => {
      if (!user) return false;
      const prev = snapshot();
      // Kept in memory so Undo can put back the whole row (status, notes, dates, contact).
      const original = (row.kind === "custom" ? prev?.custom.find((x) => x.id === row.id) : prev?.saved.find((x) => x.id === row.id)) as unknown as
        | Record<string, unknown>
        | undefined;
      write((d) => ({
        ...d,
        saved: row.kind === "clinicalhours" ? d.saved.filter((x) => x.id !== row.id) : d.saved,
        custom: row.kind === "custom" ? d.custom.filter((x) => x.id !== row.id) : d.custom,
      }));
      const { data: deleted, error } =
        row.kind === "custom"
          ? await supabase.from("tracker_items").delete().eq("id", row.id).eq("user_id", user.id).select("id")
          : await supabase.from("saved_opportunities").delete().eq("id", row.id).eq("user_id", user.id).select("id");
      if (error) {
        rollback(prev, "Couldn't delete that row");
        return false;
      }
      if (!deleted || deleted.length === 0) {
        // Already gone elsewhere: nothing was removed here, so no Undo (it would re-insert a stale copy).
        void qc.invalidateQueries({ queryKey: key });
        return true;
      }
      trackFeature("tracker", "row_deleted", { kind: row.kind });
      const bare = original ? (row.kind === "custom" ? isBareCustomRow(original) : isBareSavedRow(original)) : true;
      if (original && !bare) {
        offerUndo(`Removed ${row.name}.`, async () => {
          const table = row.kind === "custom" ? "tracker_items" : "saved_opportunities";
          const { error: reinsertError } = await supabase.from(table).insert({ ...insertableRow(original), user_id: user.id } as never);
          if (reinsertError) return false;
          await qc.invalidateQueries({ queryKey: key });
          return true;
        });
      }
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, qc],
  );

  const importRows = useCallback(
    async (rows: ImportRow[]): Promise<number> => {
      if (!user || rows.length === 0) return 0;
      // Ids are chosen here so the import can be undone by deleting exactly these rows.
      const payload = rows.map((r) => ({ ...r, id: crypto.randomUUID(), user_id: user.id }));
      const insertedIds: string[] = [];
      for (let i = 0; i < payload.length; i += 100) {
        const chunk = payload.slice(i, i + 100);
        const { error } = await supabase.from("tracker_items").insert(chunk);
        if (error) {
          toast({ title: insertedIds.length ? `Imported ${insertedIds.length} rows, then hit an error` : "Couldn't import that file", variant: "destructive" });
          break;
        }
        insertedIds.push(...chunk.map((c) => c.id));
      }
      const inserted = insertedIds.length;
      if (inserted) {
        await qc.invalidateQueries({ queryKey: key });
        trackFeature("tracker", "csv_import", { count: inserted });
        offerUndo(
          `Imported ${inserted} ${inserted === 1 ? "row" : "rows"}.`,
          async () => {
            const { error } = await supabase.from("tracker_items").delete().in("id", insertedIds).eq("user_id", user.id);
            if (error) return false;
            await qc.invalidateQueries({ queryKey: key });
            return true;
          },
          { duration: 30_000, done: "Import undone" },
        );
      }
      return inserted;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, qc],
  );

  /** Typed hours on an own-clinic row become one real experience entry; the row's typed hours go to zero. Explicit click only. */
  const convertTypedHours = useCallback(
    async (row: TrackerRow): Promise<boolean> => {
      if (!user || untrackedTypedHours(row) <= 0) return false;
      const entry = typedHoursEntry(row, toISODate(new Date()));
      const { data, error } = await supabase.from("experience_entries").insert({ user_id: user.id, ...entry }).select("id").single();
      if (error || !data) {
        toast({ title: "Couldn't add those hours", description: "Try again in a moment.", variant: "destructive" });
        return false;
      }
      const ok = await updateCell(row, "hours", "0");
      if (!ok) {
        // Never leave the hours counted twice: take the entry back out.
        await supabase.from("experience_entries").delete().eq("id", data.id).eq("user_id", user.id);
        return false;
      }
      void qc.invalidateQueries({ queryKey: ["tracker"] });
      void qc.invalidateQueries({ queryKey: ["journal"] });
      sonnerToast.success(`Added ${hoursPhrase(entry.hours)} to your log.`, { action: { label: "View hours", onClick: () => navigate("/hours") } });
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, qc, updateCell],
  );

  return { updateCell, addCustom, addSaved, deleteRow, importRows, convertTypedHours };
}
