/**
 * "Save" tapped while signed out: remember which place so it is saved once the student is signed in
 * (Google round trip or email sign-up), instead of being forgotten. Lives in sessionStorage; expires after 30 minutes.
 */
const KEY = "clinicalhours:pending-save";
const MAX_AGE_MS = 30 * 60 * 1000;

export interface PendingSave {
  opportunityId: string;
  action: "save";
  at: number;
}

/** Toast after the pending save runs: say what happened and why (the student tapped Save before signing in). */
export function pendingSaveMessage(name: string | null | undefined): string {
  const n = (name ?? "").trim() || "that place";
  return `Saved ${n} as you asked before signing in. We'll show changes on your dashboard.`;
}

export function rememberPendingSave(opportunityId: string, now = Date.now()): void {
  try {
    const value: PendingSave = { opportunityId, action: "save", at: now };
    sessionStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    /* storage blocked: the student just taps Save again */
  }
}

/** Reads and clears the pending save. Null when none, malformed or expired. Taking it twice returns null the second time. */
export function takePendingSave(now = Date.now()): PendingSave | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const v = JSON.parse(raw) as Partial<PendingSave>;
    if (v.action !== "save" || typeof v.opportunityId !== "string" || !v.opportunityId) return null;
    if (typeof v.at !== "number" || now - v.at > MAX_AGE_MS) return null;
    return v as PendingSave;
  } catch {
    return null;
  }
}
