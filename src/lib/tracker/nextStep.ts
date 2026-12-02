/** Pure "what's the next step" rules for the tracker: what a status change should also set, and what to offer. */

import { addDaysISO, type RowKind, type TrackerRow, type TrackerStatus } from "./rows";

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
