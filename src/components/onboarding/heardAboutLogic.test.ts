import { describe, expect, it } from "vitest";
import { ASK_MIN_AGE_DAYS, shouldAskExisting, type HeardPromptInput } from "./heardAboutLogic";

const now = new Date("2026-12-10T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
const base: HeardPromptInput = {
  enabled: true,
  isStudent: true,
  profileLoaded: true,
  heardAbout: null,
  accountCreatedAt: ago(30),
  shown: false,
  otherPromptActive: false,
  dialogOpen: false,
  now,
};
const ask = (o: Partial<HeardPromptInput> = {}) => shouldAskExisting({ ...base, ...o });

describe("shouldAskExisting", () => {
  it("asks an older student who has not answered, nothing else showing", () => expect(ask()).toBe(true));
  it("does nothing when the flag is off", () => expect(ask({ enabled: false })).toBe(false));
  it("skips guests, hospital and admin accounts", () => expect(ask({ isStudent: false })).toBe(false));
  it("waits for the profile", () => expect(ask({ profileLoaded: false })).toBe(false));

  describe("account age", () => {
    it("skips a brand new account", () => expect(ask({ accountCreatedAt: ago(0.5) })).toBe(false));
    it("skips day 3 exactly", () => expect(ask({ accountCreatedAt: ago(ASK_MIN_AGE_DAYS) })).toBe(false));
    it("asks just past 3 days", () => expect(ask({ accountCreatedAt: ago(ASK_MIN_AGE_DAYS + 0.01) })).toBe(true));
    it("skips a missing or unreadable date", () => {
      expect(ask({ accountCreatedAt: null })).toBe(false);
      expect(ask({ accountCreatedAt: undefined })).toBe(false);
      expect(ask({ accountCreatedAt: "nope" })).toBe(false);
    });
  });

  describe("already answered", () => {
    it("skips any stored answer, even legacy free text", () => {
      expect(ask({ heardAbout: "google_search" })).toBe(false);
      expect(ask({ heardAbout: "other: my roommate" })).toBe(false);
      expect(ask({ heardAbout: "my advisor" })).toBe(false);
    });
    it("treats blank text as not answered", () => {
      expect(ask({ heardAbout: "" })).toBe(true);
      expect(ask({ heardAbout: "   " })).toBe(true);
    });
  });

  it("never twice: skips once shown", () => expect(ask({ shown: true })).toBe(false));

  describe("lowest priority", () => {
    it("steps aside for another prompt", () => expect(ask({ otherPromptActive: true })).toBe(false));
    it("steps aside for an open dialog or the tour", () => expect(ask({ dialogOpen: true })).toBe(false));
  });

  describe("no double ask", () => {
    it("skips a visit where the setup card is asking the same question", () => expect(ask({ setupAsksHeard: true })).toBe(false));
    it("still asks when the setup card is not asking it", () => expect(ask({ setupAsksHeard: false })).toBe(true));
  });
});
