// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gateMissing, profileCityState, splitCityText } from "@/components/profile/profileLogic";
import { legacyPath } from "@/lib/path";
import { readHoursGoal, readStoredGoal, resolveHoursGoal, readApplyYear, writeApplyYear } from "@/components/dashboard/goals";
import { setupStripEligible } from "@/components/onboarding/onboardingLogic";
import {
  clearDismissedTips,
  clearUserDeviceKeys,
  dismissTip,
  isDismissed,
  migrateLegacyDismissals,
  scopedKey,
  writeKey,
} from "@/lib/deviceKeys";

/** A small in-memory Storage so these tests do not depend on the test environment's localStorage. */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  };
}
const freshStorage = () => vi.stubGlobal("localStorage", memoryStorage());

describe("city and state", () => {
  it("splits a picker value", () => {
    expect(splitCityText("Bryan, Texas")).toEqual({ city: "Bryan", state: "TX" });
    expect(splitCityText("Bryan")).toEqual({ city: "Bryan", state: null });
    expect(splitCityText("Paris, France")).toEqual({ city: "Paris, France", state: null });
  });
  it("reads old rows so searches use the clean city", () => {
    expect(profileCityState({ city: "Bryan, Texas", state: null })).toEqual({ city: "Bryan", state: "TX" });
    expect(profileCityState({ city: "Bryan, Texas", state: "Texas" })).toEqual({ city: "Bryan", state: "TX" });
    expect(profileCityState({ city: "Bryan", state: "tx" })).toEqual({ city: "Bryan", state: "TX" });
    expect(profileCityState({ city: "Bryan", state: "" })).toEqual({ city: "Bryan", state: null });
    expect(profileCityState(null)).toEqual({ city: "", state: null });
  });
});

describe("legacyPath", () => {
  it.each([
    ["Traditional", "pre_med"],
    ["traditional", "pre_med"],
    ["Traditonal", "pre_med"],
    ["Pre-Med Track", "pre_med"],
    ["Pre Med", "pre_med"],
    ["Pre-PA Track", "pre_pa"],
    ["PA School", "pre_pa"],
    ["PA", "pre_pa"],
    ["Pre-Physician Assistant", "pre_pa"],
    ["Pre-Dental Track", "pre_dental"],
    ["Traditional pre-dental", "pre_dental"],
    ["Dentistry", "pre_dental"],
    ["pre_nursing", "pre_nursing"],
    ["high_school", "high_school"],
  ])("maps %s", (raw, want) => expect(legacyPath(raw)).toBe(want));
  it.each(["", "Post-bac", "pre vet", "Career Change", "Premed (gap year 2026-2027)", "I am a Biomedical Sciences major on the pre-med track"])(
    "leaves %j alone",
    (raw) => expect(legacyPath(raw)).toBeNull(),
  );
  it("handles null", () => expect(legacyPath(null)).toBeNull());
});

describe("goal resolution", () => {
  it("reports where the goal came from", () => {
    expect(resolveHoursGoal({ profileGoal: null, storedGoal: null, path: "pre_pa" })).toMatchObject({ goal: 2000, source: "default", syncUp: false });
    expect(resolveHoursGoal({ profileGoal: 300, storedGoal: null, path: "pre_pa" })).toMatchObject({ goal: 300, source: "account" });
    expect(resolveHoursGoal({ profileGoal: null, storedGoal: 120, path: "pre_pa" })).toMatchObject({ goal: 120, source: "browser", syncUp: true });
  });
  it("returns to the default when the goal is cleared", () => {
    expect(resolveHoursGoal({ profileGoal: null, storedGoal: null, path: "pre_med" }).goal).toBe(150);
  });
});

describe("device keys are per account", () => {
  beforeEach(freshStorage);

  it("never hands one account's goal or year to another", () => {
    writeKey(scopedKey("ch_hours_goal", "alice"), "400");
    writeApplyYear(2027, "alice");
    expect(readStoredGoal("alice")).toBe(400);
    expect(readStoredGoal("bob")).toBeNull();
    expect(readHoursGoal("pre_pa", "bob")).toBe(2000);
    expect(readApplyYear("bob")).toBeNull();
    expect(readApplyYear("alice")).toBe(2027);
  });
  it("a guest goal is not read by an account", () => {
    localStorage.setItem("ch_hours_goal", "999");
    expect(readStoredGoal()).toBe(999);
    expect(readStoredGoal("alice")).toBeNull();
  });
  it("sign-out clears this account's keys and keeps guest data", () => {
    localStorage.setItem("ch_hours_goal", "999");
    writeKey(scopedKey("ch_hours_goal", "alice"), "400");
    writeApplyYear(2027, "alice");
    clearUserDeviceKeys("alice");
    expect(readStoredGoal("alice")).toBeNull();
    expect(readApplyYear("alice")).toBeNull();
    expect(readStoredGoal()).toBe(999);
  });
});

describe("dismissed tips", () => {
  beforeEach(freshStorage);

  it("is per account and can be restored", () => {
    dismissTip("alice", "path");
    expect(isDismissed("alice", "path")).toBe(true);
    expect(isDismissed("bob", "path")).toBe(false);
    expect(clearDismissedTips("alice")).toBe(1);
    expect(isDismissed("alice", "path")).toBe(false);
  });
  it("moves old browser-wide dismissals to the first account only", () => {
    localStorage.setItem("ch_next_step_dismissed:feedback", "1");
    migrateLegacyDismissals("alice");
    migrateLegacyDismissals("bob");
    expect(isDismissed("alice", "feedback")).toBe(true);
    expect(isDismissed("bob", "feedback")).toBe(false);
    expect(localStorage.getItem("ch_next_step_dismissed:feedback")).toBeNull();
  });
});

describe("post gate fields", () => {
  it("high school is not asked for a major", () => {
    const hs = gateMissing({ full_name: "Sam Lee", university: "", major: "", graduation_year: null, pre_med_track: "high_school" });
    expect(hs.map((f) => f.key)).toEqual(["university", "graduation_year"]);
  });
  it("others are asked for major", () => {
    const m = gateMissing({ full_name: "Sam Lee", university: "UT", major: "", graduation_year: 2027, pre_med_track: "pre_med" });
    expect(m.map((f) => f.key)).toEqual(["major"]);
    expect(gateMissing({ full_name: "Sam Lee", university: "UT", major: "Bio", graduation_year: 2027 })).toEqual([]);
  });
});

describe("setup strip", () => {
  const base = { pathname: "/tracker", isStudent: true, dismissed: false };
  it("shows when path or city is missing and setup is not complete", () => {
    expect(setupStripEligible({ ...base, profile: { pre_med_track: null, city: "Bryan", state: "TX" } })).toBe(true);
    expect(setupStripEligible({ ...base, profile: { pre_med_track: "pre_med", city: "", state: "" } })).toBe(true);
  });
  it("hides when complete, dismissed, completed onboarding, or on other pages", () => {
    const full = { pre_med_track: "pre_med", city: "Bryan, Texas", state: null };
    expect(setupStripEligible({ ...base, profile: full })).toBe(false);
    expect(setupStripEligible({ ...base, dismissed: true, profile: { pre_med_track: null } })).toBe(false);
    expect(setupStripEligible({ ...base, profile: { pre_med_track: null, onboarding_complete: true } })).toBe(false);
    expect(setupStripEligible({ ...base, pathname: "/opportunities/some-hospital", profile: { pre_med_track: null } })).toBe(false);
    expect(setupStripEligible({ ...base, pathname: "/", profile: { pre_med_track: null } })).toBe(false);
    expect(setupStripEligible({ ...base, isStudent: false, profile: { pre_med_track: null } })).toBe(false);
  });
});
