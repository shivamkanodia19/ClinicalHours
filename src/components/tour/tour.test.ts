// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildTourSteps } from "./tourSteps";
import { tourPromptEligible, clearTourArtifacts, isNewAccount, readTourFlag, tourAllowedOnPath, tourStorageKey, writeTourFlag } from "./tourLogic";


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
const days = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

function mount(html: string) {
  document.body.innerHTML = html;
}
const ALL_DESKTOP = `
  <a data-tour="nav-explore">Explore</a>
  <button data-tour="nav-search" id="hidden-search">Search</button>
  <button data-tour="nav-search" id="shown-search">Search</button>
  <a data-tour="nav-hours">Hours</a>
  <button data-tour="nav-help">Help</button>`;

describe("buildTourSteps", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("keeps five steps on desktop and targets the first visible match", () => {
    mount(ALL_DESKTOP);
    const visible = (el: Element) => el.id !== "hidden-search";
    const steps = buildTourSteps({ isMobile: false }, visible);
    expect(steps).toHaveLength(5);
    expect(steps[0].element).toBeUndefined();
    expect((steps[2].element as HTMLElement).id).toBe("shown-search");
    expect(steps[4].popover?.title).toBe("Replay this tour any time");
  });

  it("never targets an invisible element: the step becomes centered with the same copy", () => {
    mount(ALL_DESKTOP);
    const steps = buildTourSteps({ isMobile: false }, () => false);
    expect(steps).toHaveLength(5);
    expect(steps.every((s) => s.element === undefined)).toBe(true);
    expect(steps[1].popover?.title).toBe("Find places to volunteer");
  });

  it("uses bottom tabs on mobile and falls back to the menu button", () => {
    mount(`<a data-tour="tab-tracker">Tracker</a><button aria-label="Open menu"></button><button data-tour="nav-search"></button><button data-tour="nav-help"></button>`);
    const steps = buildTourSteps({ isMobile: true }, () => true);
    expect(steps.length).toBeGreaterThanOrEqual(3);
    expect(steps.length).toBeLessThanOrEqual(5);
    expect((steps[1].element as HTMLElement).getAttribute("aria-label")).toBe("Open menu");
    expect((steps[3].element as HTMLElement).dataset.tour).toBe("tab-tracker");
    expect(steps[2].popover?.description).toBe("Tap here to jump to any hospital, city or page.");
  });
});

describe("tour shortcut hint", () => {
  it("drops the Ctrl K hint on touch devices even on a wide screen", () => {
    document.body.innerHTML = `<button data-tour="nav-search"></button>`;
    const touch = buildTourSteps({ isMobile: false, isTouch: true }, () => true);
    expect(touch[2].popover?.description).not.toMatch(/Ctrl|Cmd/);
    const desktop = buildTourSteps({ isMobile: false }, () => true);
    expect(desktop[2].popover?.description).toMatch(/Ctrl K/);
  });
});

describe("tour storage and auto-start rules", () => {
  beforeEach(() => stubStorage());
  afterEach(() => vi.unstubAllGlobals());

  it("builds per-person keys", () => {
    expect(tourStorageKey("u1", false)).toBe("ch_tour:v1:u1");
    expect(tourStorageKey(undefined, true)).toBe("ch_tour:v1:guest");
    expect(tourStorageKey(undefined, false)).toBe("ch_tour:v1:anon");
  });

  it("does not throw when storage is blocked", () => {
    stubStorage(true);
    expect(readTourFlag("k")).toBeNull();
    expect(() => writeTourFlag("k", "skipped")).not.toThrow();
  });

  it("round-trips a flag and ignores junk", () => {
    writeTourFlag("k", "finished");
    expect(readTourFlag("k")).toBe("finished");
    localStorage.setItem("k", "maybe");
    expect(readTourFlag("k")).toBeNull();
  });

  it("excludes auth, admin, hospital and pending paths", () => {
    for (const p of ["/auth", "/auth/callback", "/hospital-dashboard", "/admin/users", "/pending-approval"]) {
      expect(tourAllowedOnPath(p)).toBe(false);
    }
    expect(tourAllowedOnPath("/dashboard")).toBe(true);
    expect(tourAllowedOnPath("/authors")).toBe(true);
  });

  it("treats accounts under 14 days as new", () => {
    expect(isNewAccount(days(3), NOW)).toBe(true);
    expect(isNewAccount(days(14), NOW)).toBe(true);
    expect(isNewAccount(days(15), NOW)).toBe(false);
    expect(isNewAccount(null, NOW)).toBe(false);
    expect(isNewAccount("not a date", NOW)).toBe(false);
  });

  const base = { pathname: "/dashboard", signedIn: true, isGuest: false, accountCreatedAt: days(2), storageFlag: null, serverDone: false, dialogOpen: false, now: NOW } as const;

  it("shows the prompt for a new signed-in student with no flags", () => {
    expect(tourPromptEligible({ ...base })).toBe(true);
  });

  it("does not show the prompt for old accounts, set flags, open dialogs or excluded paths", () => {
    expect(tourPromptEligible({ ...base, accountCreatedAt: days(40) })).toBe(false);
    expect(tourPromptEligible({ ...base, storageFlag: "skipped" })).toBe(false);
    expect(tourPromptEligible({ ...base, serverDone: true })).toBe(false);
    expect(tourPromptEligible({ ...base, dialogOpen: true })).toBe(false);
    expect(tourPromptEligible({ ...base, pathname: "/auth" })).toBe(false);
  });

  it("shows the prompt for first-time guests but never for anonymous visitors", () => {
    expect(tourPromptEligible({ ...base, signedIn: false, isGuest: true, accountCreatedAt: null })).toBe(true);
    expect(tourPromptEligible({ ...base, signedIn: false, isGuest: true, accountCreatedAt: null, storageFlag: "finished" })).toBe(false);
    expect(tourPromptEligible({ ...base, signedIn: false, isGuest: false, accountCreatedAt: null })).toBe(false);
  });
});

describe("clearTourArtifacts", () => {
  it("removes the body classes and leftover driver layers that block clicks", () => {
    document.body.classList.add("driver-active", "driver-fade", "driver-no-scroll");
    document.body.insertAdjacentHTML("beforeend", '<div class="driver-overlay"></div><div class="driver-popover"></div><button id="b" class="driver-active-element">x</button>');
    clearTourArtifacts();
    expect(document.body.classList.contains("driver-active")).toBe(false);
    expect(document.body.classList.contains("driver-no-scroll")).toBe(false);
    expect(document.querySelector(".driver-overlay")).toBeNull();
    expect(document.querySelector(".driver-popover")).toBeNull();
    expect(document.getElementById("b")?.classList.contains("driver-active-element")).toBe(false);
  });
  it("is safe when no tour ran", () => {
    expect(() => clearTourArtifacts()).not.toThrow();
  });
});
