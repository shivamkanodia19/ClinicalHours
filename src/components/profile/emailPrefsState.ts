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
