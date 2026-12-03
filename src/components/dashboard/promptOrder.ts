/**
 * Which prompt the dashboard shows at the top, and which quiet asks wait for a student who has been around a while.
 * The setup line (until answered or skipped) is always drawn at the top by itself; it does not hide the start card, so a new
 * student sees both from the first load. Of the cards below it: shifts to confirm -> import / log start card (no hours yet)
 * -> nothing. Pure: no React, no storage.
 */
import { MILESTONE_COUNT } from "@/lib/feedback";

export const DAY_MS = 86_400_000;

/** Milliseconds since the account was created, or null when the date is missing or unreadable. */
export function accountAgeMs(createdAt: string | null | undefined, now: Date = new Date()): number | null {
  if (!createdAt) return null;
  const t = Date.parse(createdAt);
  return Number.isNaN(t) ? null : now.getTime() - t;
}

/** The milestone ask ("You've been using ClinicalHours for a bit") needs an account at least this old. */
export const MILESTONE_MIN_AGE_DAYS = 7;

export function milestoneAgeOk(createdAt: string | null | undefined, now: Date = new Date()): boolean {
  const age = accountAgeMs(createdAt, now);
  return age !== null && age >= MILESTONE_MIN_AGE_DAYS * DAY_MS;
}

/** The milestone ask: an account at least 7 days old AND the 3-action milestone (3 logged sessions or 3 saved places). */
export function milestoneAskAllowed(i: { createdAt: string | null | undefined; sessions: number; saved: number; now?: Date }): boolean {
  return milestoneAgeOk(i.createdAt, i.now) && (i.sessions >= MILESTONE_COUNT || i.saved >= MILESTONE_COUNT);
}

/** First day = the account is under 24 hours old. Nothing optional is shown to a student on their first day. */
export function isFirstDay(createdAt: string | null | undefined, now: Date = new Date()): boolean {
  const age = accountAgeMs(createdAt, now);
  return age === null || age < DAY_MS;
}

/** The feedback card and the import popup show from day 2. */
export const fromDayTwo = (createdAt: string | null | undefined, now: Date = new Date()): boolean => !isFirstDay(createdAt, now);

export type TopPrompt = "setup" | "start" | "shifts" | null;

/**
 * The one prompt at the top of the dashboard. A student with shifts waiting has already started, so the "add your hours" card
 * gives way to the shifts card (otherwise they could not confirm a shift until they logged something else).
 */
export function topPrompt(i: { setupVisible: boolean; noHours: boolean; pendingShifts: number }): TopPrompt {
  if (i.pendingShifts > 0) return "shifts";
  if (i.noHours) return "start";
  // Setup alone (a student who has hours): the cards that follow the prompt wait until it is answered or skipped.
  if (i.setupVisible) return "setup";
  return null;
}
