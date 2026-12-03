/**
 * Career path (stored in profiles.pre_med_track). Drives the hours-goal default and which
 * application system the app names in its copy. Pure: no React, no Supabase.
 */
export type Path = "pre_med" | "pre_pa" | "pre_nursing" | "pre_dental" | "high_school" | "other";

export const PATH_CHOICES: { key: Path; label: string }[] = [
  { key: "pre_med", label: "Pre-med" },
  { key: "pre_pa", label: "Pre-PA" },
  { key: "pre_nursing", label: "Pre-nursing" },
  { key: "pre_dental", label: "Pre-dental" },
  { key: "high_school", label: "High school student" },
  { key: "other", label: "Other" },
];

const PATHS = new Set<string>(PATH_CHOICES.map((c) => c.key));

/** Column value to a known path. Unknown or empty values (including legacy free text) give null. */
export function normalizePath(value: string | null | undefined): Path | null {
  const v = (value ?? "").trim();
  return PATHS.has(v) ? (v as Path) : null;
}

/**
 * Old free-text values in profiles.pre_med_track that unambiguously mean one path ("Pre-PA Track", "Traditional").
 * Anything else, including long sentences, stays unrecognised. Mirrored by the SQL in
 * supabase/migrations/20261212000500_profiles_legacy_path.sql: keep the two in step.
 */
export function legacyPath(value: string | null | undefined): Path | null {
  const v = (value ?? "").trim().toLowerCase();
  if (!v) return null;
  if (/^(pre[ -]?pa( track)?|pa( school)?|pre[ -]?physician assistant)$/.test(v)) return "pre_pa";
  if (/^(pre[ -]?dental( track)?|dentistry|dental( school)?|traditional pre[ -]?dental)$/.test(v)) return "pre_dental";
  if (/^(pre[ -]?nursing( track)?|nursing)$/.test(v)) return "pre_nursing";
  if (/^(pre[ -]?med(ical)?( track)?|traditional|traditonal|tradititonal|trad|md)$/.test(v)) return "pre_med";
  return normalizePath(v);
}

/** Hours goal when the student has not set one. Never applied over a goal they chose. */
export const DEFAULT_GOAL_BY_PATH: Record<Path, number> = {
  pre_med: 150,
  pre_pa: 2000, // patient care hours: most PA programs expect 1,000 to 2,000+
  pre_dental: 100, // shadowing-focused
  pre_nursing: 100,
  high_school: 50,
  other: 150,
};

export const FALLBACK_GOAL = 150;

export function defaultGoalForPath(path: Path | null | undefined): number {
  return path ? DEFAULT_GOAL_BY_PATH[path] : FALLBACK_GOAL;
}

export interface ApplicationSystem {
  /** Reads naturally after "for" or "what ... asks": "AMCAS", "CASPA", or "your application". */
  name: string;
  /** False for neutral wording (high school, other), where no named system applies. */
  named: boolean;
}

/** The application service to name in UI copy. Before a path is chosen the wording is neutral ("your application"), never AMCAS. */
export function applicationSystem(path: Path | null | undefined): ApplicationSystem {
  switch (path) {
    case "pre_pa":
      return { name: "CASPA", named: true };
    case "pre_dental":
      return { name: "AADSAS", named: true };
    case "pre_nursing":
      return { name: "NursingCAS", named: true };
    case "pre_med":
      return { name: "AMCAS", named: true };
    default:
      // high school, other, or no path chosen yet
      return { name: "your application", named: false };
  }
}

/** Base name of the hours summary download: "amcas-activities", "caspa-activities", or just "activities" when no service is named. */
export function activitiesFileName(sys: ApplicationSystem): string {
  return sys.named ? `${sys.name.toLowerCase()}-activities` : "activities";
}

/**
 * What the student is working toward, for sentences like "why you want to ___". Only pre-med says physician;
 * a path that is unknown or has no single career (high school, other) stays neutral rather than guessing.
 */
export function careerGoalPhrase(path: Path | null | undefined): string {
  switch (path) {
    case "pre_med":
      return "become a physician";
    case "pre_pa":
      return "become a PA";
    case "pre_nursing":
      return "become a nurse";
    case "pre_dental":
      return "become a dentist";
    default:
      return "work in health care";
  }
}

/** True when AMCAS and AAMC wording applies: pre-med only. AMCAS limits (Most Meaningful, 1,325 characters) are not CASPA or NursingCAS concepts. */
export function usesAmcas(path: Path | null | undefined): boolean {
  return applicationSystem(path).name === "AMCAS";
}

/** Marketing and tool lists keep the AMCAS tools in view for visitors who have not chosen a path yet. */
export function showsAmcasTools(path: Path | null | undefined): boolean {
  return !path || path === "pre_med";
}

/** High schoolers have no application year or major to give yet. */
export function asksApplicationYear(path: Path | null | undefined): boolean {
  return path !== "high_school";
}

export const asksMajor = asksApplicationYear;

/** PCE vs HCE tags and totals are a PA-school concept. */
export function tracksCareLevel(path: Path | null | undefined): boolean {
  return path === "pre_pa";
}

export type CareLevel = "pce" | "hce";

export const CARE_LEVELS: { key: CareLevel; label: string; hint: string }[] = [
  { key: "pce", label: "Patient care (PCE)", hint: "Hands-on care: EMT, CNA, MA, phlebotomy, nursing aide" },
  { key: "hce", label: "Healthcare (HCE)", hint: "Around care but not hands-on: scribing, shadowing, clinic volunteering" },
];

export function normalizeCareLevel(v: string | null | undefined): CareLevel | null {
  return v === "pce" || v === "hce" ? v : null;
}

/** Separate totals for PCE, HCE and untagged hours. */
export function careLevelTotals(rows: { hours: number; care_level: CareLevel | null }[]): { pce: number; hce: number; untagged: number } {
  const t = { pce: 0, hce: 0, untagged: 0 };
  for (const r of rows) {
    const h = Number.isFinite(r.hours) ? r.hours : 0;
    if (r.care_level === "pce") t.pce += h;
    else if (r.care_level === "hce") t.hce += h;
    else t.untagged += h;
  }
  return t;
}
