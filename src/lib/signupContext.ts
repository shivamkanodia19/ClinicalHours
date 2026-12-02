/**
 * Sign-up bookkeeping that must survive page reloads and the Google OAuth round trip:
 *  - copy the visitor's first touch (entry page, referrer, utm) onto the profile, once;
 *  - decide whether an OAuth return is a new sign-up (emit signup_completed) or a login.
 */

import { supabase } from "@/integrations/supabase/client";
import { readFirstTouch, signupSourceJson, type StorageLike } from "@/lib/firstTouch";

/** An account older than this never gets a first touch copied onto it (the server enforces the same window). */
export const SIGNUP_CONTEXT_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
/** A Google user created this recently is treated as a new sign-up. */
export const NEW_USER_WINDOW_MS = 2 * 60 * 1000;

const doneKey = (userId: string) => `ch_signup_ctx_${userId}`;
const trackedKey = (userId: string) => `ch_signup_tracked_${userId}`;

function local(): StorageLike | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
function session(): StorageLike | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

function flagged(key: string): boolean {
  try {
    return local()?.getItem(key) === "1";
  } catch {
    return false;
  }
}
function setFlag(key: string): void {
  try {
    local()?.setItem(key, "1");
  } catch {
    /* ignore */
  }
}

/**
 * Store the first touch on the profile (profiles.signup_landing_path / signup_referrer_host / signup_source).
 * Safe to call on every page load for a signed-in user: it does nothing for accounts older than 14 days and
 * only ever talks to the server once per user per browser. The server only fills empty columns.
 */
export async function recordSignupContext(user: { id: string; created_at?: string } | null | undefined): Promise<void> {
  if (typeof window === "undefined" || !user?.id) return;
  const created = user.created_at ? Date.parse(user.created_at) : NaN;
  const now = Date.now();
  if (!Number.isFinite(created) || now - created > SIGNUP_CONTEXT_WINDOW_MS) return;
  if (flagged(doneKey(user.id))) return;
  const ft = readFirstTouch(now, { local: local(), session: session() });
  if (!ft) return;
  try {
    const client = supabase as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
    };
    const { error } = await client.rpc("record_signup_context", {
      p_landing_path: ft.landing_path,
      p_referrer_host: ft.referrer_host,
      p_source: signupSourceJson(ft),
      p_captured_at: new Date(ft.captured_at).toISOString(),
    });
    // Only stop retrying once the server has answered; a network error should retry on the next load.
    if (!error) setFlag(doneKey(user.id));
  } catch {
    /* best effort: sign-up must never fail because of attribution */
  }
}

export type OAuthReturnKind = "signup" | "login" | "none";

/**
 * What an arrival on /auth with a session means.
 *  - `pending`: the OAuth-pending flag set in sessionStorage before the redirect (lost if the callback opens
 *    in a different tab or browser context, which is how Google sign-ups went uncounted).
 *  - Without the flag, a brand-new Google account is still a sign-up, but only once per user (`alreadyTracked`).
 */
export function oauthReturnKind(i: {
  pending: boolean;
  createdAtMs: number;
  nowMs: number;
  isGoogle: boolean;
  alreadyTracked: boolean;
}): OAuthReturnKind {
  const isNew = Number.isFinite(i.createdAtMs) && i.nowMs - i.createdAtMs < NEW_USER_WINDOW_MS;
  if (i.pending) return isNew ? "signup" : "login";
  if (i.isGoogle && isNew && !i.alreadyTracked) return "signup";
  return "none";
}

export function markSignupTracked(userId: string): void {
  setFlag(trackedKey(userId));
}
export function wasSignupTracked(userId: string): boolean {
  return flagged(trackedKey(userId));
}
