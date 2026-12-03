import { centralWeekStart } from "./centralTime";
import type { GrowthOverview, GrowthSegment, SignupDay } from "./api";

export interface SignupBucket {
  /** yyyy-MM-dd (Central day) of the bucket start (the Monday for weeks). */
  start: string;
  google: number;
  email: number;
  total: number;
}

/** Monday of the Central-time week containing the Central calendar day `day` (yyyy-MM-dd). */
export function weekStart(day: string): string {
  return centralWeekStart(day);
}

/** Group daily signup rows into Central-time weeks (Monday start), oldest first. */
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

// ---------------------------------------------------------------------------
// Funnels split by sign-up method and by entry page type (get_growth_breakdown)
// ---------------------------------------------------------------------------

export const METHOD_LABELS: Record<string, string> = { google: "Google", email: "Email and password" };

/** Entry page types in display order; the key is what analytics_entry_page_type() returns. */
export const ENTRY_LABELS: Record<string, string> = {
  listing: "A listing page",
  home: "Home page",
  guide: "A guide",
  state_hub: "State or city hub",
  other: "Other page",
  not_recorded: "Not recorded",
};
const ENTRY_ORDER = Object.keys(ENTRY_LABELS);

export interface BreakdownRow {
  key: string;
  label: string;
  signedUp: number;
  /** Shares of `signedUp` (null when the segment is empty). */
  onboarded: number | null;
  saved: number | null;
  hours: number | null;
  journal: number | null;
  /** Share of the segment's sign-ups old enough to have had the chance (7 days / 14 days). */
  returned: number | null;
  returnedEligible: number;
  week2: number | null;
  week2Eligible: number;
}

const share = (n: number, d: number) => (d > 0 ? n / d : null);

function emptySegment(dim: GrowthSegment["dim"], key: string): GrowthSegment {
  return { dim, key, signed_up: 0, onboarded: 0, saved: 0, hours: 0, journal: 0, returned_eligible: 0, returned: 0, week2_eligible: 0, week2_returned: 0 };
}

function toRow(s: GrowthSegment, label: string): BreakdownRow {
  return {
    key: s.key,
    label,
    signedUp: s.signed_up,
    onboarded: share(s.onboarded, s.signed_up),
    saved: share(s.saved, s.signed_up),
    hours: share(s.hours, s.signed_up),
    journal: share(s.journal, s.signed_up),
    returned: share(s.returned, s.returned_eligible),
    returnedEligible: s.returned_eligible,
    week2: share(s.week2_returned, s.week2_eligible),
    week2Eligible: s.week2_eligible,
  };
}

/** Rows for one dimension. Methods: Google then email. Entry types: fixed order, empty types dropped except "Not recorded". */
export function breakdownRows(segments: GrowthSegment[], dim: "method" | "entry"): BreakdownRow[] {
  const mine = segments.filter((s) => s.dim === dim);
  if (dim === "method") {
    return ["google", "email"].map((k) => toRow(mine.find((m) => m.key === k) ?? emptySegment("method", k), METHOD_LABELS[k]));
  }
  return ENTRY_ORDER.map((k) => ({ k, s: mine.find((m) => m.key === k) }))
    .filter(({ k, s }) => (s && s.signed_up > 0) || k === "not_recorded")
    .map(({ k, s }) => toRow(s ?? emptySegment("entry", k), ENTRY_LABELS[k]));
}

/** Headline: share of students (signed up at least 14 days ago) who were active 7 to 14 days after signing up. */
export function week2Headline(segments: GrowthSegment[]): { returned: number; eligible: number; rate: number | null } {
  const all = segments.find((s) => s.dim === "all");
  const returned = all?.week2_returned ?? 0;
  const eligible = all?.week2_eligible ?? 0;
  return { returned, eligible, rate: share(returned, eligible) };
}

// ---------------------------------------------------------------------------
// Feature usage from tool_used events: grouped by feature + action, no list to maintain
// ---------------------------------------------------------------------------

export interface FeatureActionGroup {
  feature: string;
  uses: number;
  actions: { action: string; count: number; users: number }[];
}

/** Group get_product_usage().actions by feature (the `tool` value, which trackFeature sets to the feature). Busiest feature first. */
export function groupFeatureActions(actions: { tool: string; action: string; count: number; users: number }[]): FeatureActionGroup[] {
  const map = new Map<string, FeatureActionGroup>();
  for (const a of actions) {
    const g = map.get(a.tool) ?? { feature: a.tool, uses: 0, actions: [] };
    g.uses += a.count;
    g.actions.push({ action: a.action, count: a.count, users: a.users });
    map.set(a.tool, g);
  }
  const out = [...map.values()];
  for (const g of out) g.actions.sort((x, y) => y.count - x.count || x.action.localeCompare(y.action));
  return out.sort((x, y) => y.uses - x.uses || x.feature.localeCompare(y.feature));
}

// ---------------------------------------------------------------------------
// Account gate: trackFeature("wall", "<event>.<surface>.<trigger>") rows from get_product_usage, no new SQL
// ---------------------------------------------------------------------------

export const WALL_SURFACES: { key: string; label: string }[] = [
  { key: "listing", label: "Listing page" },
  { key: "search", label: "Search" },
  { key: "map", label: "Map" },
  { key: "other", label: "Other pages" },
];

export const WALL_TRIGGER_LABELS: Record<string, string> = {
  apply_link: "Application link",
  save: "Save",
  tell_me: "Tell me when it opens",
  ask_check: "Ask us to check",
  find_link: "Find application link",
  reminder: "Email reminder",
  see_more: "See more results",
  map_card: "4th map card",
  saved_only: "Saved only (map)",
  meter: "3-listing nudge",
  sticky_bar: "Sticky sign-up bar",
};

export interface WallRow {
  key: string;
  label: string;
  /** Sheets opened (or nudges shown). */
  shown: number;
  /** Google + email + sign-in taps. */
  clicks: number;
  signups: number;
  /** signups / shown. null when nothing was shown or signups exceed shown (shown is undercounted: see the card note). */
  rate: number | null;
}

interface UsageAction {
  tool: string;
  action: string;
  count: number;
  users: number;
}

type Parsed = { event: string; surface: string; trigger: string; count: number };

function parseWall(actions: UsageAction[]): Parsed[] {
  const out: Parsed[] = [];
  for (const a of actions) {
    if (a.tool !== "wall") continue;
    const [event, surface, trigger] = a.action.split(".");
    if (event && surface && trigger) out.push({ event, surface, trigger, count: a.count });
  }
  return out;
}

const rateOf = (shown: number, signups: number) => (shown > 0 && signups <= shown ? signups / shown : null);

function rowFor(rows: Parsed[], key: string, label: string): WallRow {
  const n = (...events: string[]) => rows.filter((r) => events.includes(r.event)).reduce((s, r) => s + r.count, 0);
  const shown = n("shown");
  const signups = n("converted");
  return { key, label, shown, clicks: n("google", "email", "signin"), signups, rate: rateOf(shown, signups) };
}

/** By surface (plus a total) and by what triggered the sheet. Triggers with no events are dropped. */
export function wallSummary(actions: UsageAction[]): { rows: WallRow[]; total: WallRow; triggers: WallRow[] } {
  const parsed = parseWall(actions);
  const rows = WALL_SURFACES.map((s) => rowFor(parsed.filter((p) => p.surface === s.key), s.key, s.label));
  const triggerKeys = [...new Set(parsed.map((p) => p.trigger))];
  const triggers = triggerKeys
    .map((t) => rowFor(parsed.filter((p) => p.trigger === t), t, WALL_TRIGGER_LABELS[t] ?? t))
    .sort((a, b) => b.shown - a.shown || a.label.localeCompare(b.label));
  return { rows, total: rowFor(parsed, "all", "All surfaces"), triggers };
}
