import { journeyAnswered, stateToCode, type ProfileLike } from "@/components/profile/profileLogic";
import { isNewAccount } from "@/components/tour/tourLogic";

/** Values stored in profiles.pre_med_track. */
export type TrackChoice = "pre_med" | "pre_pa" | "pre_nursing" | "other";

export const TRACK_CHOICES: { key: TrackChoice; label: string }[] = [
  { key: "pre_med", label: "Pre-med" },
  { key: "pre_pa", label: "Pre-PA" },
  { key: "pre_nursing", label: "Pre-nursing" },
  { key: "other", label: "Another health career" },
];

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

/** True when journey, location, school, graduation year or "how did you hear about us" is missing. */
export function onboardingMissing(p: OnboardingProfile): boolean {
  return !(journeyAnswered(p) && !!p.city && !!p.state && !!p.university && !!p.graduation_year && !!p.heard_about);
}

export interface OnboardingInput {
  /** null until the profile has loaded (or for guests and hospital members). */
  profile: OnboardingProfile | null;
  userCreatedAt: string | null | undefined;
  storageFlag: OnboardingFlag | null;
  now?: Date;
}

/**
 * "show": open the dialog. "mark_complete": new account that already has everything, so set the flag quietly.
 * "skip": do nothing. The /dashboard-only rule lives where the dialog is mounted.
 */
export function onboardingDecision({ profile, userCreatedAt, storageFlag, now }: OnboardingInput): "show" | "mark_complete" | "skip" {
  if (!profile) return "skip";
  if (profile.onboarding_complete === true) return "skip";
  if (storageFlag) return "skip";
  if (!isNewAccount(userCreatedAt, now)) return "skip";
  return onboardingMissing(profile) ? "show" : "mark_complete";
}

export function onboardingEligible(input: OnboardingInput): boolean {
  return onboardingDecision(input) === "show";
}

/** First-run decisions wait for auth to settle; a stale canEdit/isGuest must never be acted on. */
export function authSettled({ isReady, loading }: { isReady: boolean; loading: boolean }): boolean {
  return isReady && !loading;
}

/**
 * City search returns "Austin, Texas". Splits a trailing ", <US state>" off the city and returns it as a
 * state code, so the student never has to type the state twice. A city with no state suffix is returned as is.
 */
export function splitCityState(city: string): { city: string; state: string | null } {
  const i = city.lastIndexOf(",");
  if (i < 0) return { city: city.trim(), state: null };
  const code = stateToCode(city.slice(i + 1));
  if (!code) return { city: city.trim(), state: null };
  return { city: city.slice(0, i).trim(), state: code };
}

/** Reads ?setup=1 from a query string. `rest` is the query string without it ("" or "?a=b"). */
export function parseSetupParam(search: string): { setup: boolean; rest: string } {
  const params = new URLSearchParams(search);
  const setup = params.get("setup") === "1";
  if (!setup) return { setup: false, rest: search };
  params.delete("setup");
  const q = params.toString();
  return { setup: true, rest: q ? `?${q}` : "" };
}
