import { describe, expect, it } from "vitest";
import { DEFAULT_EMAIL_PREFS, nextEmailPrefs } from "@/components/profile/emailPrefsState";
import { reachHint, resetOutcome, signupEmailCopy, verificationOutcome } from "./clientLogic";

describe("verificationOutcome", () => {
  it("reads the server answer", () => {
    expect(verificationOutcome({ success: true }, null)).toBe("sent");
    expect(verificationOutcome({ success: true, alreadyVerified: true }, null)).toBe("already");
    expect(verificationOutcome({ success: false, configured: false }, null)).toBe("paused");
    expect(verificationOutcome(null, new Error("boom"))).toBe("failed");
    expect(verificationOutcome({}, null)).toBe("failed");
  });
  it("only promises a link when one was sent", () => {
    expect(signupEmailCopy("sent")).toMatch(/emailed you a link/);
    expect(signupEmailCopy("paused")).toMatch(/couldn't send the confirmation email/);
    expect(signupEmailCopy("failed")).toMatch(/resend it from Settings/);
  });
});

describe("resetOutcome", () => {
  it("separates paused from sent and failed", () => {
    expect(resetOutcome({ success: true }, null)).toBe("sent");
    expect(resetOutcome({ success: false, configured: false }, null)).toBe("paused");
    expect(resetOutcome(null, new Error("x"))).toBe("failed");
  });
});

describe("reachHint", () => {
  const base = { configured: true, needsVerification: false, prefs: DEFAULT_EMAIL_PREFS };
  it("shows nothing when email is not configured", () => {
    expect(reachHint({ ...base, configured: false, needsVerification: true, prefs: { ...DEFAULT_EMAIL_PREFS, reminders: false } })).toBeNull();
  });
  it("shows nothing when the email can be delivered", () => {
    expect(reachHint(base)).toBeNull();
  });
  it("offers to turn reminders on when off or unsubscribed", () => {
    expect(reachHint({ ...base, prefs: { ...DEFAULT_EMAIL_PREFS, reminders: false } })).toBe("off");
    expect(reachHint({ ...base, prefs: { ...DEFAULT_EMAIL_PREFS, unsubscribed_all: true } })).toBe("off");
  });
  it("offers a confirmation link to unverified accounts", () => {
    expect(reachHint({ ...base, needsVerification: true })).toBe("verify");
  });
  it("turning reminders on after unsubscribe leaves the other kinds off", () => {
    const next = nextEmailPrefs({ ...DEFAULT_EMAIL_PREFS, unsubscribed_all: true }, "reminders", true);
    expect(next).toEqual({ announcements: false, reminders: true, weekly_digest: false, openings: false, saved_alerts: false, unsubscribed_all: false });
  });
});
