import type { ApplicationStatus, PositionType } from "@/types/positions";

export type OpportunityStatus = "Saved" | "Researching" | "Applied" | "Waiting" | "Interview" | "Accepted" | "Rejected" | "Archived";

export const ALL_STATUSES: OpportunityStatus[] = [
  "Saved",
  "Researching",
  "Applied",
  "Waiting",
  "Interview",
  "Accepted",
  "Rejected",
  "Archived",
];

export interface Opportunity {
  id: string;           // saved_opportunities.id — used for DB remove/update
  opportunityId: string; // opportunities.id — used for experience_entries lookup
  name: string;
  type: string;
  website: string;
  location: string;
  status: OpportunityStatus;
  deadline: string | null;
  hoursLogged: number;
  reflectionCount: number;
  logo_url: string | null;
  notes?: string | null;
  reminder_date?: string | null;
  last_contact_date?: string | null;
}

export interface Reflection {
  id: string;
  opportunityId: string;
  orgName: string;
  date: string;
  text: string;
  /** Local (guest/localStorage) reflections cannot be deleted from the dashboard. */
  local?: boolean;
}

export interface DashboardApplication {
  id: string;
  status: ApplicationStatus;
  submitted_at: string;
  position_title: string;
  position_type: PositionType;
  hospital_name: string;
}

/** One logged session (DB experience_entries or local activity log), normalised. */
export interface HourEntry {
  id: string;
  date: string; // YYYY-MM-DD
  hours: number;
}

export function parseDay(dateStr: string): Date {
  return new Date(dateStr.includes("T") ? dateStr : `${dateStr}T00:00:00`);
}

export function daysUntil(dateStr: string): number {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = parseDay(dateStr);
  return Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export function deadlineLabel(deadline: string | null): string | null {
  if (!deadline) return null;
  const days = daysUntil(deadline);
  if (days < 0) return "Past due";
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due in ${days} days`;
}

export function roundHours(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Status pill classes (token based). */
/** Tag classes per status (pale background, same-hue dark text). Pair with `tagBase`. */
export const statusColors: Record<OpportunityStatus, string> = {
  Saved: "bg-muted text-foreground",
  Researching: "bg-info-soft text-info",
  Applied: "bg-indigo-soft text-indigo",
  Waiting: "bg-warning-soft text-warning",
  Interview: "bg-warning-soft text-warning",
  Accepted: "bg-success-soft text-success",
  Rejected: "bg-destructive-soft text-destructive",
  Archived: "bg-muted text-muted-foreground",
};

/** Shared geometry for status tags (spec 6.7): small rectangle, no pill, no border. */
export const tagBase = "inline-flex shrink-0 items-center rounded-sm px-1.5 py-0.5 text-meta font-medium";

export const typeLabel = (type: string) =>
  type === "emt" ? "EMT" : type ? type.charAt(0).toUpperCase() + type.slice(1) : "Other";

/** Kanban lanes for the mini tracker. */
export const KANBAN_LANES: { key: string; label: string; statuses: OpportunityStatus[]; moveTo: OpportunityStatus }[] = [
  { key: "interested", label: "Interested", statuses: ["Saved", "Researching"], moveTo: "Saved" },
  { key: "applied", label: "Applied", statuses: ["Applied", "Waiting", "Interview"], moveTo: "Applied" },
  { key: "active", label: "Active", statuses: ["Accepted"], moveTo: "Accepted" },
  { key: "closed", label: "Closed", statuses: ["Rejected", "Archived"], moveTo: "Archived" },
];

/** Application status pill classes (token based). */
export const applicationStatusClass: Record<ApplicationStatus, string> = {
  new: "bg-info-soft text-info",
  under_review: "bg-warning-soft text-warning",
  interview: "bg-indigo-soft text-indigo",
  accepted: "bg-success-soft text-success",
  rejected: "bg-destructive-soft text-destructive",
  waitlisted: "bg-muted text-foreground",
};

