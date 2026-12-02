/**
 * Admin view of a student's own workspace (journal, tracker, profile) from
 * admin_get_student_workspace, plus pure helpers for the detail page.
 */
import { supabase } from "@/integrations/supabase/client";
import type { TimelineItem } from "./api";
import { dateOnly } from "@/lib/tracker/rows";

export interface WorkspaceProfile {
  id: string;
  full_name: string | null;
  email: string | null;
  auth_provider: string | null;
  last_sign_in_at: string | null;
  university: string | null;
  graduation_year: number | null;
  application_cycle: number | null;
  journey_stage: string | null;
  pre_med_track: string | null;
  major: string | null;
  city: string | null;
  state: string | null;
  gpa: number | null;
  bio: string | null;
  career_goals: string | null;
  phone: string | null;
  linkedin_url: string | null;
  resume_url: string | null;
  avatar_url: string | null;
  clinical_hours: number | null;
  email_opt_in: boolean | null;
  is_premium: boolean | null;
  created_at: string | null;
}

export interface WorkspaceSaved {
  id: string;
  opportunity_id: string;
  status: string;
  applied: boolean | null;
  applied_on: string | null;
  deadline: string | null;
  reminder_date: string | null;
  last_contact_date: string | null;
  contact_name: string | null;
  contact_email: string | null;
  role_title: string | null;
  notes: string | null;
  created_at: string;
  opportunity: { id: string; name: string | null; slug: string | null; type: string | null; location: string | null } | null;
}

export interface WorkspaceTrackerItem {
  id: string;
  organization_name: string;
  role_title: string | null;
  status: string;
  applied_on: string | null;
  deadline: string | null;
  follow_up_on: string | null;
  contact_name: string | null;
  contact_email: string | null;
  hours: number | null;
  location: string | null;
  website: string | null;
  notes: string | null;
  created_at: string;
}

export interface WorkspaceJournalEntry {
  id: string;
  entry_date: string;
  title: string | null;
  body: string;
  tags: string[];
  is_most_meaningful: boolean;
  experience_label: string | null;
  hours: number | null;
  source: string;
  opportunity_name: string | null;
  created_at: string;
}

export interface WorkspaceExperience {
  id: string;
  entry_date: string;
  hours: number | null;
  activity_type: string | null;
  custom_organization_name: string | null;
  opportunity_name: string | null;
  moment: string | null;
  supervisor_name: string | null;
}

export interface StudentWorkspace {
  profile: WorkspaceProfile | null;
  saved: WorkspaceSaved[];
  tracker_items: WorkspaceTrackerItem[];
  journal_entries: WorkspaceJournalEntry[];
  experience_entries: WorkspaceExperience[];
}

export async function fetchStudentWorkspace(userId: string): Promise<StudentWorkspace> {
  // Not in every generated type snapshot, so call through an untyped handle.
  const client = supabase as unknown as {
    rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  };
  const { data, error } = await client.rpc("admin_get_student_workspace", { p_user_id: userId });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Partial<StudentWorkspace>;
  return {
    profile: d.profile ?? null,
    saved: d.saved ?? [],
    tracker_items: d.tracker_items ?? [],
    journal_entries: d.journal_entries ?? [],
    experience_entries: d.experience_entries ?? [],
  };
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

export interface FeatureActivityRow {
  feature: string;
  action: string;
  count: number;
  lastAt: string | null;
}

/** Group tool_used timeline events by metadata feature/action (falls back to tool). */
export function groupFeatureActivity(timeline: TimelineItem[]): FeatureActivityRow[] {
  const map = new Map<string, FeatureActivityRow>();
  for (const it of timeline) {
    if (it.event_type !== "tool_used") continue;
    const d = it.detail ?? {};
    const feature = String(d.feature ?? d.tool ?? "other");
    const action = d.action ? String(d.action) : "-";
    const key = `${feature}\u0000${action}`;
    const row = map.get(key) ?? { feature, action, count: 0, lastAt: null };
    row.count += 1;
    if (it.occurred_at && (!row.lastAt || it.occurred_at > row.lastAt)) row.lastAt = it.occurred_at;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => a.feature.localeCompare(b.feature) || b.count - a.count);
}

export interface CompletenessItem {
  key: string;
  label: string;
  filled: boolean;
}

const filled = (v: unknown) => (typeof v === "string" ? v.trim().length > 0 : v !== null && v !== undefined);

export function profileCompleteness(p: WorkspaceProfile | null): { items: CompletenessItem[]; filled: number; total: number } {
  const defs: [string, string, unknown][] = [
    ["university", "School", p?.university],
    ["graduation_year", "Graduation year", p?.graduation_year],
    ["application_cycle", "Application cycle", p?.application_cycle],
    ["journey_stage", "Journey stage", p?.journey_stage],
    ["pre_med_track", "Track", p?.pre_med_track],
    ["major", "Major", p?.major],
    ["location", "Location", p?.city || p?.state],
    ["resume_url", "Resume", p?.resume_url],
    ["bio", "Bio", p?.bio],
    ["career_goals", "Career goals", p?.career_goals],
    ["linkedin_url", "LinkedIn", p?.linkedin_url],
  ];
  const items = defs.map(([key, label, v]) => ({ key, label, filled: filled(v) }));
  return { items, filled: items.filter((i) => i.filled).length, total: items.length };
}

export function truncate(s: string | null | undefined, n: number): string {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n).trimEnd()}...` : t;
}

export interface UnifiedTrackerRow {
  id: string;
  kind: "saved" | "own";
  name: string;
  role: string | null;
  status: string;
  appliedOn: string | null;
  deadline: string | null;
  followUp: string | null;
  contact: string | null;
  slug: string | null;
}

const contactOf = (n: string | null, e: string | null) => [n, e].filter(Boolean).join(" · ") || null;

/** saved_opportunities + tracker_items as one list, newest first. */
export function unifyTracker(saved: WorkspaceSaved[], own: WorkspaceTrackerItem[]): UnifiedTrackerRow[] {
  const rows: (UnifiedTrackerRow & { at: string })[] = [
    ...saved.map((s) => ({
      id: s.id,
      kind: "saved" as const,
      name: s.opportunity?.name ?? "Removed opportunity",
      role: s.role_title,
      status: s.status,
      appliedOn: s.applied_on,
      deadline: s.deadline,
      followUp: dateOnly(s.reminder_date),
      contact: contactOf(s.contact_name, s.contact_email),
      slug: s.opportunity?.slug ?? null,
      at: s.created_at,
    })),
    ...own.map((t) => ({
      id: t.id,
      kind: "own" as const,
      name: t.organization_name,
      role: t.role_title,
      status: t.status,
      appliedOn: t.applied_on,
      deadline: t.deadline,
      followUp: t.follow_up_on,
      contact: contactOf(t.contact_name, t.contact_email),
      slug: null,
      at: t.created_at,
    })),
  ];
  return rows.sort((a, b) => (a.at < b.at ? 1 : -1));
}
