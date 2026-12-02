import type { EmailKind } from "./types.ts";

/** Pure rules: who may get what, dedupe keys, digest math, reminder windows. */

export interface EmailPrefs {
  announcements: boolean;
  reminders: boolean;
  weekly_digest: boolean;
  openings: boolean;
  unsubscribed_all: boolean;
}

/** What a person with no email_preferences row gets. Mirrors public.email_eligible() in the migration. */
export const DEFAULT_PREFS: EmailPrefs = {
  announcements: true,
  reminders: true,
  weekly_digest: false,
  openings: false,
  unsubscribed_all: false,
};

const PREF_FOR_KIND: Record<Exclude<EmailKind, "verification">, keyof EmailPrefs> = {
  announcement: "announcements",
  reminder: "reminders",
  digest: "weekly_digest",
  openings: "openings",
};

export interface Candidate {
  prefs?: Partial<EmailPrefs> | null;
  emailConfirmed: boolean;
  internal: boolean;
  anonymous?: boolean;
}

/** Same filter as the SQL function, usable in tests and for sanity checks. */
export function isEligible(kind: EmailKind, c: Candidate): boolean {
  if (kind === "verification") return true;
  if (!c.emailConfirmed || c.internal || c.anonymous) return false;
  const prefs = { ...DEFAULT_PREFS, ...(c.prefs ?? {}) };
  if (prefs.unsubscribed_all) return false;
  return Boolean(prefs[PREF_FOR_KIND[kind]]);
}

// ---------------------------------------------------------------- dedupe keys

const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD in UTC. */
export function dayKey(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** ISO week, e.g. 2026-W50 (UTC). A weekly email uses this so a re-run in the same week sends nothing twice. */
export function isoWeekKey(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = Date.UTC(t.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((t.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${pad(week)}`;
}

export const announcementKey = (slug: string) => `announcement:${slug.toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 60)}`;
export const reminderKey = (d: Date) => `reminders:${dayKey(d)}`;
export const digestKey = (d: Date) => `digest:${isoWeekKey(d)}`;
export const openingsKey = (d: Date) => `openings:${isoWeekKey(d)}`;

/** Stable short hash (FNV-1a, 32-bit) for idempotency keys. Not for security. */
export function shortHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

// ---------------------------------------------------------------- digest math

export interface HoursProgress {
  logged: number;
  goal: number | null;
  /** 0 to 100, whole number. null when there is no goal. */
  percent: number | null;
  remaining: number | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function hoursProgress(logged: number, goal: number | null | undefined): HoursProgress {
  const l = Number.isFinite(logged) && logged > 0 ? round1(logged) : 0;
  const g = goal && Number.isFinite(goal) && goal > 0 ? goal : null;
  return {
    logged: l,
    goal: g,
    percent: g ? Math.min(100, Math.round((l / g) * 100)) : null,
    remaining: g ? Math.max(0, round1(g - l)) : null,
  };
}

/** "12.5" or "12": drop a trailing .0. */
export function fmtHours(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export interface DigestInput {
  hoursLogged: number;
  hoursGoal: number | null;
  followUps: number;
  openingsNear: number;
  city: string | null;
}

/** Skip the digest when there would be nothing to say. */
export function digestHasContent(i: DigestInput): boolean {
  return i.hoursLogged > 0 || i.followUps > 0 || i.openingsNear > 0;
}

// ---------------------------------------------------------------- reminder windows

export interface DueItem {
  id: string;
  name: string;
  /** YYYY-MM-DD */
  date: string;
  /** Tracker status; finished items never trigger reminders. */
  status?: string | null;
}

const FINISHED = new Set(["Accepted", "Rejected", "Archived"]);

const daysBetween = (a: string, b: string) =>
  Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86_400_000);

/**
 * Follow-ups: due today or up to `lookbackDays` ago (older ones are stale; we do not nag about last month).
 * Deadlines: today through `aheadDays` from now.
 */
export function splitDue(
  followUps: DueItem[],
  deadlines: DueItem[],
  today: string,
  opts: { lookbackDays?: number; aheadDays?: number } = {},
) {
  const lookback = opts.lookbackDays ?? 3;
  const ahead = opts.aheadDays ?? 3;
  const live = (i: DueItem) => !i.status || !FINISHED.has(i.status);
  return {
    followUps: followUps
      .filter((i) => live(i) && i.date <= today && daysBetween(i.date, today) <= lookback)
      .sort((a, b) => a.date.localeCompare(b.date)),
    deadlines: deadlines
      .filter((i) => live(i) && i.date >= today && daysBetween(today, i.date) <= ahead)
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

// ---------------------------------------------------------------- places

const STATE_CODES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT",
  delaware: "DE", "district of columbia": "DC", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID",
  illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME",
  maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS", missouri: "MO",
  montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM",
  "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR",
  pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN",
  texas: "TX", utah: "UT", vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV",
  wisconsin: "WI", wyoming: "WY",
};

/** "Texas" or "tx" -> "TX"; anything else -> null. */
export function stateCode(s: string | null | undefined): string | null {
  const v = (s ?? "").trim();
  if (/^[A-Za-z]{2}$/.test(v)) {
    const up = v.toUpperCase();
    return Object.values(STATE_CODES).includes(up) ? up : null;
  }
  return STATE_CODES[v.toLowerCase()] ?? null;
}

/** First name for greetings; "there" when unknown. */
export function firstNameOf(fullName: string | null | undefined): string {
  const n = (fullName ?? "").trim();
  if (!n || n.toLowerCase() === "anonymous user") return "there";
  return n.split(/\s+/)[0].slice(0, 40);
}
