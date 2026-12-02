/**
 * Small per-device memories for the listing features: a skipped survey card (30 days, per place) and when "Ask us to check" last
 * finished for a place (today only). Every read and write is wrapped: blocked storage just means we forget.
 */
import { sameLocalDay, surveySkipFresh } from "./logic";

const skipKey = (opp: string) => `clinicalhours:survey-skip:v2:${opp}`;
const stampKey = (opp: string) => `clinicalhours:checked-at:${opp}`;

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
