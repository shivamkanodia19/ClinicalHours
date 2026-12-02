/**
 * Device-level (localStorage) keys that belong to a signed-in account. Every key carries the user id so two
 * people on one computer never see each other's goal, year or dismissed tips. Guests keep the plain keys.
 * Pure helpers over `Storage`: every call is wrapped because storage can be blocked.
 */

export const scopedKey = (base: string, userId?: string | null): string => (userId ? `${base}:${userId}` : base);

function store(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function readKey(key: string): string | null {
  try {
    return store()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeKey(key: string, value: string | null): void {
  try {
    const s = store();
    if (!s) return;
    if (value === null) s.removeItem(key);
    else s.setItem(key, value);
  } catch {
    /* storage unavailable: keep going in memory */
  }
}

export const GOAL_BASE = "ch_hours_goal";
export const GOAL_DIRTY_BASE = "ch_hours_goal_unsynced";
export const APPLY_YEAR_BASE = "ch_apply_year";

// Dismissed tips

/** Old, account-less prefix. Read once to migrate, then removed. */
export const LEGACY_DISMISS_PREFIX = "ch_next_step_dismissed:";
export const DISMISS_PREFIX = "ch_dismissed";

export const dismissKey = (userId: string | null | undefined, id: string): string => `${DISMISS_PREFIX}:${userId ?? "guest"}:${id}`;

export function isDismissed(userId: string | null | undefined, id: string): boolean {
  return readKey(dismissKey(userId, id)) === "1";
}

export function dismissTip(userId: string | null | undefined, id: string): void {
  writeKey(dismissKey(userId, id), "1");
}

function keysWithPrefix(prefix: string): string[] {
  const out: string[] = [];
  try {
    const s = store();
    if (!s) return out;
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k && k.startsWith(prefix)) out.push(k);
    }
  } catch {
    /* ignore */
  }
  return out;
}

/** "Show dismissed tips again": forgets every dismissed tip for this account. Returns how many were cleared. */
export function clearDismissedTips(userId: string | null | undefined): number {
  const keys = keysWithPrefix(`${DISMISS_PREFIX}:${userId ?? "guest"}:`);
  keys.forEach((k) => writeKey(k, null));
  return keys.length;
}

/**
 * Moves the old global dismissals (`ch_next_step_dismissed:<id>`) onto this account, once. The first account to
 * open the app after the update inherits them; the old keys are removed so nobody else does.
 */
export function migrateLegacyDismissals(userId: string | null | undefined): void {
  if (!userId) return;
  for (const k of keysWithPrefix(LEGACY_DISMISS_PREFIX)) {
    if (readKey(k) === "1") dismissTip(userId, k.slice(LEGACY_DISMISS_PREFIX.length));
    writeKey(k, null);
  }
}

/** On sign-out: drops this account's cached goal and application year so the next person starts clean. Guest data stays. */
export function clearUserDeviceKeys(userId: string | null | undefined): void {
  if (!userId) return;
  for (const base of [GOAL_BASE, GOAL_DIRTY_BASE, APPLY_YEAR_BASE]) writeKey(scopedKey(base, userId), null);
}
