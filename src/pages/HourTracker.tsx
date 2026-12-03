import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpen, ChevronDown, Copy, Download, FileSpreadsheet, FileText, MoreHorizontal, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/layout/EmptyState";
import { Callout } from "@/components/layout/Callout";
import { Stat, StatRow } from "@/components/layout/Stat";
import { TableSkeleton } from "@/components/layout/Skeletons";
import { SEO } from "@/components/SEO";
import { HoursImportDialog } from "@/components/hours/HoursImportDialog";
import { LogHoursDialog, type HourLogValues } from "@/components/LogHoursDialog";
import { HoursHeatmap } from "@/components/dashboard/HoursHeatmap";
import { HoursRing } from "@/components/dashboard/HoursRing";
import { HOUR_TYPES, HOUR_TYPE_COLOR, amcasCategory, hourTypeLabel } from "@/components/dashboard/hourTypes";
import { formatHours, hoursPhrase } from "@/components/dashboard/goals";
import { groupHoursByPlace, lastShift, planPlaceMerge, type PlaceTotal } from "@/components/dashboard/dashboardValue";
import { useAuth } from "@/hooks/useAuth";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { useToast } from "@/hooks/use-toast";
import { toast as sonnerToast } from "sonner";
import { useTrackerActions, useTrackerRows } from "@/components/tracker/useTrackerData";
import { isGenericPlace, placeSuggestions, shouldOfferTrackerAdd } from "@/lib/hoursMatching";
import { beginEdit, conflictFound, editOutcome, reloadFromLatest, saveAnyway, type EditGuard } from "@/lib/hoursEditConflict";
import { cancelHoursSurvey, offerSurveyAfterHours } from "@/components/stickiness/hoursFollowUp";
import { hoursToCsv } from "@/lib/hoursCsv";
import { invalidateHoursQueries } from "@/lib/hoursQueries";
import { offerUndo } from "@/lib/undoRemove";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { localDelete, localInsert, localSelect, localUpdate, TABLES } from "@/lib/localStore";
import { trackFeature, trackHoursLogged } from "@/lib/tracking";
import { SITE_URL } from "@/lib/site";
import { displayName } from "@/components/opportunities/opportunityUtils";
import { cn } from "@/lib/utils";
import { usePath } from "@/components/profile/usePath";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { UnderEighteenTip } from "@/components/path/UnderEighteenTip";
import { fetchCareLevels, saveCareLevel } from "@/lib/careLevelData";
import { CARE_LEVELS, activitiesFileName, applicationSystem, careLevelTotals, tracksCareLevel, type CareLevel } from "@/lib/path";
import { ScheduleDialog, type SchedulePrefill } from "@/components/shifts/ScheduleDialog";
import { RecurringShiftsSection } from "@/components/shifts/RecurringShiftsSection";
import { ShiftsToConfirmCard } from "@/components/shifts/ShiftsToConfirmCard";
import { useShifts } from "@/components/shifts/useShifts";
import { ApplicationSummaryDialog } from "@/components/hours/ApplicationSummaryDialog";
import { updateSchedule, type ShiftSchedule } from "@/lib/shiftSchedules";
import { localDate, weekdayOf } from "@/lib/pendingShifts";
import { buildApplicationSummary, type SummaryEntry, type SummaryGroup } from "@/lib/applicationSummary";
import { normalizeOrgName } from "@/lib/hoursMatching";

interface ActivityLog {
  id: string;
  user_id?: string;
  organization_id: string | null;
  custom_organization_name: string | null;
  activity_type: string;
  session_date: string;
  hours: number;
  supervisor_name: string | null;
  supervisor_title: string | null;
  department: string | null;
  specialty_area: string | null;
  notes: string | null;
  created_at: string;
  [key: string]: unknown;
}

interface Reflection {
  id: string;
  user_id?: string;
  activity_log_id: string;
  what_happened: string | null;
  what_stood_out: string | null;
  what_learned: string | null;
  is_meaningful: boolean;
  competency_tags: string[];
  created_at: string;
  [key: string]: unknown;
}

interface EnrichedLog {
  id: string;
  rawId: string;
  source: "local" | "supabase";
  organization_id: string | null;
  organization: string;
  activity_type: string;
  session_date: string;
  hours: number;
  supervisor_name: string | null;
  department: string | null;
  notes: string | null;
  reflection: Reflection | null;
}

const EXPERIENCE_COLUMNS =
  "id, opportunity_id, entry_date, hours, moment, custom_organization_name, activity_type, supervisor_name, updated_at, opportunities:opportunity_id (name)";

interface ExperienceRow {
  id: string;
  opportunity_id: string | null;
  entry_date: string;
  hours: number | string | null;
  moment: string | null;
  custom_organization_name: string | null;
  activity_type: string | null;
  supervisor_name: string | null;
  updated_at?: string | null;
  opportunities: { name?: string } | null;
}

/** One signed-in experience_entries row as the page shows it. */
function rowToLog(row: ExperienceRow): EnrichedLog {
  const oppName = row.opportunities?.name;
  return {
    id: `supabase-${row.id}`,
    rawId: row.id,
    source: "supabase",
    organization_id: row.opportunity_id,
    organization: (oppName ? displayName(oppName) : "") || row.custom_organization_name || "Unnamed organization",
    activity_type: row.activity_type || "clinical_volunteering",
    session_date: row.entry_date,
    hours: Number(row.hours) || 0,
    supervisor_name: row.supervisor_name || null,
    department: null,
    notes: row.moment || null,
    reflection: null,
  };
}

const dateLabel = (d: string,opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) =>
  new Date(`${d}T00:00:00`).toLocaleDateString("en-US", opts);

function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ─── Reflection form (premium) ───────────────────────────────────────────────

function ReflectionForm({
  onSubmit,
  onClose,
}: {
  onSubmit: (data: { what_happened: string; what_stood_out: string; what_learned: string; is_meaningful: boolean }) => void;
  onClose: () => void;
}) {
  const [whatHappened, setWhatHappened] = useState("");
  const [whatStoodOut, setWhatStoodOut] = useState("");
  const [whatLearned, setWhatLearned] = useState("");
  const [isMeaningful, setIsMeaningful] = useState(false);

  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor="refl-1">What happened?</Label>
        <Textarea id="refl-1" className="mt-1.5" rows={3} placeholder="What you did and what you saw" value={whatHappened} onChange={(e) => setWhatHappened(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="refl-2">What stood out or surprised you?</Label>
        <Textarea id="refl-2" className="mt-1.5" rows={3} placeholder="A patient, a conversation, something you didn't expect" value={whatStoodOut} onChange={(e) => setWhatStoodOut(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="refl-3">What did you learn about medicine, patients or yourself?</Label>
        <Textarea id="refl-3" className="mt-1.5" rows={3} placeholder="One thing you'd tell a friend about it" value={whatLearned} onChange={(e) => setWhatLearned(e.target.value)} />
      </div>
      <label className="flex cursor-pointer items-start gap-3 border-t border-border pt-4">
        <Switch checked={isMeaningful} onCheckedChange={setIsMeaningful} className="mt-0.5" />
        <span>
          <span className="block text-ui font-medium text-foreground">This one mattered</span>
          <span className="block text-meta text-muted-foreground">We'll put it first when you draft your Most Meaningful experiences.</span>
        </span>
      </label>
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" onClick={onClose}>
          Skip
        </Button>
        <Button
          onClick={() => onSubmit({ what_happened: whatHappened, what_stood_out: whatStoodOut, what_learned: whatLearned, is_meaningful: isMeaningful })}
        >
          Save reflection
        </Button>
      </div>
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

/** Pre-PA: PCE and HCE totals side by side, with any untagged hours called out. */
function CareLevelTotals({ logs, levels }: { logs: EnrichedLog[]; levels: Map<string, CareLevel> }) {
  const t = careLevelTotals(logs.map((l) => ({ hours: l.hours, care_level: l.source === "supabase" ? levels.get(l.rawId) ?? null : null })));
  return (
    <div className="mt-4">
      <StatRow>
        <Stat value={formatHours(t.pce)} label={CARE_LEVELS[0].label} />
        <Stat value={formatHours(t.hce)} label={CARE_LEVELS[1].label} />
        {t.untagged > 0 && <Stat value={formatHours(t.untagged)} label="Not tagged" />}
      </StatRow>
    </div>
  );
}

const HourTracker = () => {
  const { user, isGuest, isReady } = useAuth();
  const { isPremium } = usePremiumStatus();
  const { toast } = useToast();
  const qc = useQueryClient();
  // Tracker rows (hours per place), dashboard cards and the setup checklist read from these caches.
  const refreshDerived = () => void invalidateHoursQueries(qc);
  const [searchParams, setSearchParams] = useSearchParams();
  const signedIn = !!user && !isGuest;
  const path = usePath();
  const { isLoading: profileLoading } = useStudentProfile();
  // While the profile loads the path is unknown, and "no path" reads as AMCAS: say "your application" until it is known.
  // A signed-out visitor has no path either: neutral wording, never AMCAS (they may be pre-PA or pre-nursing).
  const sys = profileLoading || !signedIn ? { name: "your application", named: false } : applicationSystem(path);
  const isAmcas = sys.name === "AMCAS";
  const careTracking = signedIn && tracksCareLevel(path);
  const [careLevels, setCareLevels] = useState<Map<string, CareLevel>>(new Map());

  const [logs, setLogs] = useState<EnrichedLog[] | null>(null);
  // A failed load must never look like an empty account.
  const [loadError, setLoadError] = useState(false);
  // Signed in earlier in this page session: a later sign-out must not silently turn Save into a browser-only save.
  const wasSignedIn = useRef(false);
  if (signedIn) wasSignedIn.current = true;
  const navigate = useNavigate();
  const [mergeFrom, setMergeFrom] = useState<PlaceTotal | null>(null);
  const [mergeTo, setMergeTo] = useState("");
  const [trackedOpportunities, setTrackedOpportunities] = useState<Array<{ id: string; name: string }>>([]);
  const [trackedLoaded, setTrackedLoaded] = useState(false);
  const [prefill, setPrefill] = useState<Partial<HourLogValues> | null>(null);
  const [prefillNote, setPrefillNote] = useState<string | null>(null);
  const trackerActions = useTrackerActions();
  const { rows: trackerRows } = useTrackerRows();
  const [logDialogOpen, setLogDialogOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const shifts = useShifts();
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ShiftSchedule | null>(null);
  const [schedulePrefill, setSchedulePrefill] = useState<SchedulePrefill | null>(null);
  const [scheduleSource, setScheduleSource] = useState("hours_page");
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [editing, setEditing] = useState<EnrichedLog | null>(null);
  const [reflectFor, setReflectFor] = useState<string | null>(null);
  /** updated_at of the entry being edited, as read when the edit began (see lib/hoursEditConflict). */
  const editGuard = useRef<EditGuard>(beginEdit(null));
  /** Bumped when Reload refills the open edit form, so the dialog re-seeds from the newest row. */
  const [reseedKey, setReseedKey] = useState(0);
  /** Set when another tab saved the open session first: rendered inside the dialog (see LogHoursDialog `conflict`). */
  const [editConflict, setEditConflict] = useState<{ onReload: () => void; onSaveAnyway: () => void } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState("all");

  const loadLogs = useCallback(async () => {
    if (signedIn && user) {
      const { data, error } = await fetchAllRows(() =>
        supabase
          .from("experience_entries")
          .select("id, opportunity_id, entry_date, hours, moment, custom_organization_name, activity_type, supervisor_name, opportunities:opportunity_id (name)")
          .eq("user_id", user.id)
          .order("entry_date", { ascending: false })
          .order("id"),
      );

      if (error) {
        // Keep whatever was already on screen; with nothing loaded yet, show the error state (never the empty state).
        setLoadError(true);
        setLogs((prev) => prev ?? []);
        return;
      }
      setLoadError(false);

      setLogs(((data ?? []) as unknown as ExperienceRow[]).map(rowToLog));
      return;
    }

    const allLogs = localSelect<ActivityLog>(TABLES.ACTIVITY_LOGS);
    const reflMap = new Map<string, Reflection>();
    localSelect<Reflection>(TABLES.REFLECTIONS).forEach((r) => reflMap.set(r.activity_log_id, r));
    setLogs(
      allLogs
        .map((log) => ({
          id: log.id,
          rawId: log.id,
          source: "local" as const,
          organization_id: null,
          organization: log.custom_organization_name || "Unnamed organization",
          activity_type: log.activity_type || "other",
          session_date: log.session_date,
          hours: Number(log.hours) || 0,
          supervisor_name: log.supervisor_name,
          department: log.department,
          notes: log.notes,
          reflection: reflMap.get(log.id) ?? null,
        }))
        .sort((a, b) => b.session_date.localeCompare(a.session_date)),
    );
  }, [signedIn, user, toast]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  // A survey still waiting for the success toast to go is dropped when the student leaves this page.
  useEffect(() => cancelHoursSurvey, []);

  // Another tab or device may have changed the log: refresh when this tab is focused again.
  useEffect(() => {
    if (!signedIn) return;
    const onFocus = () => void loadLogs();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [signedIn, loadLogs]);

  // Pre-PA only: PCE/HCE tags are read separately from the main query (see lib/careLevelData.ts).
  const loadCareLevels = useCallback(async () => {
    if (!careTracking || !user) {
      setCareLevels(new Map());
      return;
    }
    setCareLevels(await fetchCareLevels(user.id));
  }, [careTracking, user]);

  useEffect(() => {
    void loadCareLevels();
  }, [loadCareLevels]);

  useEffect(() => {
    if (!signedIn || !user) {
      setTrackedOpportunities([]);
      setTrackedLoaded(true);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("saved_opportunities")
        .select("opportunity_id, opportunities!inner(name)")
        .eq("user_id", user.id);
      if (cancelled) return;
      setTrackedLoaded(true);
      if (error) return;
      setTrackedOpportunities(
        (data ?? []).map((row) => ({
          id: row.opportunity_id,
          name: displayName((row.opportunities as { name?: string } | null)?.name) || "Saved opportunity",
        })),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [signedIn, user]);

  // /hours?log=1 opens the log dialog (used by dashboard and nav shortcuts).
  // /hours?log=1&opp=<opportunity id> also preselects that saved place ("Log hours here" on the dashboard).
  useEffect(() => {
    if (searchParams.get("log") !== "1") return;
    const opp = searchParams.get("opp");
    // Wait for auth and the saved-places list so the place can actually be preselected.
    if (opp && (!isReady || !trackedLoaded)) return;
    setEditing(null);
    const org = searchParams.get("org");
    setPrefill(opp && trackedOpportunities.some((t) => t.id === opp) ? { opportunity_id: opp } : org ? { organization: org.slice(0, 150) } : null);
    setLogDialogOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete("log");
    next.delete("opp");
    next.delete("org");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, isReady, trackedLoaded, trackedOpportunities]);

  // /hours?schedule=1 opens the weekly-shift form (dashboard card, tracker "Accepted" offer).
  // &opp=<opportunity id> or &org=<name> preselects the place; &src= says where the student came from.
  useEffect(() => {
    if (searchParams.get("schedule") !== "1") return;
    const opp = searchParams.get("opp");
    // Wait for auth, the saved-places list and the shift tables, so the form opens once and can save.
    if (!isReady || !trackedLoaded) return;
    if (signedIn && shifts.loading) return;
    const org = searchParams.get("org");
    const next = new URLSearchParams(searchParams);
    ["schedule", "opp", "org", "src"].forEach((k) => next.delete(k));
    setSearchParams(next, { replace: true });
    if (!signedIn) {
      sonnerToast.message("Sign in to set up a weekly shift.", { action: { label: "Sign in", onClick: () => navigate("/auth?redirect=/hours") } });
      return;
    }
    if (!shifts.available) return;
    setEditingSchedule(null);
    setSchedulePrefill(opp && trackedOpportunities.some((t) => t.id === opp) ? { opportunity_id: opp } : org ? { organization: org.slice(0, 150) } : null);
    setScheduleSource(searchParams.get("src") || (opp || org ? "tracker_accepted" : "hours_page"));
    setScheduleOpen(true);
  }, [searchParams, setSearchParams, isReady, trackedLoaded, trackedOpportunities, signedIn, shifts.loading, shifts.available, navigate]);

  // /hours?import=1 opens the import dialog (used by links from the dashboard and emails).
  useEffect(() => {
    if (searchParams.get("import") !== "1") return;
    setImportOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete("import");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // ── Mutations ──────────────────────────────────────────────────────────────

  const writeCareLevel = async (entryId: string, level: CareLevel | "") => {
    if (!user) return;
    if (!level && !careLevels.has(entryId)) return;
    if (!(await saveCareLevel(user.id, entryId, level || null))) {
      toast({ title: "Session saved, but the PCE/HCE tag was not", description: "Try tagging it again from Edit.", variant: "destructive" });
    }
  };

  const handleSubmit = async (v: HourLogValues, addReflection: boolean): Promise<boolean> => {
    const isEdit = !!editing;
    if (!signedIn && wasSignedIn.current) {
      // The session ended while this form was open. Keep the dialog and its values; saving to this browser would
      // quietly split the log between the browser and the account.
      sonnerToast.error("You were signed out. Sign in to save this session.", {
        duration: 15000,
        action: { label: "Sign in", onClick: () => window.open("/auth?redirect=/hours", "_blank", "noopener") },
      });
      return false;
    }
    if (signedIn && user) {
      const payload = {
        opportunity_id: v.opportunity_id || null,
        custom_organization_name: v.opportunity_id ? null : v.organization || null,
        activity_type: v.activity_type,
        supervisor_name: v.supervisor_name || null,
        entry_date: v.session_date,
        hours: v.hours,
        moment: v.notes || null,
      };
      if (isEdit && editing) {
        // Guard on the row's updated_at from when the edit began: another tab saving meanwhile must not be overwritten silently.
        let stamp = editGuard.current.stamp;
        if (!stamp) {
          // The read when the edit began failed (or has not finished). Read again now rather than save with no guard.
          const { data: current, error: stampError } = await supabase.from("experience_entries").select("updated_at").eq("id", editing.rawId).eq("user_id", user.id).maybeSingle();
          if (stampError) {
            toast({ title: "Couldn't save changes", description: "Try again in a moment.", variant: "destructive" });
            return false;
          }
          stamp = current?.updated_at ?? null;
          if (stamp) editGuard.current = beginEdit(stamp);
        }
        let query = supabase.from("experience_entries").update(payload).eq("id", editing.rawId).eq("user_id", user.id);
        if (stamp) query = query.eq("updated_at", stamp);
        const { data: updated, error } = await query.select("id");
        if (error) {
          toast({ title: "Couldn't save changes", description: "Try again in a moment.", variant: "destructive" });
          return false;
        }
        let stillExists: boolean | null = null;
        let latest: ExperienceRow | null = null;
        if (!updated || updated.length === 0) {
          // The newest version of the row: its updated_at is what Reload and Save anyway are guarded on.
          const { data: row } = await supabase.from("experience_entries").select(EXPERIENCE_COLUMNS).eq("id", editing.rawId).eq("user_id", user.id).maybeSingle();
          latest = (row as ExperienceRow | null) ?? null;
          stillExists = !!row;
        }
        const outcome = editOutcome(updated?.length ?? 0, !!stamp, stillExists);
        if (outcome === "changed_elsewhere" && latest?.updated_at) {
          const newest = latest;
          editGuard.current = conflictFound(editGuard.current, newest.updated_at!);
          let used = false;
          sonnerToast.dismiss("hours-edit-conflict");
          setEditConflict({
            onReload: () => {
              if (used) return;
              used = true;
              setEditConflict(null);
              // Refill the open form from the newest row and guard the next save on its updated_at. Nothing stale stays.
              void (async () => {
                const levels = careTracking ? await fetchCareLevels(user.id) : null;
                editGuard.current = reloadFromLatest(editGuard.current);
                if (levels) setCareLevels(levels);
                setEditing(rowToLog(newest));
                setReseedKey((k) => k + 1);
                void loadLogs();
              })();
            },
            onSaveAnyway: () => {
              if (used) return;
              used = true;
              setEditConflict(null);
              // One save, guarded on the fresh updated_at: it cannot raise this same warning again.
              editGuard.current = saveAnyway(editGuard.current);
              void handleSubmit(v, addReflection).then((ok) => ok && setLogDialogOpen(false));
            },
          });
          return false;
        }
        if (outcome === "deleted") {
          // Deleted elsewhere: a silent "success" here would lose the edit.
          sonnerToast.error("This session was deleted on another device.", {
            duration: 15000,
            action: { label: "Refresh", onClick: () => void loadLogs() },
          });
          return false;
        }
        if (careTracking) await writeCareLevel(editing.rawId, v.care_level);
      } else {
        const { data, error } = await supabase
          .from("experience_entries")
          .insert({ user_id: user.id, ...payload })
          .select("id")
          .single();
        if (error || !data) {
          toast({ title: "Couldn't save session", description: "Try again in a moment.", variant: "destructive" });
          return false;
        }
        if (careTracking) await writeCareLevel(data.id, v.care_level);
        if (addReflection) setReflectFor(`supabase-${data.id}`);
        if (v.opportunity_id) offerSurveyAfterHours(v.opportunity_id, v.organization);
      }
    } else if (isEdit && editing) {
      localUpdate<ActivityLog>(TABLES.ACTIVITY_LOGS, editing.rawId, {
        activity_type: v.activity_type,
        custom_organization_name: v.organization,
        session_date: v.session_date,
        hours: v.hours,
        supervisor_name: v.supervisor_name || null,
        department: v.department || null,
        notes: v.notes || null,
      });
    } else {
      const row = localInsert(TABLES.ACTIVITY_LOGS, {
        activity_type: v.activity_type,
        custom_organization_name: v.organization,
        organization_id: null,
        session_date: v.session_date,
        hours: v.hours,
        supervisor_name: v.supervisor_name || null,
        supervisor_title: null,
        department: v.department || null,
        specialty_area: null,
        notes: v.notes || null,
      });
      if (addReflection) setReflectFor(row.id);
    }

    trackHoursLogged({
      hours: v.hours,
      activity_type: v.activity_type,
      opportunity_id: v.opportunity_id || null,
      action: isEdit ? "edited" : "created",
    });
    const orgName = v.organization.trim();
    // "Same time every week?": offered once per new shift, unless a live schedule already covers that weekday and place.
    const weekday = weekdayOf(v.session_date);
    const alreadyRecurring = shifts.schedules.some(
      (s) =>
        s.weekday === weekday &&
        (!s.ends_on || s.ends_on >= localDate()) &&
        (s.opportunity_id && v.opportunity_id ? s.opportunity_id === v.opportunity_id : normalizeOrgName(s.organization_name) === normalizeOrgName(orgName)),
    );
    const recurring =
      signedIn && !isEdit && shifts.available && !alreadyRecurring && orgName
        ? {
            label: "Make it recurring",
            onClick: () => {
              setEditingSchedule(null);
              setSchedulePrefill({
                organization: orgName,
                opportunity_id: v.opportunity_id || null,
                activity_type: v.activity_type,
                care_level: v.care_level || null,
                weekday,
                hours: v.hours,
                starts_on: v.session_date,
              });
              setScheduleSource("logged_shift");
              setScheduleOpen(true);
            },
          }
        : null;
    if (signedIn && !isEdit && shouldOfferTrackerAdd(orgName, !!v.opportunity_id, trackerRows.map((r) => r.name))) {
      // One small follow-up for a place that is not on the tracker yet: it adds the student's own tracker row.
      const add = {
        label: `Add ${orgName.length > 28 ? `${orgName.slice(0, 27)}…` : orgName} to your tracker`,
        onClick: () => void trackerActions.addCustom(orgName).then((ok) => ok && sonnerToast.success("Added to your tracker")),
      };
      sonnerToast.success("Hours logged", recurring ? { duration: 12000, description: "Same time every week?", action: recurring, cancel: add } : { duration: 8000, action: add });
    } else if (signedIn && !isEdit && !isPremium) {
      const q = new URLSearchParams({ date: v.session_date, site: orgName });
      if (v.opportunity_id) q.set("opp", v.opportunity_id);
      const journal = { label: "Open journal", onClick: () => navigate(`/journal?${q.toString()}`) };
      sonnerToast.success(
        recurring ? "Hours logged" : "Hours logged. Write down what you saw?",
        recurring ? { duration: 12000, description: "Same time every week?", action: recurring, cancel: journal } : { duration: 8000, action: journal },
      );
    } else if (recurring) {
      sonnerToast.success("Hours logged", { duration: 12000, description: "Same time every week?", action: recurring });
    } else {
      toast({ title: isEdit ? "Session updated" : "Hours logged" });
    }
    setEditing(null);
    refreshDerived();
    await loadLogs();
    await loadCareLevels();
    return true;
  };

  /** Deletes right away and offers Undo (re-inserts the same row, including its PCE/HCE tag). */
  const deleteSession = async (target: EnrichedLog) => {
    let restore: (() => Promise<boolean>) | null = null;
    if (target.source === "supabase" && user) {
      const level = careLevels.get(target.rawId) ?? null;
      const { data: removed, error } = await supabase
        .from("experience_entries")
        .delete()
        .eq("id", target.rawId)
        .eq("user_id", user.id)
        .select();
      if (error) {
        toast({ title: "Couldn't delete session", variant: "destructive" });
        return;
      }
      const row = removed?.[0];
      restore = async () => {
        if (!row) return false;
        const { error: reinsertError } = await supabase.from("experience_entries").insert(row);
        if (reinsertError) return false;
        if (level) await saveCareLevel(user.id, target.rawId, level);
        refreshDerived();
        await loadLogs();
        await loadCareLevels();
        return true;
      };
    } else {
      const logRow = localSelect<ActivityLog>(TABLES.ACTIVITY_LOGS).find((l) => l.id === target.rawId);
      const reflRow = target.reflection;
      localDelete(TABLES.ACTIVITY_LOGS, target.rawId);
      if (reflRow) localDelete(TABLES.REFLECTIONS, reflRow.id);
      restore = async () => {
        if (!logRow) return false;
        localInsert(TABLES.ACTIVITY_LOGS, logRow);
        if (reflRow) localInsert(TABLES.REFLECTIONS, reflRow);
        await loadLogs();
        return true;
      };
    }
    trackHoursLogged({
      hours: target.hours,
      activity_type: target.activity_type,
      opportunity_id: target.organization_id,
      action: "deleted",
    });
    offerUndo(`Deleted ${hoursPhrase(target.hours)} at ${target.organization} on ${dateLabel(target.session_date)}.`, restore);
    refreshDerived();
    await loadLogs();
  };

  /** Combine two place names: every session of `from` takes the name (and saved-place link) of `to`. */
  const mergePlaces = async (from: PlaceTotal, toKey: string) => {
    const plan = planPlaceMerge(all, from.key, toKey);
    if (!plan) return;
    if (signedIn && user) {
      const patch = plan.opportunityId
        ? { opportunity_id: plan.opportunityId, custom_organization_name: null }
        : { opportunity_id: null, custom_organization_name: plan.name };
      const { error } = await supabase.from("experience_entries").update(patch).in("id", plan.ids).eq("user_id", user.id);
      if (error) {
        toast({ title: "Couldn't merge those places", description: "Nothing was changed. Try again in a moment.", variant: "destructive" });
        return;
      }
    } else {
      for (const id of plan.ids) localUpdate<ActivityLog>(TABLES.ACTIVITY_LOGS, id, { custom_organization_name: plan.name });
    }
    toast({ title: `Merged into ${plan.name}` });
    refreshDerived();
    await loadLogs();
  };

  const handleReflectionSubmit = async (data: {
    what_happened: string;
    what_stood_out: string;
    what_learned: string;
    is_meaningful: boolean;
  }) => {
    const logId = reflectFor;
    if (!logId) return;
    if (logId.startsWith("supabase-") && user) {
      const combined = [data.what_happened, data.what_stood_out, data.what_learned].filter(Boolean).join(" — ");
      // Notes typed in the Log hours dialog live in the same field: add to them, never replace them.
      const existing = (all.find((l) => l.id === logId)?.notes ?? "").trim();
      const moment = existing && combined && !existing.includes(combined) ? `${existing}\n\n${combined}` : combined || existing;
      const { error } = await supabase
        .from("experience_entries")
        .update({ moment: moment || null })
        .eq("id", logId.replace("supabase-", ""))
        .eq("user_id", user.id);
      if (error) {
        toast({ title: "Couldn't save reflection", description: "Try again in a moment.", variant: "destructive" });
        return;
      }
    } else {
      localInsert(TABLES.REFLECTIONS, {
        activity_log_id: logId,
        what_happened: data.what_happened,
        what_stood_out: data.what_stood_out,
        what_learned: data.what_learned,
        is_meaningful: data.is_meaningful,
        competency_tags: [],
      });
    }
    setReflectFor(null);
    toast({ title: "Reflection saved" });
    refreshDerived();
    await loadLogs();
  };

  // ── Derived ────────────────────────────────────────────────────────────────

  const all = useMemo(() => logs ?? [], [logs]);
  const totalHours = all.reduce((s, l) => s + l.hours, 0);
  // "All places" / "Unspecified place" hold hours but are not a place.
  const orgCount = new Set(all.filter((l) => !isGenericPlace(l.organization)).map((l) => l.organization.toLowerCase())).size;
  const last30 = useMemo(() => {
    const since = new Date();
    since.setDate(since.getDate() - 30);
    const k = since.toLocaleDateString("en-CA");
    return all.reduce((s, l) => (l.session_date >= k ? s + l.hours : s), 0);
  }, [all]);
  const heatEntries = useMemo(() => all.map((l) => ({ id: l.id, date: l.session_date, hours: l.hours })), [all]);

  const breakdown = useMemo(() => {
    const m = new Map<string, number>();
    all.forEach((l) => m.set(l.activity_type, (m.get(l.activity_type) ?? 0) + l.hours));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [all]);

  const filtered = useMemo(() => {
    let r = all;
    if (filterType !== "all") r = r.filter((l) => l.activity_type === filterType);
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      r = r.filter(
        (l) =>
          l.organization.toLowerCase().includes(q) ||
          (l.notes ?? "").toLowerCase().includes(q) ||
          (l.department ?? "").toLowerCase().includes(q) ||
          (l.supervisor_name ?? "").toLowerCase().includes(q),
      );
    }
    return r;
  }, [all, filterType, searchQuery]);

  const allPlaceTotals = useMemo(() => groupHoursByPlace(all), [all]);
  const placeTotals = useMemo(() => allPlaceTotals.filter((p) => !isGenericPlace(p.name)), [allPlaceTotals]);
  const unplacedHours = useMemo(() => Math.round(allPlaceTotals.filter((p) => isGenericPlace(p.name)).reduce((s, p) => s + p.hours, 0) * 100) / 100, [allPlaceTotals]);
  const ownClinicNames = useMemo(() => trackerRows.filter((r) => r.kind === "custom").map((r) => r.name), [trackerRows]);
  // Places for the Place fields: saved, then own clinics, then where hours were already logged (so a student with nothing saved still gets suggestions).
  const recentPlaces = useMemo(() => all.map((l) => ({ organization: l.organization, date: l.session_date })), [all]);
  const placeHints = useMemo(
    () => placeSuggestions(trackedOpportunities.map((t) => t.name), ownClinicNames, recentPlaces),
    [trackedOpportunities, ownClinicNames, recentPlaces],
  );
  const logDialogExtraNames = useMemo(() => {
    const saved = new Set(trackedOpportunities.map((t) => normalizeOrgName(t.name)));
    return placeHints.names.filter((n) => !saved.has(normalizeOrgName(n)));
  }, [placeHints, trackedOpportunities]);

  const usedTypes = useMemo(() => new Set(all.map((l) => l.activity_type)), [all]);

  // ── Application summary ────────────────────────────────────────────────────

  const summaryGroups = useMemo(() => {
    const entries: SummaryEntry[] = all.map((l) => ({
      id: l.rawId,
      organization: l.organization,
      organization_id: l.organization_id,
      activity_type: l.activity_type,
      care_level: l.source === "supabase" ? careLevels.get(l.rawId) ?? null : null,
      session_date: l.session_date,
      hours: l.hours,
      supervisor_name: l.supervisor_name,
      notes: l.notes || (l.reflection ? [l.reflection.what_happened, l.reflection.what_stood_out, l.reflection.what_learned].filter(Boolean).join(" — ") : null),
    }));
    return buildApplicationSummary(entries, shifts.schedules, sys.name, localDate());
  }, [all, careLevels, shifts.schedules, sys.name]);

  const summaryAddContact = async (g: SummaryGroup, name: string): Promise<boolean> => {
    if (signedIn && user) {
      const { error } = await supabase.from("experience_entries").update({ supervisor_name: name }).in("id", g.entryIdsWithoutContact).eq("user_id", user.id);
      if (error) return false;
    } else {
      for (const id of g.entryIdsWithoutContact) localUpdate<ActivityLog>(TABLES.ACTIVITY_LOGS, id, { supervisor_name: name });
    }
    refreshDerived();
    await loadLogs();
    return true;
  };

  const summaryTagCare = async (g: SummaryGroup, level: CareLevel): Promise<boolean> => {
    if (!user) return false;
    const results = await Promise.all(g.entryIdsUntagged.map((id) => saveCareLevel(user.id, id, level)));
    await loadCareLevels();
    return results.every(Boolean);
  };

  const summarySetEnd = async (g: SummaryGroup, date: string): Promise<boolean> => {
    if (!user) return false;
    const names = new Set(g.entryIds.length ? [normalizeOrgName(g.name)] : []);
    const mine = shifts.schedules.filter(
      (s) =>
        !s.paused &&
        !s.ends_on &&
        (s.opportunity_id && g.opportunityId ? s.opportunity_id === g.opportunityId : names.has(normalizeOrgName(s.organization_name))),
    );
    if (mine.length === 0 || mine.some((s) => date < s.starts_on)) {
      sonnerToast.error("The end date can't be before the shift started.");
      return true;
    }
    const results = await Promise.all(mine.map((s) => updateSchedule(user.id, s.id, { ends_on: date })));
    await shifts.refresh();
    return results.every(Boolean);
  };

  // ── Exports ────────────────────────────────────────────────────────────────

  const exportCsv = () => {
    // Same columns the Import dialog reads back (period for totals, care level, place as stored), so the file is a real backup.
    const csv = hoursToCsv(
      all.map((l) => ({
        entry_date: l.session_date,
        organization: l.organization,
        activity_type: l.activity_type,
        hours: l.hours,
        supervisor_name: l.supervisor_name,
        care_level: l.source === "supabase" ? careLevels.get(l.rawId) ?? null : null,
        notes: l.notes,
      })),
      { categoryHeader: isAmcas ? "AMCAS experience type" : "Experience category", category: (r) => amcasCategory(r.activity_type), careColumn: careTracking },
    );
    download(`clinical-hours-${new Date().toLocaleDateString("en-CA")}.csv`, csv, "text/csv;charset=utf-8");
  };

  const exportAmcas = () => {
    const lines: string[] = [
      isAmcas ? "AMCAS WORK & ACTIVITIES SUMMARY" : `${sys.named ? `${sys.name} ` : ""}EXPERIENCES SUMMARY`,
      `Generated ${new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`,
      `Total hours: ${formatHours(totalHours)}  ·  Sessions: ${all.length}`,
      "",
    ];
    const byOrg = new Map<string, EnrichedLog[]>();
    all.forEach((l) => {
      const k = `${l.organization}|${l.activity_type}`;
      byOrg.set(k, [...(byOrg.get(k) ?? []), l]);
    });
    let n = 1;
    byOrg.forEach((entries) => {
      const first = entries[0];
      const hrs = entries.reduce((s, e) => s + e.hours, 0);
      const dates = entries.map((e) => e.session_date).sort();
      const range =
        dates.length > 1
          ? `${dateLabel(dates[0], { month: "short", year: "numeric" })} – ${dateLabel(dates[dates.length - 1], { month: "short", year: "numeric" })}`
          : dateLabel(dates[0]);
      lines.push("────────────────────────────────────────");
      lines.push(`EXPERIENCE ${n++}: ${first.organization}`);
      lines.push(`Experience type: ${amcasCategory(first.activity_type)}`);
      lines.push(`Total hours: ${formatHours(hrs)}  ·  Dates: ${range}  ·  Sessions: ${entries.length}`);
      const sups = [...new Set(entries.map((e) => e.supervisor_name).filter(Boolean))];
      if (sups.length) lines.push(`Contact / supervisor: ${sups.join(", ")}`);
      const notes = entries.filter((e) => e.reflection?.what_happened || e.notes).slice(0, 5);
      if (notes.length) {
        lines.push("", "Notes and reflections:");
        notes.forEach((e) => {
          lines.push(`  • ${dateLabel(e.session_date)} (${formatHours(e.hours)}h)`);
          const text = e.reflection ? [e.reflection.what_happened, e.reflection.what_stood_out, e.reflection.what_learned].filter(Boolean).join(" — ") : e.notes;
          if (text) lines.push(`    ${text.slice(0, 400)}`);
        });
      }
      lines.push("");
    });
    lines.push(`Check the current ${sys.name} instructions for exact format and character limits.`);
    lines.push(`Exported from ClinicalHours — ${SITE_URL}/hours`);
    download(`${activitiesFileName(sys)}-${new Date().toLocaleDateString("en-CA")}.txt`, lines.join("\n"), "text/plain;charset=utf-8");
  };

  const openNew = () => {
    setEditing(null);
    setPrefill(null);
    setPrefillNote(null);
    setLogDialogOpen(true);
  };

  /** New session with the most recent shift's place, activity and hours; the date is today. */
  const openDuplicateLast = () => {
    const last = lastShift(all);
    if (!last) return;
    const saved = !!last.organization_id && trackedOpportunities.some((t) => t.id === last.organization_id);
    setEditing(null);
    setPrefill({
      activity_type: last.activity_type,
      opportunity_id: saved ? last.organization_id! : "",
      organization: saved ? "" : last.organization,
      hours: last.hours,
      care_level: (last.source === "supabase" && careLevels.get(last.rawId)) || "",
    });
    setPrefillNote("Copied from your last shift. Date set to today.");
    setLogDialogOpen(true);
  };

  const openEdit = (log: EnrichedLog) => {
    setEditing(log);
    editGuard.current = beginEdit(null);
    setLogDialogOpen(true);
    // The row's version when the edit begins, read now (not from the list, which may be a little stale).
    if (log.source === "supabase" && user) {
      void supabase
        .from("experience_entries")
        .select("updated_at")
        .eq("id", log.rawId)
        .eq("user_id", user.id)
        .maybeSingle()
        .then(({ data }) => {
          if (data?.updated_at) editGuard.current = beginEdit(data.updated_at);
        });
    }
  };

  const editInitial = useMemo<Partial<HourLogValues> | null>(
    () =>
      editing
        ? {
            activity_type: editing.activity_type,
            organization: editing.organization,
            opportunity_id: editing.organization_id ?? "",
            session_date: editing.session_date,
            hours: editing.hours,
            supervisor_name: editing.supervisor_name ?? "",
            department: editing.department ?? "",
            notes: editing.notes ?? "",
            care_level: (editing.source === "supabase" && careLevels.get(editing.rawId)) || "",
          }
        : null,
    [editing, careLevels],
  );

  const rowActions = (log: EnrichedLog) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label={`Actions for ${log.organization} on ${dateLabel(log.session_date)}`}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => openEdit(log)}>
          <Pencil className="mr-2 h-4 w-4" /> Edit
        </DropdownMenuItem>
        {isPremium && !log.reflection && log.source === "local" && (
          <DropdownMenuItem onSelect={() => setReflectFor(log.id)}>
            <BookOpen className="mr-2 h-4 w-4" /> Add reflection
          </DropdownMenuItem>
        )}
        {isPremium && log.source === "supabase" && !log.notes && (
          <DropdownMenuItem onSelect={() => setReflectFor(log.id)}>
            <BookOpen className="mr-2 h-4 w-4" /> Add reflection
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => void deleteSession(log)} className="text-destructive focus:text-destructive">
          <Trash2 className="mr-2 h-4 w-4" /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const details = (log: EnrichedLog) => (
    <div className="max-w-prose space-y-3 text-ui">
      {log.reflection ? (
        <div className="inset-text space-y-2">
          <p className="font-semibold text-foreground">
            Reflection
            {log.reflection.is_meaningful && <span className="ml-2 font-normal text-muted-foreground">· Marked as meaningful</span>}
          </p>
          {log.reflection.what_happened && <p className="text-foreground">{log.reflection.what_happened}</p>}
          {log.reflection.what_stood_out && <p className="text-foreground">{log.reflection.what_stood_out}</p>}
          {log.reflection.what_learned && <p className="text-foreground">{log.reflection.what_learned}</p>}
        </div>
      ) : null}
      {log.notes && <p className="whitespace-pre-wrap text-foreground">{log.notes}</p>}
      <p className="text-meta text-muted-foreground">
        {[log.supervisor_name && `Supervisor: ${log.supervisor_name}`, log.department && `Department: ${log.department}`, isAmcas && `AMCAS type: ${amcasCategory(log.activity_type)}`]
          .filter(Boolean)
          .join("  ·  ")}
      </p>
    </div>
  );

  const loading = logs === null;

  return (
    <PageShell>
      <SEO
        title="Free Clinical Hours Tracker"
        description="Log clinical volunteering, shadowing and patient-care hours for free. See your progress on a calendar heatmap and export an AMCAS-ready activity summary or CSV."
        path="/hours"
        jsonLd={[
          {
            "@context": "https://schema.org",
            "@type": "WebApplication",
            name: "ClinicalHours Clinical Hours Tracker",
            url: `${SITE_URL}/hours`,
            applicationCategory: "EducationalApplication",
            operatingSystem: "Web",
            offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
            description: "Free tracker for pre-med, pre-PA and pre-nursing clinical hours with AMCAS export.",
          },
        ]}
      />

      <PageHeader
        title="Your hours"
        description="Add a shift when you finish it, while the place and what you did are fresh."
        actions={
          <>
            {all.length > 0 && (
              <Button variant="outline" onClick={() => setSummaryOpen(true)}>
                <FileText className="mr-1.5 h-4 w-4" aria-hidden /> Application summary
              </Button>
            )}
            {all.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline">
                    <Download className="mr-1.5 h-4 w-4" aria-hidden /> Export <ChevronDown className="ml-1 h-3.5 w-3.5" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuItem onSelect={exportAmcas}>
                    <FileText className="mr-2 h-4 w-4" />
                    <span>
                      {sys.named ? sys.name : "Experience"} summary <span className="text-muted-foreground">(.txt)</span>
                    </span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={exportCsv}>
                    <FileSpreadsheet className="mr-2 h-4 w-4" />
                    <span>
                      Spreadsheet <span className="text-muted-foreground">(.csv)</span>
                    </span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {all.length > 0 && (
              <Button variant="outline" onClick={() => { trackFeature("hours", "duplicate_last_shift"); openDuplicateLast(); }}>
                <Copy className="mr-1.5 h-4 w-4" aria-hidden /> Duplicate last shift
              </Button>
            )}
            <Button variant={all.length === 0 && !loading ? "default" : "outline"} onClick={() => setImportOpen(true)}>
              <Upload className="mr-1.5 h-4 w-4" aria-hidden /> Import
            </Button>
            <Button onClick={openNew} variant={all.length === 0 && !loading ? "outline" : "default"}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Log hours
            </Button>
          </>
        }
      />

      {path === "high_school" && <UnderEighteenTip className="mb-6" />}

      {!signedIn && (
        <Callout className="mb-12">
          <p className="text-ui">
            Your log is only saved in this browser. If you clear your history or switch laptops, it's gone.{" "}
            <Link to="/auth?mode=signup&redirect=/hours" className="link font-medium">
              Create a free account to keep it
            </Link>
          </p>
        </Callout>
      )}

      {signedIn && shifts.available && (
        <div className="mb-12 space-y-8">
          <ShiftsToConfirmCard onChanged={() => void loadLogs()} />
          <RecurringShiftsSection
            schedules={shifts.schedules}
            pending={shifts.pending}
            onAdd={() => {
              setEditingSchedule(null);
              setSchedulePrefill(null);
              setScheduleSource("hours_page");
              setScheduleOpen(true);
            }}
            onEdit={(s) => {
              setEditingSchedule(s);
              setScheduleOpen(true);
            }}
            onChanged={shifts.refresh}
          />
        </div>
      )}

      {loading ? (
        <div className="space-y-12">
          <div className="flex items-center gap-8">
            <Skeleton className="h-[152px] w-[152px] shrink-0 rounded-full" />
            <div className="flex-1 space-y-3">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          </div>
          <TableSkeleton rows={6} cols={4} />
        </div>
      ) : loadError && all.length === 0 ? (
        <EmptyState
          headingLevel="h2"
          title="Couldn't load your hours"
          description="Your data is safe."
          action={<Button onClick={() => void loadLogs()}>Try again</Button>}
        />
      ) : all.length === 0 ? (
        <EmptyState
          headingLevel="h2"
          title="No hours logged yet"
          description={`Already tracking hours somewhere? Bring them in, it takes about a minute. Or add a shift: date, place, how long. It's the same detail ${sys.name} asks for later.`}
          action={
            <>
              <Button onClick={() => setImportOpen(true)}>Import my hours</Button>
              <Button variant="outline" onClick={openNew}>Log a shift</Button>
              <Button asChild variant="outline">
                <Link to="/opportunities">Find a place to volunteer</Link>
              </Button>
            </>
          }
        />
      ) : (
        <div className="space-y-12">
          {loadError && (
            <Callout>
              <p className="text-ui">
                Couldn't refresh your hours. Your data is safe.{" "}
                <button type="button" className="link font-medium" onClick={() => void loadLogs()}>
                  Try again
                </button>
              </p>
            </Callout>
          )}
          {/* Summary: ring + total + secondary stats, then the category legend */}
          <section aria-labelledby="summary-title" className="grid gap-8 lg:grid-cols-12">
            <h2 id="summary-title" className="sr-only">
              Summary
            </h2>
            <div className="space-y-6 lg:col-span-7">
              <div className="flex items-center gap-6 sm:gap-8">
                <HoursRing segments={breakdown} total={totalHours} size={112} showTotal={false} className="shrink-0" />
                <Stat size="hero" value={formatHours(totalHours)} label="Total hours" />
              </div>
              <div>
                <StatRow>
                  <Stat value={all.length} label={all.length === 1 ? "Session" : "Sessions"} />
                  <Stat value={orgCount} label={orgCount === 1 ? "Place" : "Places"} />
                  <Stat value={formatHours(last30)} label="Hours, last 30 days" />
                </StatRow>
                {careTracking && <CareLevelTotals logs={all} levels={careLevels} />}
              </div>
            </div>
            <div className="lg:col-span-5">
              <h3 className="mb-2 text-ui font-semibold text-foreground">By kind of hours</h3>
              <ul className="divide-y divide-border border-y border-border">
                {breakdown.map(([type, hrs]) => (
                  <li key={type} className="flex items-center justify-between gap-3 py-2 text-ui">
                    <span className="flex min-w-0 items-center gap-2 text-foreground">
                      <span className={cn("h-2.5 w-2.5 shrink-0 rounded-[2px]", HOUR_TYPE_COLOR[type] ?? "bg-border-strong")} aria-hidden />
                      <span className="truncate">{hourTypeLabel(type)}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-foreground">
                      {formatHours(hrs)} <span className="text-muted-foreground">hrs</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Per-place totals. Collapsed: the page is already long. */}
          <section aria-labelledby="places-title">
            <details className="group rounded-lg border border-border bg-surface">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                <h2 id="places-title" className="font-sans text-h4 font-semibold text-foreground">
                  Hours by place <span className="font-normal text-muted-foreground tabular-nums">({placeTotals.length})</span>
                </h2>
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-180" aria-hidden />
              </summary>
              <ul className="divide-y divide-border border-t border-border">
                {placeTotals.map((p) => (
                  <li key={p.key} className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-ui">
                    <div className="min-w-0">
                      <span className="block truncate font-medium text-foreground">{p.name}</span>
                      <span className="text-meta text-muted-foreground">
                        {p.sessions} {p.sessions === 1 ? "session" : "sessions"} ·{" "}
                        {p.firstDate === p.lastDate
                          ? dateLabel(p.firstDate)
                          : `${dateLabel(p.firstDate, { month: "short", year: "numeric" })} to ${dateLabel(p.lastDate, { month: "short", year: "numeric" })}`}
                      </span>
                    </div>
                    <span className="flex shrink-0 items-baseline gap-3">
                      {placeTotals.length > 1 && (
                        <button
                          type="button"
                          className="link text-meta"
                          aria-label={`Merge ${p.name} into another place`}
                          onClick={() => {
                            setMergeFrom(p);
                            setMergeTo("");
                          }}
                        >
                          Merge
                        </button>
                      )}
                      <span className="font-semibold tabular-nums text-foreground">
                        {formatHours(p.hours)} <span className="font-normal text-muted-foreground">hrs</span>
                      </span>
                    </span>
                  </li>
                ))}
                {unplacedHours > 0 && (
                  <li className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-ui text-muted-foreground">
                    <span>Not tied to one place (for example an imported total)</span>
                    <span className="tabular-nums">{formatHours(unplacedHours)} hrs</span>
                  </li>
                )}
              </ul>
            </details>
          </section>

          <section aria-labelledby="activity-title">
            <h2 id="activity-title" className="mb-1 font-sans text-h4 font-semibold text-foreground">
              Days you logged hours
            </h2>
            <p className="mb-4 text-meta text-muted-foreground">Each square is a day. Darker means more hours.</p>
            <HoursHeatmap entries={heatEntries} weeks={26} className="sm:hidden" />
            <HoursHeatmap entries={heatEntries} weeks={40} className="hidden sm:block" />
          </section>

          {/* Log */}
          <section aria-labelledby="log-title">
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <h2 id="log-title" className="font-sans text-h4 font-semibold text-foreground">
                Every session <span className="font-normal text-muted-foreground tabular-nums">({filtered.length})</span>
              </h2>
              <div className="flex gap-2">
                <div className="relative flex-1 sm:w-56 sm:flex-none">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search sessions"
                    className="pl-9"
                    aria-label="Search sessions"
                  />
                </div>
                <Select value={filterType} onValueChange={setFilterType}>
                  <SelectTrigger className="w-[170px]" aria-label="Filter by activity">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All activities</SelectItem>
                    {HOUR_TYPES.filter((t) => usedTypes.has(t.value)).map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                size="sm"
                title="No sessions match"
                description="Try another search word or switch back to all activities."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery("");
                      setFilterType("all");
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <div className="overflow-hidden rounded-lg border border-border bg-surface">
                {/* Desktop table */}
                <table className="hidden w-full text-ui md:table">
                  <thead className="bg-surface-sunken">
                    <tr className="border-b border-border text-left text-meta text-muted-foreground">
                      <th scope="col" className="px-4 py-2 font-medium">Date</th>
                      <th scope="col" className="px-3 py-2 font-medium">Place</th>
                      <th scope="col" className="px-3 py-2 font-medium">Activity</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">Hours</th>
                      <th scope="col" className="w-14 px-3 py-2"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((log) => {
                      const open = expanded === log.id;
                      const hasDetails = !!(log.notes || log.reflection || log.supervisor_name || log.department);
                      return (
                        <Fragment key={log.id}>
                          <tr className="border-b border-border transition-[background-color] duration-150 last:border-0 hover:bg-accent/60">
                            <td className="whitespace-nowrap px-4 py-2.5 font-mono text-meta tabular-nums text-muted-foreground">{dateLabel(log.session_date)}</td>
                            <td className="max-w-[320px] px-3 py-2.5">
                              {hasDetails ? (
                                <button
                                  type="button"
                                  onClick={() => setExpanded(open ? null : log.id)}
                                  className="flex max-w-full items-center gap-1.5 text-left font-medium text-foreground hover:underline"
                                  aria-expanded={open}
                                >
                                  <span className="truncate">{log.organization}</span>
                                  {(log.reflection || log.notes) && (
                                    <span className="min-w-0 truncate text-meta font-normal text-muted-foreground">
                                      · {log.notes || log.reflection?.what_happened}
                                    </span>
                                  )}
                                  <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150", open && "rotate-180")} aria-hidden />
                                </button>
                              ) : (
                                <span className="block truncate font-medium text-foreground">{log.organization}</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-muted-foreground">{hourTypeLabel(log.activity_type)}</td>
                            <td className="px-3 py-2.5 text-right font-medium tabular-nums text-foreground">{formatHours(log.hours)}</td>
                            <td className="px-3 py-1 text-right">{rowActions(log)}</td>
                          </tr>
                          {open && (
                            <tr className="border-b border-border bg-surface-sunken/60">
                              <td colSpan={5} className="px-4 py-4">
                                {details(log)}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-border bg-surface-sunken">
                      <td colSpan={3} className="px-4 py-2 text-meta font-medium text-muted-foreground">
                        Total shown
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-foreground">
                        {formatHours(filtered.reduce((s, l) => s + l.hours, 0))}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>

                {/* Mobile: date gutter feed */}
                <ul className="divide-y divide-border md:hidden">
                  {filtered.map((log) => {
                    const open = expanded === log.id;
                    return (
                      <li key={log.id} className="px-4 py-3">
                        <div className="flex items-start gap-3">
                          <span className="w-14 shrink-0 pt-0.5 font-mono text-meta tabular-nums text-muted-foreground">
                            {dateLabel(log.session_date, { month: "short", day: "numeric" })}
                          </span>
                          <button
                            type="button"
                            onClick={() => setExpanded(open ? null : log.id)}
                            className="min-w-0 flex-1 text-left"
                            aria-expanded={open}
                          >
                            <span className="block truncate text-ui font-medium text-foreground">{log.organization}</span>
                            <span className="mt-0.5 block text-meta text-muted-foreground">{hourTypeLabel(log.activity_type)}</span>
                            {(log.notes || log.reflection?.what_happened) && !open && (
                              <span className="mt-0.5 block truncate text-meta text-foreground/80">{log.notes || log.reflection?.what_happened}</span>
                            )}
                          </button>
                          <span className="shrink-0 pt-0.5 text-ui font-semibold tabular-nums text-foreground">
                            {formatHours(log.hours)}
                            <span className="ml-0.5 font-normal text-muted-foreground">h</span>
                          </span>
                          <div className="-mr-2 shrink-0">{rowActions(log)}</div>
                        </div>
                        {open && <div className="mt-3 pl-[4.25rem]">{details(log)}</div>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>

          {!isPremium && (
            <p className="text-meta text-muted-foreground">
              Premium can draft your {sys.named ? `${sys.name} ` : ""}experience descriptions from these entries.{" "}
              <Link to="/premium" className="link">
                See what's included
              </Link>
            </p>
          )}
        </div>
      )}

      <LogHoursDialog
        open={logDialogOpen}
        onOpenChange={(o) => {
          setLogDialogOpen(o);
          if (!o) {
            setEditConflict(null);
            setEditing(null);
            setPrefill(null);
            setPrefillNote(null);
          }
        }}
        initial={editInitial}
        prefill={prefill}
        prefillNote={prefillNote}
        trackedOpportunities={trackedOpportunities}
        extraPlaceNames={logDialogExtraNames}
        suggestionLabel={placeHints.label}
        editingId={editing?.id ?? null}
        reseedKey={reseedKey}
        conflict={editConflict}
        canReflect={isPremium}
        showDepartment={!signedIn}
        showCareLevel={careTracking}
        onSubmit={handleSubmit}
        onImportInstead={() => {
          setLogDialogOpen(false);
          setImportOpen(true);
        }}
      />

      <HoursImportDialog open={importOpen} onOpenChange={setImportOpen} source="hours_page" onImported={() => {
          void loadLogs();
          void loadCareLevels();
        }} />

      <ScheduleDialog
        open={scheduleOpen}
        onOpenChange={(o) => {
          setScheduleOpen(o);
          if (!o) {
            setEditingSchedule(null);
            setSchedulePrefill(null);
          }
        }}
        schedule={editingSchedule}
        prefill={schedulePrefill}
        places={trackedOpportunities}
        ownPlaceNames={ownClinicNames}
        recentPlaces={recentPlaces}
        showCareLevel={careTracking}
        source={scheduleSource}
        onSaved={(s, created) => {
          void shifts.refresh();
          if (created && s) sonnerToast.success("Weekly shift set up. It will show up here to confirm each week.");
        }}
      />

      <ApplicationSummaryDialog
        open={summaryOpen}
        onOpenChange={setSummaryOpen}
        groups={summaryGroups}
        systemName={sys.name}
        systemNamed={sys.named}
        careTracking={careTracking}
        onAddContact={summaryAddContact}
        onTagCare={summaryTagCare}
        onSetEnd={signedIn && shifts.available ? summarySetEnd : undefined}
      />

      <Dialog open={!!reflectFor} onOpenChange={(o) => !o && setReflectFor(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Quick reflection</DialogTitle>
            <DialogDescription>Three questions. A sentence each is plenty.</DialogDescription>
          </DialogHeader>
          <ReflectionForm onSubmit={(d) => void handleReflectionSubmit(d)} onClose={() => setReflectFor(null)} />
        </DialogContent>
      </Dialog>

      <Dialog open={!!mergeFrom} onOpenChange={(o) => !o && setMergeFrom(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Merge places</DialogTitle>
            <DialogDescription>
              {mergeFrom ? `Move all ${mergeFrom.sessions} ${mergeFrom.sessions === 1 ? "session" : "sessions"} (${formatHours(mergeFrom.hours)} hrs) from ${mergeFrom.name} into:` : ""}
            </DialogDescription>
          </DialogHeader>
          <Select value={mergeTo} onValueChange={setMergeTo}>
            <SelectTrigger aria-label="Merge into">
              <SelectValue placeholder="Pick a place" />
            </SelectTrigger>
            <SelectContent>
              {placeTotals
                .filter((p) => p.key !== mergeFrom?.key)
                .map((p) => (
                  <SelectItem key={p.key} value={p.key}>
                    {p.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <p className="text-meta text-muted-foreground">
            {mergeFrom && mergeTo ? `${mergeFrom.name} will no longer be listed; its sessions will show as ${placeTotals.find((p) => p.key === mergeTo)?.name}.` : "Dates, hours and notes stay the same."}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setMergeFrom(null)}>
              Cancel
            </Button>
            <Button
              disabled={!mergeTo}
              onClick={() => {
                const from = mergeFrom;
                setMergeFrom(null);
                if (from) void mergePlaces(from, mergeTo);
              }}
            >
              Merge
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
};

export default HourTracker;
