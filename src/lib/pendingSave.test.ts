import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pendingSaveMessage, rememberPendingSave, returnStillPossible, shouldReturnToListing, takePendingSave } from "./pendingSave";

describe("pendingSaveMessage", () => {
  it("says what happened and why", () => {
    expect(pendingSaveMessage("Mercy Hospital")).toBe("Saved Mercy Hospital as you asked before signing in. We'll show changes on your dashboard.");
    expect(pendingSaveMessage(null)).toContain("Saved that place as you asked");
  });
});

describe("pendingSave", () => {
  beforeEach(() => sessionStorage.clear());
  it("is taken once", () => {
    rememberPendingSave("opp1", 1000);
    expect(takePendingSave(2000)).toMatchObject({ opportunityId: "opp1", action: "save" });
    expect(takePendingSave(2000)).toBeNull();
  });
  it("expires after 30 minutes", () => {
    rememberPendingSave("opp1", 0);
    expect(takePendingSave(31 * 60 * 1000)).toBeNull();
  });
  it("ignores junk", () => {
    sessionStorage.setItem("clinicalhours:pending-save", "{nope");
    expect(takePendingSave()).toBeNull();
  });
});

describe("return to the listing after sign-in", () => {
  beforeEach(() => {
    sessionStorage.clear();
    const m = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, String(v)),
      removeItem: (k: string) => void m.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  it("remembers the listing path and takes it with the save", () => {
    rememberPendingSave("opp1", 1000, "/opportunities/mercy-hospital?from=list");
    expect(takePendingSave(2000)).toMatchObject({ opportunityId: "opp1", returnTo: "/opportunities/mercy-hospital?from=list" });
  });
  it("still works when sign-in happens in a new tab (empty sessionStorage)", () => {
    rememberPendingSave("opp1", 1000, "/opportunities/x");
    sessionStorage.clear();
    expect(takePendingSave(2000)?.returnTo).toBe("/opportunities/x");
    expect(takePendingSave(2000)).toBeNull();
  });
  it("drops an unsafe return path", () => {
    rememberPendingSave("opp1", 1000, "//evil.com");
    expect(takePendingSave(2000)?.returnTo).toBeUndefined();
  });
  it("navigates back from wherever sign-in left them, and waits only on the sign-in pages (round 7: emailed link landed on /dashboard)", () => {
    expect(shouldReturnToListing("/dashboard", "/opportunities/x")).toBe(true);
    expect(shouldReturnToListing("/", "/opportunities/x")).toBe(true);
    expect(shouldReturnToListing("/onboarding", "/opportunities/x?a=1")).toBe(true);
    expect(shouldReturnToListing("/opportunities/x", "/opportunities/x?a=1")).toBe(false);
    expect(shouldReturnToListing("/auth", "/opportunities/x")).toBe(false);
    expect(shouldReturnToListing("/dashboard", undefined)).toBe(false);
    expect(returnStillPossible("/auth")).toBe(true);
    expect(returnStillPossible("/hours")).toBe(false);
  });
});
