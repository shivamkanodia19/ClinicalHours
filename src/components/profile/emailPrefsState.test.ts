import { describe, expect, it } from "vitest";
import { DEFAULT_EMAIL_PREFS, displayedPrefs, isPrefOn, keyNeedsCity, nextEmailPrefs, type EmailPrefs } from "./emailPrefsState";

// The old bug: a row left by "unsubscribe from all" in the old format (flags still true, unsubscribed_all true).
const legacyUnsub: EmailPrefs = { announcements: true, reminders: true, weekly_digest: true, openings: true, saved_alerts: true, unsubscribed_all: true };

describe("nextEmailPrefs", () => {
  it("turning one switch on after unsubscribe does not revive hidden ones", () => {
    const next = nextEmailPrefs(legacyUnsub, "weekly_digest", true);
    expect(next).toEqual({ announcements: false, reminders: false, weekly_digest: true, openings: false, saved_alerts: false, unsubscribed_all: false });
  });
  it("keeps unsubscribed_all when only turning a switch off", () => {
    const next = nextEmailPrefs(legacyUnsub, "openings", false);
    expect(next.unsubscribed_all).toBe(true);
    expect(Object.values({ ...next, unsubscribed_all: false }).some(Boolean)).toBe(false);
  });
  it("changes only the one switch in the normal case", () => {
    expect(nextEmailPrefs(DEFAULT_EMAIL_PREFS, "weekly_digest", true)).toEqual({ ...DEFAULT_EMAIL_PREFS, weekly_digest: true });
    expect(nextEmailPrefs(DEFAULT_EMAIL_PREFS, "reminders", false)).toEqual({ ...DEFAULT_EMAIL_PREFS, reminders: false });
  });
  it("shows everything off while unsubscribed", () => {
    expect(displayedPrefs(legacyUnsub).reminders).toBe(false);
    expect(isPrefOn(legacyUnsub, "reminders")).toBe(false);
    expect(isPrefOn(DEFAULT_EMAIL_PREFS, "reminders")).toBe(true);
  });
});

describe("keyNeedsCity", () => {
  it("asks for a city only for the city-based emails, only when it is empty", () => {
    expect(keyNeedsCity("openings", null)).toBe(true);
    expect(keyNeedsCity("weekly_digest", "  ")).toBe(true);
    expect(keyNeedsCity("openings", "Austin")).toBe(false);
    expect(keyNeedsCity("reminders", null)).toBe(false);
    expect(keyNeedsCity("announcements", "")).toBe(false);
  });
});
