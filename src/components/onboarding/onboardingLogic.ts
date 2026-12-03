import { journeyAnswered, profileCityState, splitCityText, type ProfileLike } from "@/components/profile/profileLogic";
import { isNewAccount } from "@/components/tour/tourLogic";
import { PATH_CHOICES, asksApplicationYear, normalizePath, type Path } from "@/lib/path";

/** Values stored in profiles.pre_med_track. */
export type TrackChoice = Path;

export const TRACK_CHOICES: { key: TrackChoice; label: string }[] = PATH_CHOICES;

/** Column value for a chip. Keys are the column values, so this is the identity for known choices. */
export function trackToColumn(choice: TrackChoice): string {
  return TRACK_CHOICES.find((c) => c.key === choice)?.key ?? "other";
}

export type OnboardingFlag = "done" | "skipped";

export const onboardingStorageKey = (userId: string) => `ch_onboarding:v1:${userId}`;

export function readOnboardingFlag(userId: string): OnboardingFlag | null {
  try {
    const v = localStorage.getItem(onboardingStorageKey(userId));
    return v === "done" || v === "skipped" ? v : null;
  } catch {
    return null;
  }
}

export function writeOnboardingFlag(userId: string, flag: OnboardingFlag): void {
  try {
    localStorage.setItem(onboardingStorageKey(userId), flag);
  } catch {
    /* blocked: profiles.onboarding_complete still prevents a repeat */
  }
}

export interface OnboardingProfile extends ProfileLike {
  application_cycle?: number | null;
  journey_stage?: string | null;
  onboarding_complete?: boolean | null;
  heard_about?: string | null;
}

/** The setup questions. All optional; this says which ones the profile still has no answer for. */
export interface SetupQuestions {
  path: boolean;
  city: boolean;
  /** "How did you find ClinicalHours?" Asked only while heard_about is empty. Never decides whether the card shows. */
  heard: boolean;
}

export function missingQuestions(p: OnboardingProfile): SetupQuestions {
  const loc = profileCityState(p);
  return { path: !normalizePath(p.pre_med_track), city: !loc.city || !loc.state, heard: !p.heard_about?.trim() };
}

/**
 * Where the one setup prompt is drawn: inline at the top of the dashboard, in flow on the pages that used to get the banner
 * ("strip": Hours, Applications, the list), or as a small bottom card on listing pages ("sheet"). Same component, same words.
 */
export type SetupSurface = "inline" | "sheet" | "strip";

/** The one line every surface starts as, and the title of the expanded card. */
export const SETUP_LINE = "A few quick questions so results fit you";

/** The dashboard card starts open only on a student's very first visit; afterwards it is the one-liner like everywhere else. */
export const setupSeenKey = (userId: string) => `ch_setup_seen:v1:${userId}`;

export function readSetupSeen(userId: string): boolean {
  try {
    return localStorage.getItem(setupSeenKey(userId)) === "1";
  } catch {
    return true; // storage blocked: never force it open
  }
}

export function writeSetupSeen(userId: string): void {
  try {
    localStorage.setItem(setupSeenKey(userId), "1");
  } catch {
    /* ignore */
  }
}

/** Expanded on the dashboard's first visit (or when asked for with ?setup=1); every other surface and visit starts collapsed. */
export function setupStartsExpanded(surface: SetupSurface, firstVisit: boolean, forced: boolean): boolean {
  return forced || (surface === "inline" && firstVisit);
}

/** Pages where a new account may land after sign-up and see the compact card (listing pages, never marketing). */
const SHEET_PREFIXES = ["/opportunities/", "/clinical-volunteering"];

export const sheetPathEligible = (pathname: string): boolean => SHEET_PREFIXES.some((p) => pathname.startsWith(p));

export interface SetupCardInput {
  surface: SetupSurface;
  pathname: string;
  /** Signed-in student (not a guest, not a hospital member or admin). */
  isStudent: boolean;
  /** null until the profile has loaded. */
  profile: OnboardingProfile | null;
  userCreatedAt: string | null | undefined;
  storageFlag: OnboardingFlag | null;
  /** "Set up your profile" (?setup=1): show on the dashboard even if dismissed or finished. */
  forced?: boolean;
  now?: Date;
}

/**
 * "show": draw the card. "mark_complete": nothing left to ask, so quietly count setup as done.
 * "hide": do nothing. Never blocks: the card is inline or a small bottom card, and every way out keeps what was picked.
 */
export function setupCardDecision(i: SetupCardInput): "show" | "mark_complete" | "hide" {
  if (!i.isStudent || !i.profile) return "hide";
  if (i.forced) return i.surface === "inline" && i.pathname === "/dashboard" ? "show" : "hide";
  if (i.surface === "strip") {
    // The in-flow one-liner on Hours, Applications and the list: any account that has not answered or skipped yet.
    if (!STRIP_PATHS.includes(i.pathname) || i.profile.onboarding_complete === true || i.storageFlag) return "hide";
    const q = missingQuestions(i.profile);
    return q.path || q.city ? "show" : "hide";
  }
  if (i.surface === "inline" ? i.pathname !== "/dashboard" : i.pathname === "/dashboard" || !sheetPathEligible(i.pathname)) return "hide";
  if (i.profile.onboarding_complete === true || i.storageFlag) return "hide";
  const q = missingQuestions(i.profile);
  if (!q.path && !q.city) return isNewAccount(i.userCreatedAt, i.now) ? "mark_complete" : "hide";
  // The compact card is only for accounts that just signed up. Older ones get the dashboard card and the strip.
  if (i.surface === "sheet" && !isNewAccount(i.userCreatedAt, i.now)) return "hide";
  return "show";
}

/** With no action on the page, the compact setup sheet waits this long before showing (one line, collapsed). */
export const SHEET_REVEAL_MS = 20_000;

/** How long to wait before showing the compact sheet: none once the student has acted on the page, else SHEET_REVEAL_MS. */
export function sheetRevealDelay(acted: boolean): number {
  return acted ? 0 : SHEET_REVEAL_MS;
}

/** First-run decisions wait for auth to settle; a stale canEdit/isGuest must never be acted on. */
export function authSettled({ isReady, loading }: { isReady: boolean; loading: boolean }): boolean {
  return isReady && !loading;
}

/**
 * City search returns "Austin, Texas". Splits a trailing ", <US state>" off the city and returns it as a
 * state code, so the student never has to type the state twice. A city with no state suffix is returned as is.
 */
export const splitCityState = splitCityText;

/** Reads ?setup=1 from a query string. `rest` is the query string without it ("" or "?a=b"). */
export function parseSetupParam(search: string): { setup: boolean; rest: string } {
  const params = new URLSearchParams(search);
  const setup = params.get("setup") === "1";
  if (!setup) return { setup: false, rest: search };
  params.delete("setup");
  const q = params.toString();
  return { setup: true, rest: q ? `?${q}` : "" };
}

/** Signed-in student pages where the slim "set up your path and city" strip may appear. Never marketing or SEO pages. */
export const STRIP_PATHS = ["/opportunities", "/map", "/journal", "/tracker", "/hours", "/kit"];

export const SETUP_STRIP_ID = "setup-strip";

export interface SetupStripInput {
  pathname: string;
  /** Signed-in student (not a guest, not a hospital or admin account). */
  isStudent: boolean;
  profile: OnboardingProfile | null;
  dismissed: boolean;
}

/** True when the strip should show: setup not finished AND the path or the city (with its state) is missing. */
export function setupStripEligible({ pathname, isStudent, profile, dismissed }: SetupStripInput): boolean {
  if (!isStudent || !profile || dismissed) return false;
  if (!STRIP_PATHS.includes(pathname)) return false;
  if (profile.onboarding_complete === true) return false;
  const loc = profileCityState(profile);
  return !normalizePath(profile.pre_med_track) || !loc.city || !loc.state;
}
