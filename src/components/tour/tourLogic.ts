/** Pure rules for the product tour: storage keys, excluded paths, auto-start eligibility. */

/** Bump to re-offer the tour to everyone after a major redesign. */
export const TOUR_VERSION = "v1";

/** Accounts newer than this count as "new" for first-run prompts. */
export const NEW_ACCOUNT_DAYS = 14;

export type TourSource = "prompt" | "help_menu" | "landing" | "account_menu" | "settings";
export type TourStatus = "finished" | "skipped";

/** The tour never runs (or auto-starts) on these routes. */
const EXCLUDED_PREFIXES = ["/auth", "/hospital-dashboard", "/admin", "/pending-approval"];

export function tourAllowedOnPath(pathname: string): boolean {
  return !EXCLUDED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function tourStorageKey(userId: string | null | undefined, isGuest: boolean): string {
  return `ch_tour:${TOUR_VERSION}:${userId && !isGuest ? userId : isGuest ? "guest" : "anon"}`;
}

export function readTourFlag(key: string): TourStatus | null {
  try {
    const v = localStorage.getItem(key);
    return v === "finished" || v === "skipped" ? v : null;
  } catch {
    return null;
  }
}

export function writeTourFlag(key: string, status: TourStatus): void {
  try {
    localStorage.setItem(key, status);
  } catch {
    /* storage blocked: the tour may be offered again next visit */
  }
}

export function isNewAccount(createdAt: string | null | undefined, now: Date = new Date()): boolean {
  if (!createdAt) return false;
  const t = Date.parse(createdAt);
  if (Number.isNaN(t)) return false;
  return now.getTime() - t <= NEW_ACCOUNT_DAYS * 86_400_000;
}

export interface TourPromptInput {
  pathname: string;
  signedIn: boolean;
  isGuest: boolean;
  /** user.created_at for signed-in students. */
  accountCreatedAt?: string | null;
  /** localStorage flag for this person. */
  storageFlag: TourStatus | null;
  /** profiles.dashboard_tutorial_complete (signed-in only). */
  serverDone?: boolean | null;
  /** True when any [role="dialog"] is open. */
  dialogOpen: boolean;
  now?: Date;
}

/** Show the dashboard tour prompt once per person: new signed-in students and first-time guests only. Never anonymous visitors. The tour itself never starts on its own. */
export function tourPromptEligible(i: TourPromptInput): boolean {
  if (!tourAllowedOnPath(i.pathname) || i.dialogOpen || i.storageFlag) return false;
  if (i.signedIn) return !i.serverDone && isNewAccount(i.accountCreatedAt, i.now);
  return i.isGuest;
}

/** Classes driver.js puts on <body> while a tour runs. Left behind, `driver-active` keeps blocking clicks. */
export const TOUR_BODY_CLASSES = ["driver-active", "driver-fade", "driver-simple", "driver-no-scroll"] as const;

/** Removes anything a finished or interrupted tour could leave on the page. Safe to call when no tour ran. */
export function clearTourArtifacts(doc: Document = document): void {
  doc.body.classList.remove(...TOUR_BODY_CLASSES);
  doc.body.style.removeProperty("--driver-animation-duration");
  doc.querySelectorAll(".driver-overlay, .driver-popover, .driver-stage").forEach((el) => el.remove());
  doc
    .querySelectorAll(".driver-active-element, .driver-active-element-parent, .driver-no-interaction")
    .forEach((el) => el.classList.remove("driver-active-element", "driver-active-element-parent", "driver-no-interaction"));
}
