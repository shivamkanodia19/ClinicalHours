import { describe, expect, it } from "vitest";
import { shouldAskExisting } from "./heardAboutLogic";

const now = new Date("2026-12-10T00:00:00Z");
const base = { canEdit: true, heardAbout: null, profileLoaded: true, userCreatedAt: "2026-01-01T00:00:00Z", dismissed: false, now };

describe("shouldAskExisting", () => {
  it("asks an older account that has not answered", () => expect(shouldAskExisting(base)).toBe(true));
  it("skips new accounts (they get the setup dialog)", () =>
    expect(shouldAskExisting({ ...base, userCreatedAt: "2026-12-08T00:00:00Z" })).toBe(false));
  it("skips once answered", () => expect(shouldAskExisting({ ...base, heardAbout: "My advisor" })).toBe(false));
  it("skips after dismissing", () => expect(shouldAskExisting({ ...base, dismissed: true })).toBe(false));
  it("skips guests and loading profiles", () => {
    expect(shouldAskExisting({ ...base, canEdit: false })).toBe(false);
    expect(shouldAskExisting({ ...base, profileLoaded: false })).toBe(false);
  });
});
