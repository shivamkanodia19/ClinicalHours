import { DAY_MS, accountAgeMs } from "@/components/dashboard/promptOrder";

/**
 * Feature gate for the one-time "How did you hear about ClinicalHours?" popup for existing students. Set to false to ship the
 * code dark.
 */
export const ASK_EXISTING_ENABLED = true;

/** Id used with the per-user dismissed-tips helper, so Settings > Help > "Show dismissed tips again" brings it back. */
export const HEARD_POPUP_ID = "heard-about-popup";

/** Accounts must be older than this to count as "existing students". */
export const ASK_MIN_AGE_DAYS = 3;

/** The page must be visible this long before the popup opens. */
export const ASK_VISIBLE_DELAY_MS = 2000;

export interface HeardPromptInput {
  enabled?: boolean;
  /** Signed-in student: not a guest, hospital member or admin. */
  isStudent: boolean;
  /** False until the profile has loaded. */
  profileLoaded: boolean;
  heardAbout: string | null | undefined;
  accountCreatedAt: string | null | undefined;
  /** Already shown (or dismissed) once on this device for this account. */
  shown: boolean;
  /** Setup prompt, import popup, tour prompt or any other dashboard prompt is up or waiting. */
  otherPromptActive: boolean;
  /** The setup card is up (or about to be) and is asking "How did you find ClinicalHours?" itself. Never ask twice. */
  setupAsksHeard?: boolean;
  /** Another dialog is open right now, or the tour is running. */
  dialogOpen: boolean;
  now?: Date;
}

/** Existing students who never said how they found us get one polite question, once, and only when nothing else is asking. */
export function shouldAskExisting(i: HeardPromptInput): boolean {
  if (!(i.enabled ?? ASK_EXISTING_ENABLED)) return false;
  if (!i.isStudent || !i.profileLoaded) return false;
  if (i.shown || i.otherPromptActive || i.dialogOpen || i.setupAsksHeard) return false;
  if (i.heardAbout && i.heardAbout.trim()) return false;
  const age = accountAgeMs(i.accountCreatedAt, i.now);
  return age !== null && age > ASK_MIN_AGE_DAYS * DAY_MS;
}
