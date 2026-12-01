import { TRACKER_STATUSES, type RowKind, type TrackerStatus } from "./rows";

export type EditableField =
  | "name"
  | "role"
  | "status"
  | "applied"
  | "deadline"
  | "followUp"
  | "contactName"
  | "contactEmail"
  | "hours"
  | "notes";

const COLUMN: Record<RowKind, Partial<Record<EditableField, string>>> = {
  clinicalhours: {
    role: "role_title",
    status: "status",
    applied: "applied_on",
    deadline: "deadline",
    followUp: "reminder_date",
    contactName: "contact_name",
    contactEmail: "contact_email",
    notes: "notes",
  },
  custom: {
    name: "organization_name",
    role: "role_title",
    status: "status",
    applied: "applied_on",
    deadline: "deadline",
    followUp: "follow_up_on",
    contactName: "contact_name",
    contactEmail: "contact_email",
    hours: "hours",
    notes: "notes",
  },
};

const MAX_LEN: Partial<Record<EditableField, number>> = {
  name: 200,
  role: 200,
  contactName: 200,
  contactEmail: 320,
  notes: 5000,
};

const MIN_YEAR = 1990;
const MAX_YEAR = 2100;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type PatchResult = { ok: true; patch: Record<string, string | number | null> } | { ok: false; reason: string };

/**
 * Turns a cell edit into a DB column patch for the right table, or explains why the value is invalid.
 * Returns ok:false with reason "readonly" when the field does not exist for that row kind.
 */
export function toDbPatch(kind: RowKind, field: EditableField, raw: string): PatchResult {
  const column = COLUMN[kind][field];
  if (!column) return { ok: false, reason: "readonly" };
  const value = raw.trim();

  if (field === "status") {
    return (TRACKER_STATUSES as readonly string[]).includes(value)
      ? { ok: true, patch: { [column]: value as TrackerStatus } }
      : { ok: false, reason: "Unknown status" };
  }
  if (field === "applied" || field === "deadline" || field === "followUp") {
    if (value === "") return { ok: true, patch: { [column]: null } };
    if (!ISO_DATE.test(value) || Number.isNaN(Date.parse(value)) || Number(value.slice(0, 4)) < MIN_YEAR || Number(value.slice(0, 4)) > MAX_YEAR) {
      return { ok: false, reason: "Enter a valid date" };
    }
    return { ok: true, patch: { [column]: value } };
  }
  if (field === "hours") {
    if (value === "") return { ok: true, patch: { [column]: null } };
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100000) return { ok: false, reason: "Hours must be between 0 and 100,000" };
    return { ok: true, patch: { [column]: Math.round(n * 100) / 100 } };
  }
  if (field === "contactEmail" && value !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return { ok: false, reason: "Enter a valid email" };
  }
  if (field === "name") {
    return value === "" ? { ok: false, reason: "Name can't be empty" } : { ok: true, patch: { [column]: value.slice(0, 200) } };
  }
  const max = MAX_LEN[field] ?? 5000;
  return { ok: true, patch: { [column]: value === "" ? null : value.slice(0, max) } };
}
