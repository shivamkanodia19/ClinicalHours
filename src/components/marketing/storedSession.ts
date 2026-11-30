/**
 * Synchronous "is someone probably signed in?" check, used to avoid painting the
 * marketing page for a signed-in user before useAuth resolves.
 *
 * supabase-js persists the session under `sb-<project-ref>-auth-token` in localStorage
 * ("remember me") or sessionStorage (see integrations/supabase/client.ts). We only look
 * for a non-empty refresh token: the real decision is still made by useAuth.
 */
export function hasStoredSession(): boolean {
  if (typeof window === "undefined") return false;
  const stores: Storage[] = [];
  try {
    stores.push(window.localStorage);
  } catch {
    /* blocked */
  }
  try {
    stores.push(window.sessionStorage);
  } catch {
    /* blocked */
  }
  for (const store of stores) {
    try {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (!key || !/^sb-.+-auth-token$/.test(key)) continue;
        const raw = store.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as { refresh_token?: string; currentSession?: { refresh_token?: string } };
        if (parsed?.refresh_token || parsed?.currentSession?.refresh_token) return true;
      }
    } catch {
      /* unreadable entry */
    }
  }
  return false;
}
