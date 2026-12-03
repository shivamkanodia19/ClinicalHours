/**
 * Small per-device memories for the listing features: a skipped survey card (30 days, per place) and when "Ask us to check" last
 * finished for a place (today only). Every read and write is wrapped: blocked storage just means we forget.
 */
import { REQUEST_HOLD_DAYS, sameLocalDay, surveySkipFresh } from "./logic";

const skipKey = (opp: string) => `clinicalhours:survey-skip:v2:${opp}`;
const stampKey = (opp: string) => `clinicalhours:checked-at:${opp}`;
const queuedKey = (opp: string) => `clinicalhours:check-requested:${opp}`;

/** Remember that the student skipped this place's question card, for SURVEY_SKIP_DAYS. */
export function rememberSurveySkip(opp: string, now: number = Date.now()): void {
  try {
    localStorage.setItem(skipKey(opp), String(now));
  } catch {
    /* storage blocked: the card is hidden for this visit only */
  }
}

/** True when the student skipped this place within the last SURVEY_SKIP_DAYS. */
export function surveySkipped(opp: string, now: number = Date.now()): boolean {
  try {
    const raw = localStorage.getItem(skipKey(opp));
    return surveySkipFresh(raw ? Number(raw) : null, now);
  } catch {
    return false;
  }
}

/** `at` is null when the place was checked earlier today but this device did not see when. */
export type CheckStamp = { at: Date | null };

export function writeCheckStamp(opp: string, at: Date | null): void {
  try {
    localStorage.setItem(stampKey(opp), at ? at.toISOString() : `today:${new Date().toISOString()}`);
  } catch {
    /* ignore */
  }
}

/** The stamp for today, or null (nothing stored, from another day, or unreadable). */
export function readCheckStamp(opp: string, now: Date = new Date()): CheckStamp | null {
  try {
    const raw = localStorage.getItem(stampKey(opp));
    if (!raw) return null;
    const unknownTime = raw.startsWith("today:");
    const when = new Date(unknownTime ? raw.slice(6) : raw);
    if (Number.isNaN(when.getTime()) || !sameLocalDay(when, now)) return null;
    return { at: unknownTime ? null : when };
  } catch {
    return null;
  }
}

/**
 * Fallback only: the server (my_listing_check_state) is the source of truth for "requested". This device remembers a request so the
 * explanation survives a reload when that function is not available yet.
 */
export function writeRequestStamp(opp: string, at: Date = new Date()): void {
  try {
    localStorage.setItem(queuedKey(opp), at.toISOString());
  } catch {
    /* ignore */
  }
}

/** The date of this device's request for the place if it is still inside the hold window, else null. */
export function readRequestStamp(opp: string, now: Date = new Date()): Date | null {
  try {
    const raw = localStorage.getItem(queuedKey(opp));
    if (!raw) return null;
    const when = new Date(raw);
    if (Number.isNaN(when.getTime())) return null;
    return now.getTime() - when.getTime() < REQUEST_HOLD_DAYS * 86_400_000 ? when : null;
  } catch {
    return null;
  }
}
