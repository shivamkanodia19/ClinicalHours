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

/** Where sign-in itself leaves a student when no redirect survived (a sign-in link ignores ?redirect). */
const LANDING_PATHS = new Set(["/dashboard"]);

/**
 * After the pending save ran: go back to the listing the student started from, but only when they are sitting on a post-sign-in
 * landing page (never yank someone who already moved on, and never from /auth: Auth.tsx's own redirect comes first).
 */
export function shouldReturnToListing(pathname: string, returnTo: string | undefined): boolean {
  if (!returnTo) return false;
  const base = returnTo.split(/[?#]/)[0];
  return LANDING_PATHS.has(pathname) && pathname !== base;
}

/** Pages where an unfinished return should keep waiting (sign-in is still in progress); anywhere else it is dropped. */
export function returnStillPossible(pathname: string): boolean {
  return pathname === "/dashboard" || pathname.startsWith("/auth") || pathname.startsWith("/check-email");
}
