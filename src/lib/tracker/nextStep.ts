/** Pure "what's the next step" rules for the tracker: what a status change should also set, and what to offer. */

import { addDaysISO, formatShortDate, type RowKind, type TrackerRow, type TrackerStatus } from "./rows";

export interface StatusFollowUp {
  /** Extra columns to write in the same update as the status. */
  extraPatch: Record<string, string>;
  /** Which one-tap offer to show after the save succeeds. */
  offer: "follow-up" | "log-hours" | null;
  /** For "follow-up": the date the offer would set (a week out). */
  followUpDate?: string;
}

/**
 * Status -> Applied sets "Applied on" to today when empty, and offers a follow-up in a week (when none is set).
 * Status -> Accepted offers logging the first shift (when no hours are logged there yet).
 */
export function statusFollowUp(
  row: Pick<TrackerRow, "kind" | "appliedOn" | "followUp" | "hours" | "loggedHours">,
  next: TrackerStatus,
  today: string,
): StatusFollowUp {
  if (next === "Applied") {
    const extraPatch = row.appliedOn ? {} : { applied_on: today };
    const base = row.appliedOn ?? today;
    return row.followUp
      ? { extraPatch, offer: null }
      : { extraPatch, offer: "follow-up", followUpDate: addDaysISO(base < today ? today : base, 7) };
  }
  if (next === "Accepted") {
    const logged = row.loggedHours ?? (row.kind === "clinicalhours" ? row.hours ?? 0 : 0);
    return { extraPatch: {}, offer: logged > 0 ? null : "log-hours" };
  }
  return { extraPatch: {}, offer: null };
}

/** /hours deep link that opens Log hours at this place. */
export function logHoursHref(row: { kind: RowKind; opportunityId: string | null; name: string }): string {
  return row.kind === "clinicalhours" && row.opportunityId
    ? `/hours?log=1&opp=${encodeURIComponent(row.opportunityId)}`
    : `/hours?log=1&org=${encodeURIComponent(row.name)}`;
}

/** Hours typed on an own-clinic row that are not yet an experience entry. 0 when none. */
export function untrackedTypedHours(row: Pick<TrackerRow, "kind" | "priorHours">): number {
  return row.kind === "custom" && row.priorHours && row.priorHours > 0 ? row.priorHours : 0;
}

export type SavedNextStep =
  /** Open now: go apply. `url` is the apply link (null: use the listing page). */
  | { kind: "apply"; label: string; url: string | null }
  /** Status unknown: run a live check. */
  | { kind: "ask_check"; label: string }
  /** Opens on a known date: set the follow-up date to it. */
  | { kind: "remind"; label: string; date: string };

/**
 * For a row still at "Saved": the single next thing to suggest, from the listing's directory status.
 * `app` undefined = still loading (suggest nothing yet); null = no status on file (treated as unknown).
 */
export function savedNextStep(
  row: Pick<TrackerRow, "kind" | "status" | "followUp">,
  app: { status: string; apply_url: string | null; opens_on: string | null } | null | undefined,
): SavedNextStep | null {
  if (row.kind !== "clinicalhours" || row.status !== "Saved" || app === undefined) return null;
  const status = app?.status ?? "unknown";
  if (status === "accepting" || status === "rolling") return { kind: "apply", label: "Apply", url: app?.apply_url ?? null };
  if (status === "opening_soon" && app?.opens_on) {
    return row.followUp === app.opens_on ? null : { kind: "remind", label: `Add reminder for ${formatShortDate(app.opens_on)}`, date: app.opens_on };
  }
  if (status === "unknown") return { kind: "ask_check", label: "Ask us to check" };
  return null;
}

/** The experience entry that "Add to my hours" creates for typed hours on a row. */
export function typedHoursEntry(row: Pick<TrackerRow, "name" | "appliedOn" | "priorHours">, today: string) {
  return {
    custom_organization_name: row.name,
    opportunity_id: null as string | null,
    activity_type: "clinical_volunteering",
    hours: row.priorHours ?? 0,
    entry_date: row.appliedOn && row.appliedOn <= today ? row.appliedOn : today,
    moment: `Imported hours at ${row.name}`,
  };
}
