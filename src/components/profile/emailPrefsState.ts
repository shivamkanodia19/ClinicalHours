export type EmailPrefKey = "announcements" | "reminders" | "weekly_digest" | "openings" | "saved_alerts";

export interface EmailPrefs {
  announcements: boolean;
  reminders: boolean;
  weekly_digest: boolean;
  openings: boolean;
  saved_alerts: boolean;
  unsubscribed_all: boolean;
}

/** What someone with no saved row gets. Mirrors public.email_eligible() in the email migration. */
export const DEFAULT_EMAIL_PREFS: EmailPrefs = {
  announcements: true,
  reminders: true,
  weekly_digest: false,
  openings: false,
  saved_alerts: true,
  unsubscribed_all: false,
};

export const EMAIL_PREF_KEYS: EmailPrefKey[] = ["saved_alerts", "reminders", "weekly_digest", "openings", "announcements"];

/** What the switches show: everything is off while "unsubscribed from all" is set. */
export function displayedPrefs(prefs: EmailPrefs): EmailPrefs {
  if (!prefs.unsubscribed_all) return prefs;
  return { announcements: false, reminders: false, weekly_digest: false, openings: false, saved_alerts: false, unsubscribed_all: true };
}

/**
 * The row to save after one switch changes. Built from what the person sees, so a switch they saw
 * as off never comes back on because of an old stored value. Turning one on ends "unsubscribed from all".
 */
export function nextEmailPrefs(prev: EmailPrefs, key: EmailPrefKey, value: boolean): EmailPrefs {
  const shown = displayedPrefs(prev);
  return { ...shown, [key]: value, unsubscribed_all: shown.unsubscribed_all && !value };
}

/** True when this kind of email is switched on and not blocked by an unsubscribe. */
export function isPrefOn(prefs: EmailPrefs, key: EmailPrefKey): boolean {
  return displayedPrefs(prefs)[key];
}

/** These two emails are built around the student's city, so turning them on needs one. */
export function keyNeedsCity(key: EmailPrefKey, city: string | null | undefined): boolean {
  return (key === "openings" || key === "weekly_digest") && !(city ?? "").trim();
}

export const PAUSED_BANNER = "Email sending is paused right now. Your choices are saved for when it's on.";

/**
 * The row to save for "Turn all on" / "Turn all off". Keys that need a city stay as they are when
 * turning on without one, so we never switch on an email we cannot fill.
 */
export function bulkEmailPrefs(prev: EmailPrefs, value: boolean, city: string | null | undefined): EmailPrefs {
  const shown = displayedPrefs(prev);
  const next: EmailPrefs = { ...shown, unsubscribed_all: false };
  for (const k of EMAIL_PREF_KEYS) {
    next[k] = value && keyNeedsCity(k, city) ? shown[k] : value;
  }
  return next;
}

/** True when every switch already shows the given state. */
export function allPrefsAre(prefs: EmailPrefs, value: boolean): boolean {
  const shown = displayedPrefs(prefs);
  return EMAIL_PREF_KEYS.every((k) => shown[k] === value);
}
