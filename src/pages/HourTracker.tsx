import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  Building2,
  CalendarDays,
  ChevronDown,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/layout/EmptyState";
import { Reveal } from "@/components/layout/Reveal";
import { TableSkeleton } from "@/components/layout/Skeletons";
import { SEO } from "@/components/SEO";
import { LogHoursDialog, type HourLogValues } from "@/components/LogHoursDialog";
import { HoursHeatmap } from "@/components/dashboard/HoursHeatmap";
import { BentoCard } from "@/components/dashboard/BentoCard";
import { HOUR_TYPES, HOUR_TYPE_COLOR, amcasCategory, hourTypeLabel } from "@/components/dashboard/hourTypes";
import { formatHours } from "@/components/dashboard/goals";
import { useAuth } from "@/hooks/useAuth";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { localDelete, localInsert, localSelect, localUpdate, TABLES } from "@/lib/localStore";
import { trackHoursLogged } from "@/lib/tracking";
import { SITE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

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

const dateLabel = (d: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) =>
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

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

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
        <Textarea id="refl-1" className="mt-1.5" rows={3} placeholder="Describe what you did and observed…" value={whatHappened} onChange={(e) => setWhatHappened(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="refl-2">What stood out or surprised you?</Label>
        <Textarea id="refl-2" className="mt-1.5" rows={3} placeholder="A moment or interaction that stuck with you…" value={whatStoodOut} onChange={(e) => setWhatStoodOut(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="refl-3">What did you learn about medicine, patients or yourself?</Label>
        <Textarea id="refl-3" className="mt-1.5" rows={3} placeholder="A takeaway or insight…" value={whatLearned} onChange={(e) => setWhatLearned(e.target.value)} />
      </div>
      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-premium/20 bg-premium/[0.06] p-3">
        <Switch checked={isMeaningful} onCheckedChange={setIsMeaningful} />
        <span>
          <span className="block text-sm font-medium text-foreground">Mark as a meaningful moment</span>
          <span className="block text-xs text-muted-foreground">Prioritised for AMCAS Most Meaningful descriptions.</span>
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

const HourTracker = () => {
  const { user, isGuest } = useAuth();
  const { isPremium } = usePremiumStatus();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const signedIn = !!user && !isGuest;

  const [logs, setLogs] = useState<EnrichedLog[] | null>(null);
  const [trackedOpportunities, setTrackedOpportunities] = useState<Array<{ id: string; name: string }>>([]);
  const [logDialogOpen, setLogDialogOpen] = useState(false);
  const [editing, setEditing] = useState<EnrichedLog | null>(null);
  const [deleting, setDeleting] = useState<EnrichedLog | null>(null);
  const [reflectFor, setReflectFor] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState("all");

  const loadLogs = useCallback(async () => {
    if (signedIn && user) {
      const { data, error } = await supabase
        .from("experience_entries")
        .select("id, opportunity_id, entry_date, hours, moment, custom_organization_name, activity_type, supervisor_name, opportunities:opportunity_id (name)")
        .eq("user_id", user.id)
        .order("entry_date", { ascending: false });

      if (error) {
        toast({ title: "Couldn't load your hours", description: "Please try again.", variant: "destructive" });
        setLogs([]);
        return;
      }

      setLogs(
        (data ?? []).map((row) => {
          const oppName = (row.opportunities as { name?: string } | null)?.name;
          const text = row.moment || "";
          return {
            id: `supabase-${row.id}`,
            rawId: row.id,
            source: "supabase" as const,
            organization_id: row.opportunity_id,
            organization: oppName || row.custom_organization_name || "Unnamed organization",
            activity_type: row.activity_type || "clinical_volunteering",
            session_date: row.entry_date,
            hours: Number(row.hours) || 0,
            supervisor_name: row.supervisor_name || null,
            department: null,
            notes: text || null,
            reflection: null,
          };
        }),
      );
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

  useEffect(() => {
    if (!signedIn || !user) {
      setTrackedOpportunities([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("saved_opportunities")
        .select("opportunity_id, opportunities!inner(name)")
        .eq("user_id", user.id);
      if (error || cancelled) return;
      setTrackedOpportunities(
        (data ?? []).map((row) => ({
          id: row.opportunity_id,
          name: (row.opportunities as { name?: string } | null)?.name || "Saved opportunity",
        })),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [signedIn, user]);

  // /hours?log=1 opens the log dialog (used by dashboard and nav shortcuts).
  useEffect(() => {
    if (searchParams.get("log") === "1") {
      setEditing(null);
      setLogDialogOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete("log");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // ── Mutations ──────────────────────────────────────────────────────────────

  const handleSubmit = async (v: HourLogValues, addReflection: boolean): Promise<boolean> => {
    const isEdit = !!editing;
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
        const { error } = await supabase.from("experience_entries").update(payload).eq("id", editing.rawId).eq("user_id", user.id);
        if (error) {
          toast({ title: "Couldn't save changes", description: "Please try again.", variant: "destructive" });
          return false;
        }
      } else {
        const { data, error } = await supabase
          .from("experience_entries")
          .insert({ user_id: user.id, ...payload })
          .select("id")
          .single();
        if (error || !data) {
          toast({ title: "Couldn't save session", description: "Please try again.", variant: "destructive" });
          return false;
        }
        if (addReflection) setReflectFor(`supabase-${data.id}`);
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
    toast({ title: isEdit ? "Session updated" : "Hours logged" });
    setEditing(null);
    await loadLogs();
    return true;
  };

  const confirmDelete = async () => {
    const target = deleting;
    if (!target) return;
    setDeleting(null);
    if (target.source === "supabase" && user) {
      const { error } = await supabase.from("experience_entries").delete().eq("id", target.rawId).eq("user_id", user.id);
      if (error) {
        toast({ title: "Couldn't delete session", variant: "destructive" });
        return;
      }
    } else {
      localDelete(TABLES.ACTIVITY_LOGS, target.rawId);
      if (target.reflection) localDelete(TABLES.REFLECTIONS, target.reflection.id);
    }
    trackHoursLogged({
      hours: target.hours,
      activity_type: target.activity_type,
      opportunity_id: target.organization_id,
      action: "deleted",
    });
    toast({ title: "Session deleted" });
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
      const { error } = await supabase
        .from("experience_entries")
        .update({ moment: combined || null })
        .eq("id", logId.replace("supabase-", ""))
        .eq("user_id", user.id);
      if (error) {
        toast({ title: "Couldn't save reflection", description: "Please try again.", variant: "destructive" });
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
    await loadLogs();
  };

  // ── Derived ────────────────────────────────────────────────────────────────

  const all = useMemo(() => logs ?? [], [logs]);
  const totalHours = all.reduce((s, l) => s + l.hours, 0);
  const orgCount = new Set(all.map((l) => l.organization.toLowerCase())).size;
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

  const usedTypes = useMemo(() => new Set(all.map((l) => l.activity_type)), [all]);

  // ── Exports ────────────────────────────────────────────────────────────────

  const exportCsv = () => {
    const header = ["Date", "Organization", "Activity", "AMCAS experience type", "Hours", "Supervisor", "Notes"];
    const rows = [...all]
      .sort((a, b) => a.session_date.localeCompare(b.session_date))
      .map((l) => [l.session_date, l.organization, hourTypeLabel(l.activity_type), amcasCategory(l.activity_type), l.hours, l.supervisor_name ?? "", l.notes ?? ""]);
    const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
    download(`clinical-hours-${new Date().toLocaleDateString("en-CA")}.csv`, csv, "text/csv;charset=utf-8");
  };

  const exportAmcas = () => {
    const lines: string[] = [
      "AMCAS WORK & ACTIVITIES SUMMARY",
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
    lines.push("Check the current AMCAS instructions for exact format and character limits.");
    lines.push(`Exported from ClinicalHours — ${SITE_URL}/hours`);
    download(`amcas-activities-${new Date().toLocaleDateString("en-CA")}.txt`, lines.join("\n"), "text/plain;charset=utf-8");
  };

  const openNew = () => {
    setEditing(null);
    setLogDialogOpen(true);
  };

  const openEdit = (log: EnrichedLog) => {
    setEditing(log);
    setLogDialogOpen(true);
  };

  const editInitial = useMemo<Partial<HourLogValues> | null>(
    () =>
      editing
        ? {
            activity_type: editing.activity_type,
            organization: editing.organization_id ? "" : editing.organization,
            opportunity_id: editing.organization_id ?? "",
            session_date: editing.session_date,
            hours: editing.hours,
            supervisor_name: editing.supervisor_name ?? "",
            department: editing.department ?? "",
            notes: editing.notes ?? "",
          }
        : null,
    [editing],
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
        <DropdownMenuItem onSelect={() => setDeleting(log)} className="text-destructive focus:text-destructive">
          <Trash2 className="mr-2 h-4 w-4" /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const details = (log: EnrichedLog) => (
    <div className="space-y-3 text-sm">
      {log.reflection ? (
        <div className="space-y-2 rounded-xl border border-border bg-surface-raised/50 p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <BookOpen className="h-3.5 w-3.5 text-brand-soft" aria-hidden /> Reflection
            {log.reflection.is_meaningful && <span className="ml-1 rounded-full bg-premium/15 px-2 py-0.5 text-[11px] font-medium text-premium">Meaningful</span>}
          </p>
          {log.reflection.what_happened && <p className="text-foreground">{log.reflection.what_happened}</p>}
          {log.reflection.what_stood_out && <p className="text-muted-foreground">{log.reflection.what_stood_out}</p>}
          {log.reflection.what_learned && <p className="text-muted-foreground">{log.reflection.what_learned}</p>}
        </div>
      ) : null}
      {log.notes && <p className="whitespace-pre-wrap text-muted-foreground">{log.notes}</p>}
      <p className="text-xs text-muted-foreground">
        {[log.supervisor_name && `Supervisor: ${log.supervisor_name}`, log.department && `Department: ${log.department}`, `AMCAS: ${amcasCategory(log.activity_type)}`]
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
        eyebrow="Hour tracker"
        title="Clinical hours tracker"
        description="Log every shift, shadowing day and volunteer session. Export an AMCAS-ready summary whenever you need it."
        actions={
          <>
            {all.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="gap-1.5">
                    <Download className="h-4 w-4" aria-hidden /> Export <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuItem onSelect={exportAmcas}>
                    <FileText className="mr-2 h-4 w-4" />
                    <span>
                      AMCAS summary <span className="text-muted-foreground">(.txt)</span>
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
            <Button onClick={openNew} className="gap-1.5">
              <Plus className="h-4 w-4" aria-hidden /> Log hours
            </Button>
          </>
        }
      />

      {!signedIn && (
        <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-primary/20 bg-primary/[0.06] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Your log is saved in this browser.</span> Create a free account to keep it safe and sync it across devices.
          </p>
          <Button asChild size="sm" variant="outline" className="shrink-0">
            <Link to="/auth?mode=signup&redirect=/hours">Create free account</Link>
          </Button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="surface h-[92px] rounded-2xl" />
            ))}
          </div>
          <TableSkeleton rows={6} cols={4} />
        </div>
      ) : all.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="Start your clinical hours log"
          description="Most competitive medical school applicants document 100 to 200+ clinical hours. Log your first session now; it takes 30 seconds."
          action={
            <>
              <Button onClick={openNew} className="gap-1.5">
                <Plus className="h-4 w-4" aria-hidden /> Log your first hours
              </Button>
              <Button asChild variant="outline">
                <Link to="/opportunities">Find opportunities</Link>
              </Button>
            </>
          }
        />
      ) : (
        <Reveal immediate className="space-y-4">
          {/* Stats */}
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { icon: Clock, label: "Total hours", value: formatHours(totalHours) },
              { icon: CalendarDays, label: "Sessions", value: String(all.length) },
              { icon: Building2, label: "Organizations", value: String(orgCount) },
              { icon: TrendingUp, label: "Last 30 days", value: `${formatHours(last30)} h` },
            ].map((s) => (
              <div key={s.label} className="surface rounded-2xl p-4 sm:p-5">
                <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <s.icon className="h-3.5 w-3.5 text-brand-soft" aria-hidden /> {s.label}
                </dt>
                <dd className="mt-1.5 font-display text-2xl font-bold tabular-nums text-foreground">{s.value}</dd>
              </div>
            ))}
          </dl>

          <div className="grid gap-4 lg:grid-cols-12">
            <BentoCard title="Activity" icon={CalendarDays} className="lg:col-span-8">
              <HoursHeatmap entries={heatEntries} weeks={26} className="sm:hidden" />
              <HoursHeatmap entries={heatEntries} weeks={40} className="hidden sm:block" />
            </BentoCard>
            <BentoCard title="By category" icon={Filter} className="lg:col-span-4">
              <ul className="space-y-3">
                {breakdown.map(([type, hrs]) => (
                  <li key={type}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2 text-foreground">
                        <span className={cn("h-2 w-2 shrink-0 rounded-full", HOUR_TYPE_COLOR[type] ?? "bg-muted-foreground")} aria-hidden />
                        <span className="truncate">{hourTypeLabel(type)}</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{formatHours(hrs)} h</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-raised">
                      <div
                        className={cn("h-full rounded-full", HOUR_TYPE_COLOR[type] ?? "bg-muted-foreground")}
                        style={{ width: `${totalHours > 0 ? (hrs / totalHours) * 100 : 0}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              {!isPremium && (
                <Link
                  to="/premium"
                  className="mt-5 flex items-center gap-2 rounded-xl border border-premium/20 bg-premium/[0.06] px-3 py-2.5 text-xs text-muted-foreground transition-colors hover:bg-premium/10"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-premium" aria-hidden />
                  Turn these hours into AMCAS descriptions with Premium.
                </Link>
              )}
            </BentoCard>
          </div>

          {/* Log */}
          <section aria-labelledby="log-title" className="surface rounded-2xl">
            <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <h2 id="log-title" className="text-sm font-semibold text-foreground">
                Sessions <span className="font-normal text-muted-foreground">({filtered.length})</span>
              </h2>
              <div className="flex gap-2">
                <div className="relative flex-1 sm:w-56 sm:flex-none">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search sessions"
                    className="h-9 pl-9 text-sm"
                    aria-label="Search sessions"
                  />
                </div>
                <Select value={filterType} onValueChange={setFilterType}>
                  <SelectTrigger className="h-9 w-[150px] text-sm" aria-label="Filter by activity">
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
                variant="plain"
                size="sm"
                icon={Search}
                title="No sessions match"
                description="Try a different search or activity filter."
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
              <>
                {/* Desktop table */}
                <table className="hidden w-full text-sm md:table">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th scope="col" className="px-5 py-2.5 font-medium">Date</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Organization</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Activity</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Hours</th>
                      <th scope="col" className="w-14 px-3 py-2.5"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((log) => {
                      const open = expanded === log.id;
                      const hasDetails = !!(log.notes || log.reflection || log.supervisor_name || log.department);
                      return (
                        <Fragment key={log.id}>
                          <tr className="border-b border-border last:border-0 hover:bg-surface-raised/40">
                            <td className="whitespace-nowrap px-5 py-3 tabular-nums text-muted-foreground">{dateLabel(log.session_date)}</td>
                            <td className="max-w-[320px] px-3 py-3">
                              <button
                                type="button"
                                onClick={() => setExpanded(open ? null : log.id)}
                                className="flex max-w-full items-center gap-2 text-left font-medium text-foreground hover:text-brand-soft"
                                aria-expanded={open}
                              >
                                <span className="truncate">{log.organization}</span>
                                {(log.reflection || log.notes) && <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Has notes" />}
                                {hasDetails && <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />}
                              </button>
                            </td>
                            <td className="px-3 py-3">
                              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                                <span className={cn("h-1.5 w-1.5 rounded-full", HOUR_TYPE_COLOR[log.activity_type] ?? "bg-muted-foreground")} aria-hidden />
                                {hourTypeLabel(log.activity_type)}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right font-medium tabular-nums text-foreground">{formatHours(log.hours)}</td>
                            <td className="px-3 py-3 text-right">{rowActions(log)}</td>
                          </tr>
                          {open && (
                            <tr className="border-b border-border bg-surface-raised/20">
                              <td colSpan={5} className="px-5 py-4">
                                {details(log)}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>

                {/* Mobile list */}
                <ul className="divide-y divide-border md:hidden">
                  {filtered.map((log) => {
                    const open = expanded === log.id;
                    return (
                      <li key={log.id} className="p-4">
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => setExpanded(open ? null : log.id)}
                            className="min-w-0 flex-1 text-left"
                            aria-expanded={open}
                          >
                            <p className="truncate font-medium text-foreground">{log.organization}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {dateLabel(log.session_date)} · {hourTypeLabel(log.activity_type)}
                            </p>
                          </button>
                          <span className="shrink-0 pt-0.5 font-display text-lg font-semibold tabular-nums text-foreground">
                            {formatHours(log.hours)}
                            <span className="ml-0.5 text-xs font-normal text-muted-foreground">h</span>
                          </span>
                          <div className="-mr-2 shrink-0">{rowActions(log)}</div>
                        </div>
                        {open && <div className="mt-3">{details(log)}</div>}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        </Reveal>
      )}

      <LogHoursDialog
        open={logDialogOpen}
        onOpenChange={(o) => {
          setLogDialogOpen(o);
          if (!o) setEditing(null);
        }}
        initial={editInitial}
        trackedOpportunities={trackedOpportunities}
        canReflect={isPremium}
        showDepartment={!signedIn}
        onSubmit={handleSubmit}
      />

      <Dialog open={!!reflectFor} onOpenChange={(o) => !o && setReflectFor(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Quick reflection</DialogTitle>
            <DialogDescription>Three prompts. Short answers are fine.</DialogDescription>
          </DialogHeader>
          <ReflectionForm onSubmit={(d) => void handleReflectionSubmit(d)} onClose={() => setReflectFor(null)} />
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this session?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting
                ? `${formatHours(deleting.hours)} hours at ${deleting.organization} on ${dateLabel(deleting.session_date)} will be removed, along with its notes. This can't be undone.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmDelete()} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageShell>
  );
};

export default HourTracker;
