/** Pure helpers for the student profile, journey chip, benchmark and application kit. */
import { asksApplicationYear, normalizePath, type Path } from "@/lib/path";

export type JourneyStage = "exploring" | "building" | "applying" | "accepted";

export const STATE_CODES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO",
  connecticut: "CT", delaware: "DE", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID",
  illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY", louisiana: "LA",
  maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
  "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR",
  pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD",
  tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT", virginia: "VA", washington: "WA",
  "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "district of columbia": "DC",
};

const CODE_SET = new Set(Object.values(STATE_CODES));

/** "Texas" or "tx" -> "TX". Returns null when it is not a US state. */
export function stateToCode(state: string | null | undefined): string | null {
  const s = (state ?? "").trim();
  if (!s) return null;
  if (s.length === 2) {
    const up = s.toUpperCase();
    return CODE_SET.has(up) ? up : null;
  }
  return STATE_CODES[s.toLowerCase()] ?? null;
}

/**
 * Splits a trailing ", <US state>" off a city ("Bryan, Texas" -> city "Bryan", state "TX"). A city with no
 * recognised state suffix is returned as is, with state null.
 */
export function splitCityText(city: string): { city: string; state: string | null } {
  const i = city.lastIndexOf(",");
  if (i < 0) return { city: city.trim(), state: null };
  const code = stateToCode(city.slice(i + 1));
  if (!code) return { city: city.trim(), state: null };
  return { city: city.slice(0, i).trim(), state: code };
}

/**
 * The one way to read a profile's location. Older rows hold "Bryan, Texas" in `city`; this returns the clean
 * city and a state code (the state column wins; the suffix fills in when the column is empty or not a US state).
 */
export function profileCityState(p: { city?: string | null; state?: string | null } | null | undefined): { city: string; state: string | null } {
  const sp = splitCityText((p?.city ?? "").trim());
  return { city: sp.city, state: stateToCode(p?.state) ?? sp.state };
}

/** Year of the next AMCAS opening (June 1). Jan-June -> this year, July-Dec -> next year. */
export function thisCycleYear(now = new Date()): number {
  return now.getMonth() <= 5 ? now.getFullYear() : now.getFullYear() + 1;
}

export type ApplicationChoice = string;

/** Hint shown wherever the application year is asked, so the years are not mistaken for graduation years. */
export const APPLICATION_YEAR_HINT =
  "The year you plan to submit applications. Applications open around June 1 of that year. Separate from your graduation year.";

/**
 * One option list for every place that asks "When are you applying?" (onboarding, the dashboard prompt, Settings):
 * explicit years, then "Not sure yet" and "Already accepted". Keys are the year as a string, "exploring" or "accepted".
 */
export function applicationYearOptions(now = new Date()): { key: string; label: string }[] {
  const base = thisCycleYear(now);
  return [
    ...Array.from({ length: 4 }, (_, i) => ({ key: String(base + i), label: String(base + i) })),
    { key: "exploring", label: "Not sure yet" },
    { key: "accepted", label: "Already accepted" },
  ];
}

/** Profile columns for a picked option. Only this choice ever sets the application year, never the graduation year. */
export function applicationChoiceToProfile(
  choice: ApplicationChoice,
  now = new Date(),
): { application_cycle: number | null; journey_stage: JourneyStage } {
  if (choice === "accepted") return { application_cycle: null, journey_stage: "accepted" };
  const y = parseInt(choice, 10);
  if (!Number.isFinite(y)) return { application_cycle: null, journey_stage: "exploring" };
  return { application_cycle: y, journey_stage: stageForCycle(y, now) };
}

/** Stage implied by picking a specific cycle year in the profile editor. */
export function stageForCycle(year: number | null, now = new Date()): JourneyStage {
  if (year == null) return "exploring";
  return year <= thisCycleYear(now) ? "applying" : "building";
}

/** True once the student has answered "When are you applying?" in any form. */
export function journeyAnswered(p: { application_cycle?: number | null; journey_stage?: string | null }): boolean {
  return p.application_cycle != null || (!!p.journey_stage && p.journey_stage !== "");
}

// ---------------------------------------------------------------------------
// Completeness + "what this unlocks"
// ---------------------------------------------------------------------------

export interface ProfileLike {
  full_name?: string | null;
  university?: string | null;
  major?: string | null;
  graduation_year?: number | null;
  city?: string | null;
  state?: string | null;
  phone?: string | null;
  linkedin_url?: string | null;
  resume_url?: string | null;
  gpa?: number | null;
  application_cycle?: number | null;
  journey_stage?: string | null;
  pre_med_track?: string | null;
}

const filled = (v: unknown): boolean => (typeof v === "number" ? true : typeof v === "string" && v.trim() !== "");

export function isRealName(name: string | null | undefined): boolean {
  const n = (name ?? "").trim();
  return n !== "" && n.toLowerCase() !== "anonymous user";
}

export interface FieldStatus {
  key: string;
  label: string;
  done: boolean;
}

/** Fields that count toward the meter. Phone and LinkedIn are optional extras, weighted like the rest. */
export function profileFields(p: ProfileLike): FieldStatus[] {
  const hs = !asksApplicationYear(normalizePath(p.pre_med_track));
  const all: FieldStatus[] = [
    { key: "full_name", label: "Name", done: isRealName(p.full_name) },
    { key: "university", label: "School", done: filled(p.university) },
    { key: "graduation_year", label: "Graduation year", done: filled(p.graduation_year) },
    { key: "application_cycle", label: "Application year", done: p.application_cycle != null || p.journey_stage === "exploring" || p.journey_stage === "accepted" },
    { key: "major", label: "Major", done: filled(p.major) },
    { key: "location", label: "City and state", done: filled(p.city) && filled(p.state) },
    { key: "resume_url", label: "Resume", done: filled(p.resume_url) },
    { key: "linkedin_url", label: "LinkedIn", done: filled(p.linkedin_url) },
    { key: "phone", label: "Phone", done: filled(p.phone) },
    { key: "gpa", label: "GPA", done: filled(p.gpa) },
  ];
  // High schoolers have no application year or major to give yet.
  return hs ? all.filter((f) => f.key !== "application_cycle" && f.key !== "major") : all;
}

/** What a student must have before posting a review, question or answer. Same labels and rules as the Settings meter. */
export const GATE_FIELD_KEYS = ["full_name", "university", "major", "graduation_year"] as const;

/** Gate fields still empty. Major is dropped for high school, exactly as in the Settings meter. */
export function gateMissing(p: ProfileLike): FieldStatus[] {
  return profileFields(p).filter((f) => (GATE_FIELD_KEYS as readonly string[]).includes(f.key) && !f.done);
}

/** The `profile_completed` event: school, graduation year and state are all filled. */
export function isProfileComplete(p: ProfileLike | null | undefined): boolean {
  return !!p && filled(p.university) && filled(p.graduation_year) && filled(p.state);
}

export function completenessPercent(p: ProfileLike): number {
  const f = profileFields(p);
  return Math.round((f.filter((x) => x.done).length / f.length) * 100);
}

export interface Unlock {
  feature: string;
  needs: string;
  done: boolean;
}

/** One-line payoff shown under the fields that nothing student-facing uses. Matches the hospital applicant views. */
export const HOSPITAL_ONLY_PAYOFF = "Used for: hospital applications. A hospital sees it only when you apply to one of its openings.";

export function profileUnlocks(p: ProfileLike & { gpa?: number | null }): Unlock[] {
  const f = Object.fromEntries(profileFields(p).map((x) => [x.key, x.done]));
  const location = !!f.location;
  const school = !!f.university;
  const unlocks: Unlock[] = [
    { feature: "Openings near you", needs: "City and state, or school", done: location || school },
    { feature: "Class benchmark", needs: "Graduation year", done: !!f.graduation_year },
    { feature: "Pace to your cycle", needs: "Application year", done: !!f.application_cycle },
    {
      feature: "Application kit",
      needs: "Name, school, grad year, and your logged hours",
      done: !!f.full_name && school && !!f.graduation_year,
    },
    {
      feature: "Hospital applications",
      needs: "Phone, LinkedIn, GPA, resume and major go to a hospital only when you apply to one of its openings",
      done: [p.phone, p.linkedin_url, p.resume_url, p.major, p.gpa].some(filled),
    },
  ];
  return asksApplicationYear(normalizePath(p.pre_med_track)) ? unlocks : unlocks.filter((u) => u.feature !== "Pace to your cycle");
}

// ---------------------------------------------------------------------------
// Benchmark
// ---------------------------------------------------------------------------

export interface BenchmarkData {
  graduation_year?: number | null;
  cohort_size?: number | null;
  my_hours?: number | null;
  median_hours?: number | null;
  percentile?: number | null;
}

export const ADVISOR_BANDS = [100, 150, 250] as const;

export interface AdvisorTargets {
  bands: readonly number[];
  /** What the numbers count, for the caption: "hours", "patient care hours", "shadowing hours". */
  unit: string;
}

/**
 * Reference hour bands per path. Pre-nursing and high school have no common advisor target, so they get none
 * (null) rather than the MD-generic 100/150/250.
 */
export function advisorTargets(path: Path | null | undefined): AdvisorTargets | null {
  switch (path) {
    case "pre_pa":
      return { bands: [500, 1000, 2000], unit: "patient care hours" };
    case "pre_dental":
      return { bands: [50, 100, 150], unit: "shadowing hours" };
    case "pre_nursing":
    case "high_school":
      return null;
    default:
      return { bands: ADVISOR_BANDS, unit: "hours" };
  }
}
export const MIN_COHORT = 10;

export type BenchmarkView =
  | { kind: "need_year" }
  | { kind: "bands"; hours: number; nextBand: number | null; reached: number[] }
  | { kind: "cohort"; percentile: number; classYear: number; median: number | null };

export function benchmarkView(b: BenchmarkData | null | undefined, myHoursFallback = 0, bandList: readonly number[] = ADVISOR_BANDS): BenchmarkView {
  if (!b || !b.graduation_year) return { kind: "need_year" };
  const cohort = b.cohort_size ?? 0;
  const hours = Number(b.my_hours ?? myHoursFallback) || 0;
  // Zero data (no hours yet, or a cohort median of 0) would read as "ahead of 0%": show goal bands instead.
  if (cohort < MIN_COHORT || b.percentile == null || hours <= 0 || !(Number(b.median_hours) > 0)) {
    const reached = bandList.filter((x) => hours >= x);
    const next = bandList.find((x) => hours < x) ?? null;
    return { kind: "bands", hours, nextBand: next, reached: [...reached] };
  }
  return {
    kind: "cohort",
    percentile: Math.max(0, Math.min(100, Math.round(b.percentile))),
    classYear: b.graduation_year,
    median: b.median_hours ?? null,
  };
}

// ---------------------------------------------------------------------------
// Application kit aggregation
// ---------------------------------------------------------------------------

export interface KitEntry {
  activity_type: string | null;
  hours: number | null;
  site: string;
  entry_date: string;
  supervisor_name: string | null;
}

export interface Tally {
  label: string;
  hours: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function tallyBy(entries: KitEntry[], pick: (e: KitEntry) => string): Tally[] {
  const m = new Map<string, number>();
  for (const e of entries) {
    const key = pick(e).trim() || "Other";
    m.set(key, (m.get(key) ?? 0) + (e.hours ?? 0));
  }
  return [...m.entries()]
    .map(([label, hours]) => ({ label, hours: round1(hours) }))
    .sort((a, b) => b.hours - a.hours || a.label.localeCompare(b.label));
}

export function totalHours(entries: KitEntry[]): number {
  return round1(entries.reduce((s, e) => s + (e.hours ?? 0), 0));
}

export interface KitExperience {
  site: string;
  firstDate: string;
  lastDate: string;
  hours: number;
  supervisor: string | null;
  types: string[];
}

/** One line per site: date range, total hours, most recent named supervisor. */
export function groupExperiences(entries: KitEntry[]): KitExperience[] {
  const m = new Map<string, KitExperience>();
  const sorted = [...entries].sort((a, b) => a.entry_date.localeCompare(b.entry_date));
  for (const e of sorted) {
    const site = e.site.trim() || "Other";
    const cur = m.get(site) ?? { site, firstDate: e.entry_date, lastDate: e.entry_date, hours: 0, supervisor: null, types: [] };
    cur.lastDate = e.entry_date;
    cur.hours += e.hours ?? 0;
    if (e.supervisor_name?.trim()) cur.supervisor = e.supervisor_name.trim();
    const t = (e.activity_type ?? "").trim();
    if (t && !cur.types.includes(t)) cur.types.push(t);
    m.set(site, cur);
  }
  return [...m.values()].map((x) => ({ ...x, hours: round1(x.hours) })).sort((a, b) => b.hours - a.hours);
}

export function formatDateRange(first: string, last: string): string {
  const fmt = (s: string) => {
    const d = new Date(`${s.slice(0, 10)}T00:00:00`);
    return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
  };
  const a = fmt(first);
  const b = fmt(last);
  return a === b ? a : `${a} to ${b}`;
}

export interface KitContact {
  name: string;
  email: string;
  site: string;
}

export function dedupeContacts(rows: { name: string | null; email: string | null; site: string }[]): KitContact[] {
  const seen = new Set<string>();
  const out: KitContact[] = [];
  for (const r of rows) {
    const name = (r.name ?? "").trim();
    const email = (r.email ?? "").trim();
    if (!name && !email) continue;
    const key = `${name.toLowerCase()}|${email.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, email, site: r.site });
  }
  return out;
}

export function humanizeType(t: string | null | undefined): string {
  const s = (t ?? "").trim();
  if (!s) return "Other";
  const spaced = s.replace(/[_-]+/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Normalize a typed LinkedIn value: adds https:// when missing. */
export function normalizeLinkedIn(v: string): string {
  const s = v.trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s.replace(/^\/+/, "")}`;
}

/** Fields we may overwrite from Google metadata. */
export function googleFill(
  profile: { full_name?: string | null; avatar_url?: string | null } | null,
  meta: Record<string, unknown> | undefined,
): { full_name?: string; avatar_url?: string } {
  const out: { full_name?: string; avatar_url?: string } = {};
  const m = meta ?? {};
  const name = [m.full_name, m.name].find((x) => typeof x === "string" && x.trim() !== "") as string | undefined;
  const avatar = [m.avatar_url, m.picture].find((x) => typeof x === "string" && x.trim() !== "") as string | undefined;
  if (!isRealName(profile?.full_name) && name) out.full_name = name.trim().slice(0, 100);
  if (!(profile?.avatar_url ?? "").trim() && avatar) out.avatar_url = avatar.trim();
  return out;
}
