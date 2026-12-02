import type { GrowthOverview, SignupDay } from "./api";

export interface SignupBucket {
  /** yyyy-MM-dd (UTC) of the bucket start (the Monday for weeks). */
  start: string;
  google: number;
  email: number;
  total: number;
}

const dayToDate = (day: string) => new Date(`${day.slice(0, 10)}T00:00:00Z`);
const toDay = (d: Date) => d.toISOString().slice(0, 10);

/** Monday (UTC) of the week containing `day`. */
export function weekStart(day: string): string {
  const d = dayToDate(day);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return toDay(d);
}

/** Group daily signup rows into UTC weeks (Monday start), oldest first. */
export function signupsByWeek(daily: SignupDay[]): SignupBucket[] {
  const map = new Map<string, SignupBucket>();
  for (const d of daily) {
    if (!d.day) continue;
    const start = weekStart(d.day);
    const b = map.get(start) ?? { start, google: 0, email: 0, total: 0 };
    b.google += d.google;
    b.email += d.email;
    b.total += d.google + d.email;
    map.set(start, b);
  }
  return [...map.values()].sort((a, b) => a.start.localeCompare(b.start));
}

export function signupsByDay(daily: SignupDay[]): SignupBucket[] {
  return daily.map((d) => ({ start: d.day.slice(0, 10), google: d.google, email: d.email, total: d.google + d.email }));
}

export interface ActivationStep {
  key: string;
  label: string;
  count: number;
  /** Denominator for the percentage (the first step, or the eligible cohort for "came back"). */
  base: number;
  rate: number | null;
}

const rate = (count: number, base: number) => (base > 0 ? count / base : null);

/**
 * Signed up -> onboarding done -> saved a place -> logged hours -> journal entry -> came back.
 * Steps are independent flags on the same signup cohort (not strictly nested), so each is a share
 * of everyone who signed up. "Came back" only counts students old enough to have had the chance
 * (signed up 7+ days ago), so its denominator is smaller.
 */
export function activationSteps(f: GrowthOverview["funnel"]): ActivationStep[] {
  const top = f.signed_up;
  return [
    { key: "signed_up", label: "Signed up", count: f.signed_up, base: top, rate: rate(f.signed_up, top) },
    { key: "onboarded", label: "Finished onboarding", count: f.onboarded, base: top, rate: rate(f.onboarded, top) },
    { key: "saved", label: "Saved a place", count: f.saved, base: top, rate: rate(f.saved, top) },
    { key: "hours", label: "Logged hours", count: f.hours, base: top, rate: rate(f.hours, top) },
    { key: "journal", label: "Wrote a journal entry", count: f.journal, base: top, rate: rate(f.journal, top) },
    {
      key: "returned",
      label: "Came back 7+ days later",
      count: f.returned,
      base: f.returned_eligible,
      rate: rate(f.returned, f.returned_eligible),
    },
  ];
}

export const PROFILE_FIELD_LABELS: Record<string, string> = {
  full_name: "Name",
  university: "University",
  graduation_year: "Graduation year",
  major: "Major",
  location: "City or state",
  application_cycle: "Application cycle",
  journey_stage: "Journey stage",
  gpa: "GPA",
  resume: "Resume",
  linkedin: "LinkedIn",
  avatar: "Photo",
  onboarding_complete: "Finished onboarding",
  heard_about: "How they heard about us",
};

export interface FillRow {
  key: string;
  label: string;
  filled: number;
  total: number;
  rate: number | null;
}

/** Profile fill rates, least-filled last so gaps are easy to spot at the bottom of a ranked list. */
export function fillRows(pf: GrowthOverview["profile_fill"]): FillRow[] {
  return pf.fields
    .map((f) => ({
      key: f.key,
      label: PROFILE_FIELD_LABELS[f.key] ?? f.key,
      filled: f.filled,
      total: pf.total,
      rate: rate(f.filled, pf.total),
    }))
    .sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0));
}

export const LISTING_STATUS_LABELS: Record<string, string> = {
  ok: "Link works",
  redirected: "Redirects elsewhere",
  broken: "Broken link",
  blocked: "Blocked the checker",
  timeout: "Timed out",
  parked: "Parked domain",
  unknown: "Not checked yet",
};

export function listingStatusLabel(status: string): string {
  return LISTING_STATUS_LABELS[status] ?? status;
}
