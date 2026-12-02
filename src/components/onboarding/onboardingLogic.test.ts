// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TRACK_CHOICES, authSettled, parseSetupParam, onboardingDecision, onboardingEligible, onboardingMissing, onboardingStorageKey,
  readOnboardingFlag, trackToColumn, writeOnboardingFlag, type OnboardingProfile,
} from "./onboardingLogic";


function stubStorage(blocked = false) {
  const m = new Map<string, string>();
  const fail = () => {
    throw new Error("blocked");
  };
  vi.stubGlobal("localStorage", {
    getItem: blocked ? fail : (k: string) => m.get(k) ?? null,
    setItem: blocked ? fail : (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  });
}

const NOW = new Date("2026-12-01T12:00:00Z");
const created = new Date(NOW.getTime() - 3 * 86_400_000).toISOString();
const empty: OnboardingProfile = { onboarding_complete: null };
const full: OnboardingProfile = {
  onboarding_complete: null, application_cycle: 2027, journey_stage: "building",
  city: "Austin", state: "TX", university: "UT Austin", graduation_year: 2028, heard_about: "A friend",
};
const input = (over: Partial<Parameters<typeof onboardingEligible>[0]> = {}) => ({
  profile: empty, userCreatedAt: created, storageFlag: null, now: NOW, ...over,
});

describe("onboardingEligible", () => {
  it("shows for a new account with an empty profile", () => {
    expect(onboardingEligible(input())).toBe(true);
  });
  it("needs a loaded profile", () => {
    expect(onboardingEligible(input({ profile: null }))).toBe(false);
  });
  it("hides once onboarding_complete is true", () => {
    expect(onboardingEligible(input({ profile: { ...empty, onboarding_complete: true } }))).toBe(false);
  });
  it("hides when the local flag says done or skipped", () => {
    expect(onboardingEligible(input({ storageFlag: "done" }))).toBe(false);
    expect(onboardingEligible(input({ storageFlag: "skipped" }))).toBe(false);
  });
  it("hides for accounts older than 14 days", () => {
    const old = new Date(NOW.getTime() - 30 * 86_400_000).toISOString();
    expect(onboardingEligible(input({ userCreatedAt: old }))).toBe(false);
    expect(onboardingEligible(input({ userCreatedAt: null }))).toBe(false);
  });
  it("shows when any one of journey, location, school or grad year is missing", () => {
    expect(onboardingEligible(input({ profile: { ...full, graduation_year: null } }))).toBe(true);
    expect(onboardingEligible(input({ profile: { ...full, university: "" } }))).toBe(true);
    expect(onboardingEligible(input({ profile: { ...full, state: null } }))).toBe(true);
    expect(onboardingEligible(input({ profile: { ...full, application_cycle: null, journey_stage: null } }))).toBe(true);
  });
  it("still shows to a new account that has not said how it heard about us", () => {
    expect(onboardingMissing({ ...full, heard_about: null })).toBe(true);
    expect(onboardingDecision(input({ profile: { ...full, heard_about: null } }))).toBe("show");
  });
  it("marks a complete new profile done silently instead of showing", () => {
    expect(onboardingMissing(full)).toBe(false);
    expect(onboardingDecision(input({ profile: full }))).toBe("mark_complete");
    expect(onboardingEligible(input({ profile: full }))).toBe(false);
  });
});

describe("track mapping", () => {
  it("maps each chip to a stored column value", () => {
    expect(TRACK_CHOICES.map((c) => trackToColumn(c.key))).toEqual(["pre_med", "pre_pa", "pre_nursing", "pre_dental", "high_school", "other"]);
  });
});

describe("onboarding storage", () => {
  beforeEach(() => stubStorage());
  afterEach(() => vi.unstubAllGlobals());
  it("keys by user id and round-trips", () => {
    expect(onboardingStorageKey("u1")).toBe("ch_onboarding:v1:u1");
    writeOnboardingFlag("u1", "skipped");
    expect(readOnboardingFlag("u1")).toBe("skipped");
    expect(readOnboardingFlag("u2")).toBeNull();
  });
  it("does not throw when storage is blocked", () => {
    stubStorage(true);
    expect(readOnboardingFlag("u1")).toBeNull();
    expect(() => writeOnboardingFlag("u1", "done")).not.toThrow();
  });
});

describe("authSettled", () => {
  it("waits for auth to be ready and done loading", () => {
    expect(authSettled({ isReady: false, loading: true })).toBe(false);
    expect(authSettled({ isReady: false, loading: false })).toBe(false);
    expect(authSettled({ isReady: true, loading: true })).toBe(false);
    expect(authSettled({ isReady: true, loading: false })).toBe(true);
  });
});

describe("parseSetupParam", () => {
  it("detects setup=1 and strips it, keeping other params", () => {
    expect(parseSetupParam("?setup=1")).toEqual({ setup: true, rest: "" });
    expect(parseSetupParam("?a=b&setup=1")).toEqual({ setup: true, rest: "?a=b" });
  });
  it("ignores other values and leaves the query alone", () => {
    expect(parseSetupParam("?setup=0")).toEqual({ setup: false, rest: "?setup=0" });
    expect(parseSetupParam("")).toEqual({ setup: false, rest: "" });
  });
});
