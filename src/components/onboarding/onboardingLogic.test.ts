// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SETUP_LINE, setupStartsExpanded, TRACK_CHOICES, authSettled, missingQuestions, parseSetupParam, onboardingStorageKey, readOnboardingFlag, setupCardDecision,
  sheetPathEligible, trackToColumn, writeOnboardingFlag, type OnboardingProfile, type SetupCardInput,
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
const answered: OnboardingProfile = { onboarding_complete: null, pre_med_track: "pre_pa", city: "Austin", state: "TX" };
const inline = (over: Partial<SetupCardInput> = {}): SetupCardInput => ({
  surface: "inline", pathname: "/dashboard", isStudent: true, profile: empty, userCreatedAt: created, storageFlag: null, now: NOW, ...over,
});
const sheet = (over: Partial<SetupCardInput> = {}) => inline({ surface: "sheet", pathname: "/opportunities/mercy-general", ...over });

describe("missingQuestions", () => {
  it("asks only what the profile has no answer for", () => {
    expect(missingQuestions(empty)).toEqual({ path: true, city: true, heard: true });
    expect(missingQuestions({ ...empty, pre_med_track: "pre_med" })).toEqual({ path: false, city: true, heard: true });
    expect(missingQuestions({ ...empty, city: "Austin", state: "TX" })).toEqual({ path: true, city: false, heard: true });
    expect(missingQuestions({ ...empty, city: "Austin" })).toEqual({ path: true, city: true, heard: true });
    expect(missingQuestions({ ...empty, pre_med_track: "Pre-PA Track" }).path).toBe(true);
    expect(missingQuestions(answered)).toEqual({ path: false, city: false, heard: true });
    expect(missingQuestions({ ...answered, heard_about: "ai_assistant: Claude" }).heard).toBe(false);
    expect(missingQuestions({ ...answered, heard_about: "  " }).heard).toBe(true);
  });
});

describe("setupCardDecision: dashboard (inline)", () => {
  it("shows for a student who has not answered", () => {
    expect(setupCardDecision(inline())).toBe("show");
  });
  it("shows to older accounts too, they are not skipped", () => {
    const old = new Date(NOW.getTime() - 90 * 86_400_000).toISOString();
    expect(setupCardDecision(inline({ userCreatedAt: old }))).toBe("show");
    expect(setupCardDecision(inline({ userCreatedAt: null }))).toBe("show");
  });
  it("needs a loaded profile and a student", () => {
    expect(setupCardDecision(inline({ profile: null }))).toBe("hide");
    expect(setupCardDecision(inline({ isStudent: false }))).toBe("hide");
  });
  it("hides once finished or when the device flag says done or skipped", () => {
    expect(setupCardDecision(inline({ profile: { ...empty, onboarding_complete: true } }))).toBe("hide");
    expect(setupCardDecision(inline({ storageFlag: "done" }))).toBe("hide");
    expect(setupCardDecision(inline({ storageFlag: "skipped" }))).toBe("hide");
  });
  it("only draws on /dashboard", () => {
    expect(setupCardDecision(inline({ pathname: "/hours" }))).toBe("hide");
  });
  it("marks a new account that already has both answers as done, quietly", () => {
    expect(setupCardDecision(inline({ profile: answered }))).toBe("mark_complete");
    const old = new Date(NOW.getTime() - 90 * 86_400_000).toISOString();
    expect(setupCardDecision(inline({ profile: answered, userCreatedAt: old }))).toBe("hide");
  });
  it("?setup=1 (forced) shows even when dismissed or finished", () => {
    const profile = { ...answered, onboarding_complete: true };
    expect(setupCardDecision(inline({ profile, storageFlag: "skipped", forced: true }))).toBe("show");
    expect(setupCardDecision(inline({ profile, forced: true, pathname: "/hours" }))).toBe("hide");
  });
});

describe("setupCardDecision: listing pages (sheet)", () => {
  it("shows to a new account on a listing page", () => {
    expect(setupCardDecision(sheet())).toBe("show");
    expect(setupCardDecision(sheet({ pathname: "/clinical-volunteering/texas/austin" }))).toBe("show");
  });
  it("never shows to older accounts, on the dashboard, or on other pages", () => {
    const old = new Date(NOW.getTime() - 30 * 86_400_000).toISOString();
    expect(setupCardDecision(sheet({ userCreatedAt: old }))).toBe("hide");
    expect(setupCardDecision(sheet({ pathname: "/dashboard" }))).toBe("hide");
    expect(setupCardDecision(sheet({ pathname: "/premium" }))).toBe("hide");
    expect(setupCardDecision(sheet({ pathname: "/opportunities" }))).toBe("hide");
  });
  it("never shows to hospital or admin accounts (not students) or after it was closed", () => {
    expect(setupCardDecision(sheet({ isStudent: false }))).toBe("hide");
    expect(setupCardDecision(sheet({ storageFlag: "skipped" }))).toBe("hide");
  });
  it("lists the listing-page prefixes", () => {
    expect(sheetPathEligible("/opportunities/abc")).toBe(true);
    expect(sheetPathEligible("/journal")).toBe(false);
  });
});

describe("setupCardDecision: Hours, Applications, list (strip) uses the same prompt", () => {
  const strip = (over: Partial<SetupCardInput> = {}) => inline({ surface: "strip", pathname: "/hours", ...over });
  it("shows to any account with a question unanswered, on the pages that had the banner", () => {
    const old = new Date(NOW.getTime() - 90 * 86_400_000).toISOString();
    for (const pathname of ["/hours", "/tracker", "/opportunities", "/journal"]) expect(setupCardDecision(strip({ pathname, userCreatedAt: old }))).toBe("show");
  });
  it("never shows once answered or skipped, or on other pages", () => {
    expect(setupCardDecision(strip({ profile: { ...empty, onboarding_complete: true } }))).toBe("hide");
    expect(setupCardDecision(strip({ storageFlag: "skipped" }))).toBe("hide");
    expect(setupCardDecision(strip({ profile: answered }))).toBe("hide");
    expect(setupCardDecision(strip({ pathname: "/dashboard" }))).toBe("hide");
    expect(setupCardDecision(strip({ pathname: "/premium" }))).toBe("hide");
  });
});

describe("one-liner everywhere, open only on the dashboard's first visit", () => {
  it("starts expanded only for inline on the first visit, or when asked for", () => {
    expect(setupStartsExpanded("inline", true, false)).toBe(true);
    expect(setupStartsExpanded("inline", false, false)).toBe(false);
    expect(setupStartsExpanded("strip", true, false)).toBe(false);
    expect(setupStartsExpanded("sheet", true, false)).toBe(false);
    expect(setupStartsExpanded("inline", false, true)).toBe(true);
  });
  it("one wording", () => {
    expect(SETUP_LINE).toBe("A few quick questions so results fit you");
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
