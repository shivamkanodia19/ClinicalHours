import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { localSelect, TABLES } from "@/lib/localStore";
import { hoursBySite } from "@/lib/hoursMatching";
import { displayName } from "@/components/opportunities/opportunityUtils";
import { insertableRow, isBareSavedRow, offerUndo } from "@/lib/undoRemove";
import {
  trackOpportunitySaved,
  trackOpportunityUnsaved,
  trackTrackerStatusChanged,
} from "@/lib/tracking";
import type { ApplicationStatus, PositionType } from "@/types/positions";
import {
  type DashboardApplication,
  type HourEntry,
  type Opportunity,
  type OpportunityStatus,
  type Reflection,
  roundHours,
} from "./types";

interface LocalLog {
  id: string;
  custom_organization_name: string | null;
  session_date: string;
  hours: number;
}

interface LocalReflection {
  id: string;
  activity_log_id: string;
  what_happened: string | null;
  what_stood_out: string | null;
  what_learned: string | null;
  created_at: string;
}

interface SavedJoinRow {
  id: string;
  opportunity_id: string;
  status: string | null;
  notes: string | null;
  deadline: string | null;
  reminder_date: string | null;
  last_contact_date: string | null;
  opportunities:
    | { id: string; name: string; type: string | null; location: string | null; website: string | null; logo_url: string | null }
    | Array<{ id: string; name: string; type: string | null; location: string | null; website: string | null; logo_url: string | null }>
    | null;
}

interface EntryRow {
  id: string;
  opportunity_id: string | null;
  hours: number | null;
  moment: string | null;
  entry_date: string;
  custom_organization_name: string | null;
}

export interface DashboardProfile {
  dashboardTutorialComplete: boolean;
  hasLocation: boolean;
}

function readLocal<T extends { id: string }>(table: string): T[] {
  try {
    return localSelect<T>(table);
  } catch {
    return [];
  }
}

/**
 * All data for the student dashboard. Signed-in users read from Supabase; local
 * (guest) hour-tracker data in localStorage is merged in for both.
 */
export function useDashboardData() {
  const { user, isGuest, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const signedIn = !!user && !isGuest;

  // True until the first fetch settles. Starting false would flash the empty state while auth is still resolving.
  const [dataLoaded, setDataLoaded] = useState(false);
  // A failed load must never look like an empty account ("no hours", setup prompts).
  const [loadError, setLoadError] = useState(false);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [dbEntries, setDbEntries] = useState<EntryRow[]>([]);
  const [applications, setApplications] = useState<DashboardApplication[]>([]);
  // Shared profile query: onboarding and Settings write to it, so the checklist never goes stale.
  const { profile: sharedProfile, isLoading: profileLoading, update: updateProfile } = useStudentProfile();
  const profile = useMemo<DashboardProfile>(
    () => ({
      // Until the profile loads, behave as "done" so the tutorial prompt and location nudge do not flash.
      dashboardTutorialComplete: sharedProfile ? Boolean(sharedProfile.dashboard_tutorial_complete) : true,
      hasLocation: !!(sharedProfile?.city?.trim() || sharedProfile?.university?.trim() || sharedProfile?.state?.trim()),
    }),
    [sharedProfile],
  );
  const [tick, setTick] = useState(0);

  const localLogs = useMemo(() => readLocal<LocalLog>(TABLES.ACTIVITY_LOGS), []);
  const localReflections = useMemo(() => readLocal<LocalReflection>(TABLES.REFLECTIONS), []);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!signedIn || !user) return;
    let cancelled = false;
    const userId = user.id;

    (async () => {
      // Skeletons show only on the first load; refreshes swap data in place.
      setLoadError(false);
      try {
        const [savedRes, entriesRes, appsRes] = await Promise.all([
          supabase
            .from("saved_opportunities")
            .select(
              "id, opportunity_id, status, notes, deadline, reminder_date, last_contact_date, created_at, opportunities (id, name, type, location, website, logo_url)",
            )
            .eq("user_id", userId)
            .order("created_at", { ascending: false }),
          fetchAllRows(() =>
            supabase
              .from("experience_entries")
              .select("id, opportunity_id, hours, moment, entry_date, custom_organization_name")
              .eq("user_id", userId)
              .order("entry_date", { ascending: false })
              .order("id"),
          ),
          supabase
            .from("student_applications")
            .select(
              `id, status, submitted_at,
               hospital_positions ( title, position_type, hospital_page_id,
                 hospital_pages:hospital_page_id ( opportunities:hospital_id (name) ) )`,
            )
            .eq("student_id", userId)
            .order("submitted_at", { ascending: false })
            .limit(5),
        ]);
        if (cancelled) return;

        if (savedRes.error) throw savedRes.error;
        if (entriesRes.error) throw entriesRes.error;

        const entries = (entriesRes.data ?? []) as EntryRow[];
        setDbEntries(entries);

        // Same matching as the tracker: entries linked by id, plus typed place names that match a saved place.
        const savedSites = ((savedRes.data ?? []) as unknown as SavedJoinRow[]).map((row) => {
          const opp = Array.isArray(row.opportunities) ? row.opportunities[0] ?? null : row.opportunities;
          return { opportunityId: row.opportunity_id, names: [opp?.name, opp?.name ? displayName(opp.name) : null] };
        });
        const hoursByOpp = hoursBySite(entries, savedSites);
        const reflByOpp: Record<string, number> = {};
        for (const e of entries) {
          if (!e.opportunity_id) continue;
          if (e.moment) reflByOpp[e.opportunity_id] = (reflByOpp[e.opportunity_id] ?? 0) + 1;
        }

        const saved = ((savedRes.data ?? []) as unknown as SavedJoinRow[]).map<Opportunity>((row) => {
          const opp = Array.isArray(row.opportunities) ? row.opportunities[0] ?? null : row.opportunities;
          return {
            id: row.id,
            opportunityId: row.opportunity_id,
            name: opp?.name || "Unknown",
            type: opp?.type || "hospital",
            website: opp?.website || "",
            location: opp?.location || "",
            status: ((row.status as string) || "Saved") as OpportunityStatus,
            deadline: row.deadline ?? null,
            hoursLogged: roundHours(hoursByOpp[row.opportunity_id] ?? 0),
            reflectionCount: reflByOpp[row.opportunity_id] ?? 0,
            logo_url: opp?.logo_url ?? null,
            notes: row.notes ?? null,
            reminder_date: row.reminder_date ? row.reminder_date.slice(0, 10) : null,
            last_contact_date: row.last_contact_date ?? null,
          };
        });
        setOpportunities(saved);

        // Applications are optional; a failure there should not blank the dashboard.
        const apps = ((appsRes.data ?? []) as Record<string, unknown>[]).map<DashboardApplication>((row) => {
          const position = row.hospital_positions as Record<string, unknown> | null;
          const page = position?.hospital_pages as Record<string, unknown> | null;
          const opportunity = page?.opportunities as Record<string, unknown> | null;
          return {
            id: row.id as string,
            status: (row.status || "new") as ApplicationStatus,
            submitted_at: row.submitted_at as string,
            position_title: (position?.title || "Position") as string,
            position_type: (position?.position_type || "volunteer") as PositionType,
            hospital_name: (opportunity?.name || "Clinical site") as string,
          };
        });
        setApplications(apps);
      } catch (err) {
        if (cancelled) return;
        console.error("Dashboard fetch error:", err);
        setLoadError(true);
      } finally {
        if (!cancelled) setDataLoaded(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [signedIn, user, tick]);

  // ── Derived ────────────────────────────────────────────────────────────────
  const nameByOpp = useMemo(() => {
    const m: Record<string, string> = {};
    opportunities.forEach((o) => (m[o.opportunityId] = o.name));
    return m;
  }, [opportunities]);

  const hourEntries = useMemo<HourEntry[]>(() => {
    const db = dbEntries.map((e) => ({ id: e.id, date: e.entry_date, hours: Number(e.hours) || 0 }));
    // Signed in: the account is the source of truth. Local guest logs migrate at sign-in; merging them here made the
    // dashboard total disagree with /hours.
    if (signedIn) return db;
    const local = localLogs.map((l) => ({ id: `local-${l.id}`, date: l.session_date, hours: Number(l.hours) || 0 }));
    return [...db, ...local];
  }, [dbEntries, localLogs, signedIn]);

  const totalHours = useMemo(() => roundHours(hourEntries.reduce((s, e) => s + e.hours, 0)), [hourEntries]);

  const reflections = useMemo<Reflection[]>(() => {
    const fromDb: Reflection[] = dbEntries
      .filter((e) => !!e.moment)
      .map((e) => ({
        id: e.id,
        opportunityId: e.opportunity_id ?? "",
        orgName: (e.opportunity_id && nameByOpp[e.opportunity_id]) || e.custom_organization_name || "Clinical experience",
        date: e.entry_date,
        text: e.moment ?? "",
      }));
    const logMap = new Map(localLogs.map((l) => [l.id, l]));
    const fromLocal: Reflection[] = (signedIn ? [] : localReflections).map((r) => {
      const log = logMap.get(r.activity_log_id);
      const text = [r.what_happened, r.what_stood_out, r.what_learned].filter(Boolean).join(" — ");
      return {
        id: `local-${r.id}`,
        opportunityId: "",
        orgName: log?.custom_organization_name || "Hour tracker",
        date: log?.session_date || r.created_at,
        text: text || "Reflection recorded",
        local: true,
      };
    });
    return [...fromDb, ...fromLocal].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [dbEntries, localReflections, localLogs, nameByOpp, signedIn]);

  // ── Mutations ──────────────────────────────────────────────────────────────
  const updateStatus = useCallback(
    async (id: string, status: OpportunityStatus) => {
      if (!signedIn) return;
      let previous: OpportunityStatus | undefined;
      let opportunityId = "";
      setOpportunities((prev) =>
        prev.map((o) => {
          if (o.id !== id) return o;
          previous = o.status;
          opportunityId = o.opportunityId;
          return { ...o, status };
        }),
      );
      const { error } = await supabase.from("saved_opportunities").update({ status }).eq("id", id);
      if (error) {
        if (previous) setOpportunities((prev) => prev.map((o) => (o.id === id ? { ...o, status: previous! } : o)));
        toast({ title: "Couldn't update status", variant: "destructive" });
        return;
      }
      if (opportunityId) trackTrackerStatusChanged(opportunityId, status, { from: previous, source: "dashboard" });
    },
    [signedIn, toast],
  );

  const removeSaved = useCallback(
    async (id: string) => {
      if (!signedIn) return;
      const target = opportunities.find((o) => o.id === id);
      setOpportunities((prev) => prev.filter((o) => o.id !== id));
      const { data: removed, error } = await supabase.from("saved_opportunities").delete().eq("id", id).select();
      if (error) {
        if (target) setOpportunities((prev) => [target, ...prev]);
        toast({ title: "Couldn't remove opportunity", variant: "destructive" });
        return;
      }
      if (target) trackOpportunityUnsaved(target.opportunityId, { source: "dashboard" });
      const row = (removed?.[0] ?? null) as Record<string, unknown> | null;
      if (row && !isBareSavedRow(row)) {
        offerUndo(`Removed ${target?.name ?? "this place"}.`, async () => {
          const { error: reinsertError } = await supabase.from("saved_opportunities").insert(insertableRow(row) as never);
          if (reinsertError) return false;
          refresh();
          return true;
        });
      }
    },
    [signedIn, opportunities, toast, refresh],
  );

  const saveOpportunity = useCallback(
    async (opportunityId: string) => {
      if (!signedIn || !user) return false;
      const { error } = await supabase.from("saved_opportunities").insert({ user_id: user.id, opportunity_id: opportunityId });
      if (error) {
        toast({ title: "Couldn't save opportunity", variant: "destructive" });
        return false;
      }
      trackOpportunitySaved(opportunityId, { source: "dashboard" });
      refresh();
      return true;
    },
    [signedIn, user, toast, refresh],
  );

  const deleteReflection = useCallback(
    async (entryId: string) => {
      if (!signedIn || !user) return;
      // Reflections live on experience_entries.moment: clear it, keep the logged hours.
      const { error } = await supabase
        .from("experience_entries")
        .update({ moment: null })
        .eq("id", entryId)
        .eq("user_id", user.id);
      if (error) {
        toast({ title: "Couldn't delete reflection", variant: "destructive" });
        return;
      }
      setDbEntries((prev) => prev.map((e) => (e.id === entryId ? { ...e, moment: null } : e)));
      toast({ title: "Reflection deleted" });
    },
    [signedIn, user, toast],
  );

  const markTutorialComplete = useCallback(async () => {
    if (!signedIn || !user) return;
    await updateProfile({ dashboard_tutorial_complete: true });
  }, [signedIn, user, updateProfile]);

  return {
    signedIn,
    loadError,
    loading: authLoading || (signedIn && (!dataLoaded || profileLoading)),
    profile,
    opportunities,
    applications,
    hourEntries,
    totalHours,
    reflections,
    refresh,
    updateStatus,
    removeSaved,
    saveOpportunity,
    deleteReflection,
    markTutorialComplete,
  };
}

export type DashboardData = ReturnType<typeof useDashboardData>;
