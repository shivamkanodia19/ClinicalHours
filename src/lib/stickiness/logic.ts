/**
 * Pure rules for the listing page's first screen, "Ask us to check", and the private survey.
 * No React, no network: everything here is unit tested (logic.test.ts).
 */
import { formatShortDate } from "@/lib/tracker/rows";

export type ListingStatus = "accepting" | "opening_soon" | "rolling" | "closed" | "unknown";

export interface ListingApp {
  status: ListingStatus;
  apply_url: string | null;
  opens_on: string | null;
  closes_on: string | null;
  checked_on: string | null;
  stale: boolean;
}

/** A check older than this is offered again. */
export const STALE_DAYS = 30;

const DAY_MS = 86_400_000;

/** Whole days between an ISO date (YYYY-MM-DD) and `now`, in UTC. Null for a missing or unreadable date. */
export function daysSince(iso: string | null | undefined, now: Date = new Date()): number | null {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  const then = Date.UTC(y, m - 1, d);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.floor((today - then) / DAY_MS);
}

/** "Ask us to check" shows when we have no answer or the answer is more than STALE_DAYS old. */
export function needsCheck(app: ListingApp | null, now: Date = new Date()): boolean {
  if (!app || app.status === "unknown") return true;
  const age = daysSince(app.checked_on, now);
  return age === null || age > STALE_DAYS;
}

export type PrimaryAction = "apply" | "tell_me";

/** Open places lead with "How to apply"; everything else leads with "Tell me when this opens". */
export function primaryAction(app: ListingApp | null): PrimaryAction {
  return app && (app.status === "accepting" || app.status === "rolling") ? "apply" : "tell_me";
}

/** One plain sentence, with the checked date when we have one. */
export function statusLine(app: ListingApp | null): string {
  if (!app || app.status === "unknown") return "We couldn't confirm this yet.";
  const checked = app.checked_on ? ` Checked ${formatShortDate(app.checked_on)}.` : "";
  const old = app.stale ? " This may be out of date." : "";
  switch (app.status) {
    case "accepting":
      return `Taking applications.${checked}${old}`;
    case "rolling":
      return `Taking applications on a rolling basis.${checked}${old}`;
    case "opening_soon":
      return `${app.opens_on ? `Opens ${formatShortDate(app.opens_on)}.` : "Opening soon."}${checked}${old}`;
    case "closed":
      return `Not taking applications right now.${checked}${old}`;
  }
}

/** The result line shown right after a live check. */
export function checkedResultLine(app: ListingApp | null): string {
  return app && app.status !== "unknown" ? statusLine(app) : "";
}

// ------------------------------------------------------------------ live check

export interface CheckResponse {
  ok?: boolean;
  outcome?: string;
  reason?: string;
  message?: string;
  queue?: boolean;
  checked_today?: boolean;
  changed?: boolean;
  duration_ms?: number;
  result?: {
    status?: string;
    checked_on?: string | null;
    scope?: string | null;
    evidence?: string | null;
    apply_url?: string | null;
    opens_on?: string | null;
    closes_on?: string | null;
    stale?: boolean;
  } | null;
}

const STATUSES: ListingStatus[] = ["accepting", "opening_soon", "rolling", "closed", "unknown"];

/** The function's result as the same shape the page uses. Only whitelisted fields; the link must be http(s). */
export function appFromCheck(res: CheckResponse["result"]): ListingApp | null {
  if (!res || typeof res !== "object") return null;
  const status = (STATUSES as string[]).includes(res.status ?? "") ? (res.status as ListingStatus) : "unknown";
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const url = str(res.apply_url);
  return {
    status,
    apply_url: url && /^https?:\/\//i.test(url) ? url : null,
    opens_on: str(res.opens_on),
    closes_on: str(res.closes_on),
    checked_on: str(res.checked_on),
    stale: res.stale === true,
  };
}

/** What a signed-out visitor sees: live checks need an account, so the ask goes to the queue instead. */
export const SIGNED_OUT_CHECK_MESSAGE =
  "We'll check this in the next day or so. Create a free account to check instantly and get told when it changes.";

export type CheckView =
  | { kind: "result"; app: ListingApp; changed: boolean }
  | { kind: "still_unknown"; message: string }
  | { kind: "denied"; message: string; queued: boolean }
  | { kind: "failed"; message: string };

/** What the page shows for a function response. `queued` is filled in by the caller once the request is filed. */
export function viewForCheck(res: CheckResponse | null): CheckView {
  if (!res || res.ok === false) return { kind: "failed", message: "We couldn't run a check just now. Try again in a moment." };
  if (res.outcome === "denied") {
    const app = appFromCheck(res.result);
    // "Checked today" comes with the stored answer: show it instead of an apology.
    if (res.checked_today && app && app.status !== "unknown") return { kind: "result", app, changed: false };
    return { kind: "denied", message: res.message ?? "We couldn't run a live check just now.", queued: false };
  }
  if (res.outcome === "ok" || res.outcome === "unchanged") {
    const app = appFromCheck(res.result);
    if (app && app.status !== "unknown") return { kind: "result", app, changed: res.changed === true };
    return { kind: "still_unknown", message: "We read their page and still can't tell." };
  }
  // The function left this one to the scheduled crawl (its rules are newer than the function's) and filed the request itself.
  if (res.outcome === "queued") return { kind: "denied", message: "We'll check this one with our next scheduled read.", queued: true };
  // unreachable, robots, timeout, error: their site wouldn't answer, so say that and link to it.
  return { kind: "still_unknown", message: "We couldn't read their page just now." };
}

/** Queue only the denials that mean "a person should look later" (the function sets `queue`). */
export function shouldQueue(res: CheckResponse | null): boolean {
  return !!res && res.outcome === "denied" && res.queue === true;
}

// ------------------------------------------------------------------ survey (private)

export type SurveyQuestion = "taking_volunteers" | "how_applied";

export const SURVEY: Record<SurveyQuestion, { prompt: string; options: ReadonlyArray<{ value: string; label: string }> }> = {
  taking_volunteers: {
    prompt: "Are they taking volunteers right now?",
    options: [
      { value: "yes", label: "Yes" },
      { value: "no", label: "No" },
      { value: "not_sure", label: "Not sure" },
    ],
  },
  how_applied: {
    prompt: "How did you apply?",
    options: [
      { value: "online_form", label: "Online form" },
      { value: "email", label: "Email" },
      { value: "phone", label: "Phone" },
      { value: "in_person", label: "In person" },
      { value: "school", label: "Through my school" },
      { value: "other", label: "Other" },
    ],
  },
};

export const SURVEY_QUESTIONS = Object.keys(SURVEY) as SurveyQuestion[];

export const SURVEY_PRIVACY = "Only the ClinicalHours team sees this. It helps us keep listings accurate.";

export function isSurveyQuestion(q: string): q is SurveyQuestion {
  return Object.prototype.hasOwnProperty.call(SURVEY, q);
}

export function isValidAnswer(q: string, a: string): boolean {
  return isSurveyQuestion(q) && SURVEY[q].options.some((o) => o.value === a);
}

export function answerLabel(q: SurveyQuestion, a: string | null | undefined): string {
  return SURVEY[q].options.find((o) => o.value === a)?.label ?? "";
}

/**
 * Admin: does a student's "taking volunteers" answer contradict what the crawler stored? Only a clear conflict counts
 * (yes vs closed, no vs accepting/rolling). "Not sure", an unknown crawler status and "how did you apply" never disagree.
 */
export function disagreesWithCrawler(question: string, answer: string, storedStatus: string | null | undefined): boolean {
  if (question !== "taking_volunteers") return false;
  if (answer === "yes") return storedStatus === "closed";
  if (answer === "no") return storedStatus === "accepting" || storedStatus === "rolling";
  return false;
}

/** One CSV cell, quoted, with a leading apostrophe on anything a spreadsheet could run as a formula. */
export function csvCell(v: string | number | null | undefined): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** Tracker statuses where "How did you apply?" makes sense. */
export const APPLIED_STATUSES = new Set(["Applied", "Waiting", "Interview", "Accepted", "Rejected"]);
const FOLLOW_UP_STATUSES = new Set(["Applied", "Accepted", "Rejected"]);

/**
 * The one question to ask now, or null. `answered` is this student's earlier answers for the place.
 * On a listing page ("listing") the open question is always "Are they taking volunteers right now?" first.
 * On a saved row that is Applied / Accepted / Rejected ("saved_row") it is "How did you apply?" first.
 * Never both at once, and nothing once both are answered.
 */
export function nextSurveyQuestion(
  answered: Partial<Record<SurveyQuestion, string>>,
  context: "listing" | "saved_row",
  trackerStatus?: string | null,
): SurveyQuestion | null {
  if (context === "saved_row") {
    if (!trackerStatus || !FOLLOW_UP_STATUSES.has(trackerStatus)) return null;
    if (!answered.how_applied) return "how_applied";
    if (!answered.taking_volunteers) return "taking_volunteers";
    return null;
  }
  if (!answered.taking_volunteers) return "taking_volunteers";
  if (!answered.how_applied && trackerStatus && APPLIED_STATUSES.has(trackerStatus)) return "how_applied";
  return null;
}
