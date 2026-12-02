import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { trackFeature } from "@/lib/tracking";
import { mergeRows, type CustomInput, type SavedInput, type TrackerRow } from "@/lib/tracker/rows";
import { toDbPatch, type EditableField } from "@/lib/tracker/patch";
import type { ImportRow } from "@/lib/tracker/csv";
import { hoursBySite, type HoursEntryLike } from "@/lib/hoursMatching";
import { displayName } from "@/components/opportunities/opportunityUtils";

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
        supabase.from("experience_entries").select("opportunity_id, hours, custom_organization_name").eq("user_id", uid),
      ]);
      if (savedRes.error) throw savedRes.error;
      if (customRes.error) throw customRes.error;
      return { saved: (savedRes.data ?? []) as unknown as SavedInput[], custom: (customRes.data ?? []) as CustomInput[], entries: (hoursRes.data ?? []) as HoursEntryLike[] };
    },
  });
  const rows = useMemo(() => {
    if (!query.data) return [];
    const sites = query.data.saved.map((s) => {
      const opp = Array.isArray(s.opportunities) ? s.opportunities[0] : s.opportunities;
      return { opportunityId: s.opportunity_id, names: [opp?.name, opp?.name ? displayName(opp.name) : null] };
    });
    return mergeRows(query.data.saved, query.data.custom, hoursBySite(query.data.entries, sites));
  }, [query.data]);
  return { rows, signedIn, isLoading: signedIn && query.isLoading, isError: query.isError, refetch: query.refetch };
}

/** Optimistic mutations. Each one updates the cache first and rolls back with a toast on error. */
export function useTrackerActions() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const key = trackerKey(user?.id);

  const snapshot = () => qc.getQueryData<TrackerData>(key);
  const write = (fn: (d: TrackerData) => TrackerData) =>
    qc.setQueryData<TrackerData>(key, (d) => (d ? fn(d) : d));
  const rollback = (prev: TrackerData | undefined, title: string) => {
    if (prev) qc.setQueryData(key, prev);
    toast({ title, variant: "destructive" });
  };

  const updateCell = useCallback(
    async (row: TrackerRow, field: EditableField, raw: string): Promise<boolean> => {
      if (!user) return false;
      const res = toDbPatch(row.kind, field, raw);
      if ("reason" in res) {
        if (res.reason !== "readonly") toast({ title: res.reason, variant: "destructive" });
        return false;
      }
      const prev = snapshot();
      const apply = <T extends { id: string }>(list: T[]) => list.map((x) => (x.id === row.id ? { ...x, ...res.patch } : x));
      write((d) => (row.kind === "custom" ? { ...d, custom: apply(d.custom) } : { ...d, saved: apply(d.saved) }));

      const { error } =
        row.kind === "custom"
          ? await supabase.from("tracker_items").update(res.patch).eq("id", row.id).eq("user_id", user.id)
          : await supabase.from("saved_opportunities").update(res.patch).eq("id", row.id).eq("user_id", user.id);
      if (error) {
        rollback(prev, "Couldn't save that change");
        return false;
      }
      if (field === "status") {
        trackFeature("tracker", "status_changed", { from: row.status, to: String(res.patch.status), kind: row.kind });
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
      write((d) => ({
        ...d,
        saved: row.kind === "clinicalhours" ? d.saved.filter((x) => x.id !== row.id) : d.saved,
        custom: row.kind === "custom" ? d.custom.filter((x) => x.id !== row.id) : d.custom,
      }));
      const { error } =
        row.kind === "custom"
          ? await supabase.from("tracker_items").delete().eq("id", row.id).eq("user_id", user.id)
          : await supabase.from("saved_opportunities").delete().eq("id", row.id).eq("user_id", user.id);
      if (error) {
        rollback(prev, "Couldn't delete that row");
        return false;
      }
      trackFeature("tracker", "row_deleted", { kind: row.kind });
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, qc],
  );

  const importRows = useCallback(
    async (rows: ImportRow[]): Promise<number> => {
      if (!user || rows.length === 0) return 0;
      const payload = rows.map((r) => ({ ...r, user_id: user.id }));
      let inserted = 0;
      for (let i = 0; i < payload.length; i += 100) {
        const chunk = payload.slice(i, i + 100);
        const { error } = await supabase.from("tracker_items").insert(chunk);
        if (error) {
          toast({ title: inserted ? `Imported ${inserted} rows, then hit an error` : "Couldn't import that file", variant: "destructive" });
          break;
        }
        inserted += chunk.length;
      }
      if (inserted) {
        await qc.invalidateQueries({ queryKey: key });
        trackFeature("tracker", "csv_import", { count: inserted });
      }
      return inserted;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, qc],
  );

  return { updateCell, addCustom, addSaved, deleteRow, importRows };
}
