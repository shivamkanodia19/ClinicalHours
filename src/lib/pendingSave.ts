/**
 * "Save" tapped while signed out: remember which place so it is saved once the student is signed in
 * (Google round trip or email sign-up), instead of being forgotten. Lives in sessionStorage (and a localStorage copy, because a
 * sign-in link opened from the inbox lands in a new tab with an empty sessionStorage); expires after 30 minutes.
 * Also remembers the listing page the student came from, so the sign-in lands back on it.
 */
import { safeInternalPath } from "./safeRedirect";

const KEY = "clinicalhours:pending-save";
const MAX_AGE_MS = 30 * 60 * 1000;

export interface PendingSave {
  opportunityId: string;
  action: "save";
  at: number;
  /** The in-app path (with query) the student tapped Save on. */
  returnTo?: string;
}

/** Toast after the pending save runs: say what happened and why (the student tapped Save before signing in). */
export function pendingSaveMessage(name: string | null | undefined): string {
  const n = (name ?? "").trim() || "that place";
  return `Saved ${n} as you asked before signing in. We'll show changes on your dashboard.`;
}

export function rememberPendingSave(opportunityId: string, now = Date.now(), returnTo?: string | null): void {
  const value: PendingSave = { opportunityId, action: "save", at: now };
  const safe = safeInternalPath(returnTo ?? null);
  if (safe) value.returnTo = safe;
  const raw = JSON.stringify(value);
  try {
    sessionStorage.setItem(KEY, raw);
  } catch {
    /* storage blocked: the student just taps Save again */
  }
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    /* ignore */
  }
}

function parse(raw: string | null, now: number): PendingSave | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<PendingSave>;
    if (v.action !== "save" || typeof v.opportunityId !== "string" || !v.opportunityId) return null;
    if (typeof v.at !== "number" || now - v.at > MAX_AGE_MS) return null;
    const returnTo = safeInternalPath(typeof v.returnTo === "string" ? v.returnTo : null) ?? undefined;
    return { opportunityId: v.opportunityId, action: "save", at: v.at, ...(returnTo ? { returnTo } : {}) };
  } catch {
    return null;
  }
}

/** Reads and clears the pending save. Null when none, malformed or expired. Taking it twice returns null the second time. */
export function takePendingSave(now = Date.now()): PendingSave | null {
  let fromSession: string | null = null;
  let fromLocal: string | null = null;
  try {
    fromSession = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  try {
    fromLocal = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  return parse(fromSession, now) ?? parse(fromLocal, now);
}

/** Pages that are part of signing in itself: the return waits there, because Auth.tsx / the email-link page redirect on their own. */
function isSignInPath(pathname: string): boolean {
  return pathname.startsWith("/auth") || pathname.startsWith("/check-email");
}

/**
 * Once the student is signed in: go back to the listing they started from, wherever sign-in left them (/dashboard after Auth.tsx,
 * but also "/" or an onboarding page after an emailed or admin-sent link, which ignores ?redirect). The only places it waits are
 * the sign-in pages themselves. The saved action expires after 30 minutes, which is what keeps this from yanking anyone later.
 */
export function shouldReturnToListing(pathname: string, returnTo: string | undefined): boolean {
  if (!returnTo) return false;
  const base = returnTo.split(/[?#]/)[0];
  return pathname !== base && !isSignInPath(pathname);
}

/** True while sign-in is still in progress, so an unfinished return should keep waiting; anywhere else it is done or moot. */
export function returnStillPossible(pathname: string): boolean {
  return isSignInPath(pathname);
}

// ── Other intents (the account gate): finish the tapped action once the student is signed in and back on the page ──────────────
// Save has its own record above. These carry: open the application link, add a reminder, load more results, open a map card.
export type PendingIntentAction = "open_apply_link" | "reminder" | "see_more_results" | "open_map";

export interface PendingIntent {
  action: PendingIntentAction;
  at: number;
  returnTo?: string;
  opportunityId?: string;
  /** open_apply_link only: an http(s) URL. Held in this browser's storage, never in the page. */
  url?: string;
}

const INTENT_KEY = "clinicalhours:pending-intent";
const INTENT_ACTIONS: readonly string[] = ["open_apply_link", "reminder", "see_more_results", "open_map"];

export function rememberPendingIntent(
  intent: Omit<PendingIntent, "at" | "returnTo">,
  returnTo?: string | null,
  now = Date.now(),
): void {
  const safe = safeInternalPath(returnTo ?? null);
  const value: PendingIntent = { ...intent, at: now, ...(safe ? { returnTo: safe } : {}) };
  const raw = JSON.stringify(value);
  try {
    sessionStorage.setItem(INTENT_KEY, raw);
  } catch {
    /* ignore */
  }
  try {
    localStorage.setItem(INTENT_KEY, raw);
  } catch {
    /* ignore */
  }
}

export function parsePendingIntent(raw: string | null, now: number): PendingIntent | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<PendingIntent>;
    if (typeof v.action !== "string" || !INTENT_ACTIONS.includes(v.action)) return null;
    if (typeof v.at !== "number" || now - v.at > MAX_AGE_MS) return null;
    const returnTo = safeInternalPath(typeof v.returnTo === "string" ? v.returnTo : null) ?? undefined;
    const url = typeof v.url === "string" && /^https?:\/\//i.test(v.url) ? v.url : undefined;
    return {
      action: v.action as PendingIntentAction,
      at: v.at,
      ...(returnTo ? { returnTo } : {}),
      ...(typeof v.opportunityId === "string" ? { opportunityId: v.opportunityId } : {}),
      ...(url ? { url } : {}),
    };
  } catch {
    return null;
  }
}

export function peekPendingIntent(now = Date.now()): PendingIntent | null {
  let s: string | null = null;
  let l: string | null = null;
  try {
    s = sessionStorage.getItem(INTENT_KEY);
  } catch {
    /* ignore */
  }
  try {
    l = localStorage.getItem(INTENT_KEY);
  } catch {
    /* ignore */
  }
  return parsePendingIntent(s, now) ?? parsePendingIntent(l, now);
}

export function clearPendingIntent(): void {
  try {
    sessionStorage.removeItem(INTENT_KEY);
  } catch {
    /* ignore */
  }
  try {
    localStorage.removeItem(INTENT_KEY);
  } catch {
    /* ignore */
  }
}

/** Reads and clears. Taking it twice returns null the second time. */
export function takePendingIntent(now = Date.now()): PendingIntent | null {
  const v = peekPendingIntent(now);
  clearPendingIntent();
  return v;
}
