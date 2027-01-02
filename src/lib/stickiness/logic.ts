/**
 * Pure rules for the listing page's first screen, "Ask us to check", and the private survey.
 * No React, no network: everything here is unit tested (logic.test.ts).
 */
import { formatShortDate } from "@/lib/tracker/rows";
import { checkedDay } from "@/lib/checkedDate";

export type ListingStatus = "accepting" | "opening_soon" | "rolling" | "closed" | "unknown";

export interface ListingApp {
  status: ListingStatus;
  apply_url: string | null;
  opens_on: string | null;
  closes_on: string | null;
  checked_on: string | null;
  stale: boolean;
  /** facility = the page is about this place; system_wide = a health-system page that covers every location; unverified = no status shown. */
  scope?: string | null;
  /** The page the status was read from (the system page for a system-wide status). */
  source_url?: string | null;
  /** The volunteer office's email from their page, when known. */
  volunteer_email?: string | null;
  /** Status is unknown, but we read their volunteer program page; it just never says whether applications are open. */
  program_found?: boolean;
  /** That volunteer program page. */
  program_page_url?: string | null;
  /** Which program the status is about (general_volunteer, teen_volunteer, shadowing, ...). */
  program?: string | null;
  /** What their page asks of applicants. Null when we have none on file. */
  requirements?: ListingRequirements | null;
}

/** Read off their page by the crawler (directory._requirements). An item that is absent is not stated there, not waived. */
export interface ListingRequirements {
  ages: number[];
  hours: string | null;
  shift: string | null;
  references: number | null;
  screening: string[];
  immunizations: string[];
  fee: string | null;
  checked_on: string | null;
  source_url: string | null;
}

const SCREENING_WORDS: Record<string, string> = {
  background_check: "background check",
  drug_screen: "drug screen",
  tb_test: "TB test",
  interview: "interview",
  orientation: "orientation",
  health_screening: "health screening",
};
const VACCINE_WORDS: Record<string, string> = {
  flu: "flu",
  mmr: "MMR",
  varicella: "chickenpox",
  hepatitis_b: "hepatitis B",
  tdap: "Tdap",
  covid: "COVID-19",
};

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const listWords = (keys: unknown, words: Record<string, string>): string[] =>
  Array.isArray(keys) ? keys.flatMap((k) => (typeof k === "string" && Object.prototype.hasOwnProperty.call(words, k) ? [words[k]] : [])) : [];

/** Only whitelisted fields. Null when there is nothing to show. */
export function parseRequirements(v: unknown): ListingRequirements | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const text = (x: unknown) => (typeof x === "string" && x.trim() ? capital(x.replace(/\s*\u2014\s*/g, ", ").trim()) : null);
  const url = typeof r.source_url === "string" && /^https?:\/\//i.test(r.source_url) ? r.source_url : null;
  const out: ListingRequirements = {
    ages: Array.isArray(r.ages) ? r.ages.filter((a): a is number => Number.isInteger(a)) : [],
    hours: text(r.hours),
    shift: text(r.shift),
    references: typeof r.references === "number" && r.references > 0 ? r.references : null,
    screening: listWords(r.screening, SCREENING_WORDS),
    immunizations: listWords(r.immunizations, VACCINE_WORDS),
    fee: text(r.fee),
    checked_on: typeof r.checked_on === "string" && /^\d{4}-\d{2}-\d{2}/.test(r.checked_on) ? r.checked_on.slice(0, 10) : null,
    source_url: url,
  };
  const empty = !out.ages.length && !out.hours && !out.shift && !out.references && !out.screening.length && !out.immunizations.length && !out.fee;
  return empty ? null : out;
}

/** Label and value rows. The words come from automatic reading, so screenings and vaccines are "mentioned", not "required". */
export function requirementRows(r: ListingRequirements | null | undefined): Array<{ label: string; value: string }> {
  if (!r) return [];
  const rows: Array<[string, string | null]> = [
    [r.ages.length > 1 ? "Ages named" : "Age named", r.ages.join(", ") || null],
    ["Time commitment", r.hours],
    ["Shifts", r.shift],
    ["References", r.references ? (r.references > 1 ? `${r.references} references` : "A reference or recommendation") : null],
    ["Screening mentioned", r.screening.length ? capital(r.screening.join(", ")) : null],
    ["Vaccines mentioned", r.immunizations.length ? capital(r.immunizations.join(", ")) : null],
    ["Fee", r.fee],
  ];
  return rows.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

/**
 * The application link we can stand behind, or null. Only for places taking applications, or with a volunteer program page
 * we read. A health-system status links the system page it was read from (`system`).
 */
export function applyLink(app: ListingApp | null | undefined): { url: string; system: boolean } | null {
  if (!app) return null;
  const open = app.status === "accepting" || app.status === "rolling";
  if (open && app.scope === "system_wide") {
    const url = app.source_url ?? app.apply_url;
    return url ? { url, system: true } : null;
  }
  return (open || isProgramListed(app)) && app.apply_url ? { url: app.apply_url, system: false } : null;
}

/** The one phrase for "we have no answer", on cards, the listing, tracker chips, the dashboard and the list. "Varies" is only ever a time commitment. */
export const NOT_CONFIRMED = "Not confirmed yet";

/** The chip for an unknown status when we did find their volunteer program page (the status itself stays "unknown"). */
export const PROGRAM_LISTED = "Program listed";
export const PROGRAM_LISTED_LINE = "They have a volunteer program but don't post whether applications are open. Apply or contact them directly.";

/** Unknown status, but linked to a crawled volunteer program page. */
export function isProgramListed(app: Pick<ListingApp, "status" | "program_found"> | null | undefined): boolean {
  return !!app && app.status === "unknown" && app.program_found === true;
}

/** A check older than this is offered again. */
export const STALE_DAYS = 30;

const DAY_MS = 86_400_000;

/** Whole days between an ISO date (YYYY-MM-DD, already a local day: see checkedDay) and `now`'s local day. Null for a missing or unreadable date. */
export function daysSince(iso: string | null | undefined, now: Date = new Date()): number | null {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  const then = Date.UTC(y, m - 1, d);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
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
  if (app && isProgramListed(app)) return `${PROGRAM_LISTED_LINE}${app.checked_on ? ` Checked ${formatShortDate(app.checked_on)}.` : ""}`;
  // Unknown carries no date: the directory's "verified" month is about the address and phone, not about openings.
  if (!app || app.status === "unknown") return `${NOT_CONFIRMED}.`;
  const checked = app.checked_on ? ` Checked ${formatShortDate(app.checked_on)}.` : "";
  const old = app.stale ? " This may be out of date." : "";
  // A status read from a health-system page is about the system, not necessarily this site.
  const system = app.scope === "system_wide";
  switch (app.status) {
    case "accepting":
      return `${system ? "Their health system is taking applications." : "Taking applications."}${checked}${old}`;
    case "rolling":
      return `${system ? "Their health system is taking applications on a rolling basis." : "Taking applications on a rolling basis."}${checked}${old}`;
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
    /** The instant of the check; the date shown is its day in the viewer's time zone. */
    checked_at?: string | null;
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
    checked_on: checkedDay(res.checked_at, res.checked_on),
    stale: res.stale === true,
  };
}

/** Shown while the function reads their site. */
export const CHECK_RUNNING_LINE = "Reading their site… this can take up to 20 seconds";
/** Shown when the function has not answered after SLOW_CHECK_MS. */
export const CHECK_SLOW_LINE = "Still working… we'll show the result here when it's done";
export const SLOW_CHECK_MS = 20_000;
/** After the "still working" line, wait this long more, then read the stored result once instead of hanging. */
export const POLL_AFTER_SLOW_MS = 10_000;
export const CHECK_LATE_LINE = "We're still reading their site. The result will show here when it's ready. Check back in a minute or two.";

/** "10:42 AM" in the student's own time zone. */
export function formatClock(d: Date): string {
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/**
 * The line that replaces the "Ask us to check" button for the rest of the day.
 * `at` is when this device saw the check finish; null when the check was done earlier today (by us or another tab) and the time is unknown.
 */
export function checkedStampLine(at: Date | null, now: Date = new Date()): string {
  if (at && !sameLocalDay(at, now)) {
    // The server's limit is one check per place per 24 hours, so a check from yesterday evening can be repeated this evening.
    return `Checked yesterday at ${formatClock(at)}. You can check again after ${formatClock(at)} today.`;
  }
  return `${at ? `Checked today at ${formatClock(at)}.` : "Checked today."} You can check again tomorrow.`;
}

/** What a finished read says when it found no answer (live check or the crawler's own read). */
export const READ_NO_ANSWER_LINE = "We read their page and still can't tell.";

/** Requests are not repeated for this many days (mirrors request_status_check on the server). */
export const REQUEST_HOLD_DAYS = 14;

/** An open request older than this has run out of patience: the page says we couldn't find their volunteer page and offers "Ask again". */
export const REQUEST_STALE_DAYS = 7;

/** "Requested Dec 2. Usually 1–3 days." (in the student's own time zone) */
export function requestedLine(on: Date): string {
  const date = on.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `Requested ${date}. Usually 1–3 days.`;
}

/** After REQUEST_STALE_DAYS without a result. The "Ask again" button follows it. */
export const REQUEST_STALLED_LINE = "We couldn't find their volunteer page.";

/** No website on file and no stored page: nothing to read, so nothing is queued and nothing is promised. */
export const NO_SITE_LINE = "We don't have a website for this place, so we can't check it automatically.";

/** True once an open request is old enough to be called stalled. */
export function requestStalled(on: Date, now: Date = new Date()): boolean {
  return now.getTime() - on.getTime() >= REQUEST_STALE_DAYS * DAY_MS;
}

/** What the server says about this place for this student (my_listing_check_state). Both null = nothing to show. */
export interface ServerCheckState {
  /** Last finished read of the page in the past 24 h (a live check or the crawler's), or null. */
  checked_at: string | null;
  /** This student's open request in the past 14 days, or null. */
  requested_at: string | null;
  /** False = no website on file and no stored page (nothing could be read). Null/undefined = unknown (signed out, or not applied yet). */
  has_site?: boolean | null;
}

export type CheckPanel =
  | { kind: "none" }
  | { kind: "checked"; at: Date | null; noAnswer: boolean }
  | { kind: "requested"; on: Date }
  /** An open request that is older than REQUEST_STALE_DAYS: "We couldn't find their volunteer page. Ask again". */
  | { kind: "stalled"; on: Date };

const asDate = (iso: string | null | undefined): Date | null => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * What replaces the "Ask us to check" link. A read in the last day wins (the link stays away, because the server would refuse
 * another one), then an open request. `local` is what this device remembers; it is used only when the server has nothing
 * (signed out, or the migration is not applied yet).
 */
export function checkPanel(
  app: ListingApp | null,
  server: ServerCheckState | null | undefined,
  local: { checkedAt: Date | null | "unknown_time"; requestedAt: Date | null },
): CheckPanel {
  const sChecked = asDate(server?.checked_at);
  const sReq = asDate(server?.requested_at);
  const noAnswer = !app || app.status === "unknown";
  if (sChecked) return { kind: "checked", at: sChecked, noAnswer };
  if (local.checkedAt) return { kind: "checked", at: local.checkedAt === "unknown_time" ? null : local.checkedAt, noAnswer };
  const req = sReq ?? local.requestedAt;
  // A request only matters while we still have no answer.
  if (req && needsCheck(app)) return requestStalled(req) ? { kind: "stalled", on: req } : { kind: "requested", on: req };
  return { kind: "none" };
}

/** True when two instants fall on the same calendar day in the local time zone. */
export function sameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/**
 * Exactly why a live check was refused and when to try again. Reasons come from claim_listing_check() (see denialFor in the
 * check-listing function). Reasons that need no explanation beyond the function's own sentence pass it through.
 */
export function denialLine(reason: string | undefined, message: string | undefined): string {
  switch (reason) {
    case "requester_hour":
      return "You've used your live checks for this hour. You can try again in about an hour. We've queued this one.";
    case "requester_day":
      return "You've used today's live checks. They reset tomorrow. We've queued this one.";
    case "global_hour":
      return "We've reached our limit of live checks for this hour. Try again in about an hour. We've queued this one.";
    case "global_day":
      return "We've reached our limit of live checks for today. They reset tomorrow. We've queued this one.";
    case "recent_attempt":
      return "We couldn't read their site a little while ago, so we won't try again right away. We've queued this one for a person to look at.";
    default:
      return message ?? "We couldn't run a live check just now.";
  }
}

/** What a signed-out visitor sees when a request row really was filed. Never promises a time. */
export const SIGNED_OUT_QUEUED_MESSAGE = "We've queued this check. Create a free account to check this place's site now.";
/** ... and when nothing was filed (the queue refused or could not be reached). */
export const SIGNED_OUT_CHECK_MESSAGE = "Create a free account to check this place's site now.";
/** The sign-in dialog title for "Ask us to check". */
export const signedOutCheckHeading = (queued: boolean): string => (queued ? SIGNED_OUT_QUEUED_MESSAGE : SIGNED_OUT_CHECK_MESSAGE);

/** Reasons where the answer is "not now, here is why and when": shown as the function worded them, with "we've queued this". */
export const CAP_REASONS = new Set(["requester_hour", "requester_day", "global_hour", "global_day", "recent_attempt", "paused", "no_site"]);

export type CheckView =
  | { kind: "result"; app: ListingApp; changed: boolean }
  | { kind: "still_unknown"; message: string }
  | { kind: "denied"; message: string; queued: boolean; reason?: string }
  | { kind: "failed"; message: string };

/** What the page shows for a function response. `queued` is filled in by the caller once the request is filed. */
export function viewForCheck(res: CheckResponse | null): CheckView {
  if (!res || res.ok === false) return { kind: "failed", message: "We couldn't run a check just now. Try again in a moment." };
  if (res.outcome === "denied") {
    const app = appFromCheck(res.result);
    // "Checked today" comes with the stored answer: show it instead of an apology.
    if (res.checked_today && app && app.status !== "unknown") return { kind: "result", app, changed: false };
    if (res.checked_today) return { kind: "still_unknown", message: READ_NO_ANSWER_LINE };
    return { kind: "denied", message: denialLine(res.reason, res.message), queued: false, reason: res.reason };
  }
  if (res.outcome === "ok" || res.outcome === "unchanged") {
    const app = appFromCheck(res.result);
    if (app && app.status !== "unknown") return { kind: "result", app, changed: res.changed === true };
    return { kind: "still_unknown", message: READ_NO_ANSWER_LINE };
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

/** Skip is remembered per place for this long, then the question may come back once. */
export const SURVEY_SKIP_DAYS = 30;

/** True when a stored skip time (ms since epoch) is still inside the window. */
export function surveySkipFresh(skippedAt: number | null | undefined, now: number = Date.now()): boolean {
  return typeof skippedAt === "number" && Number.isFinite(skippedAt) && skippedAt <= now && now - skippedAt < SURVEY_SKIP_DAYS * DAY_MS;
}

/** The columns listing_reports lets a student INSERT (migration 20261214000100: GRANT INSERT (user_id, opportunity_id, question, answer, note)). */
export const REPORT_INSERT_COLUMNS = ["user_id", "opportunity_id", "question", "answer", "note"] as const;
/** The columns it lets a student UPDATE. */
export const REPORT_UPDATE_COLUMNS = ["answer", "note"] as const;

/** The insert payload for one answer. user_id is left to the column default (auth.uid()), which the insert policy checks. */
export function reportInsertRow(opportunityId: string, question: SurveyQuestion, answer: string) {
  return { opportunity_id: opportunityId, question, answer };
}

export const SURVEY_PRIVACY = "Answers appear only as an anonymous count, never with your name. Only the ClinicalHours team can see who answered. A yes or no also asks us to re-check their page.";

/** The anonymous count from listing_student_reports: yes and no answers from the last 120 days, plus the month of the latest of each ("2026-12"). */
export interface StudentReports {
  yes: number;
  no: number;
  yes_latest: string | null;
  no_latest: string | null;
}

export function parseStudentReports(raw: unknown): StudentReports | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const m = (v: unknown) => (typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : null);
  const out = { yes: n(r.yes), no: n(r.no), yes_latest: m(r.yes_latest), no_latest: m(r.no_latest) };
  return out.yes + out.no > 0 ? out : null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function monthLabel(ym: string | null): string {
  if (!ym) return "";
  return `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
}

/**
 * The lines under the crawler's status line, one per answer that has any. Counts only, never names. When the students' answers
 * disagree with the crawler's status (disagreesWithCrawler), the same wording is used and the page's own status line above stays.
 */
export function studentReportLines(reports: StudentReports | null, storedStatus: string | null | undefined): string[] {
  if (!reports) return [];
  const lines: string[] = [];
  const one = (count: number, latest: string | null, answer: "yes" | "no") => {
    if (count <= 0) return;
    const what = answer === "yes" ? "taking volunteers" : "not taking volunteers";
    const when = count === 1 ? `(${monthLabel(latest)})` : `(latest ${monthLabel(latest)})`;
    const who = count === 1 ? "1 student said they were" : `${count} students said they were`;
    const differs = disagreesWithCrawler("taking_volunteers", answer, storedStatus) ? " That differs from what their page says." : "";
    lines.push(`${who} ${what} ${when}.${differs}`);
  };
  one(reports.yes, reports.yes_latest, "yes");
  one(reports.no, reports.no_latest, "no");
  return lines;
}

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
