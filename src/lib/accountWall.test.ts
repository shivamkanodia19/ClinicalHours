import { describe, expect, it } from "vitest";
import { parseWallMode } from "./accountWallMode";
import {
  clearWallShown,
  dismissStickyBar,
  gateHeading,
  gated,
  mapCardAllowed,
  markMeterShown,
  meterDue,
  readWallShown,
  recordListingOpen,
  rememberWallShown,
  stickyBarDismissed,
  surfaceOf,
  triggerOf,
  wallAction,
} from "./accountWall";
import { entryKind } from "./accountWallTracking";
import { parsePendingIntent } from "./pendingSave";
import { wallSummary } from "./analytics/growth";

function memoryStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("kill switch", () => {
  it("parses off and intent, anything else falls back to intent", () => {
    expect(parseWallMode("off")).toBe("off");
    expect(parseWallMode(" OFF ")).toBe("off");
    expect(parseWallMode("intent")).toBe("intent");
    expect(parseWallMode(undefined)).toBe("intent");
    expect(parseWallMode("teaser")).toBe("intent");
  });

  it("gates only signed-out visitors, only once auth is known, only when on", () => {
    expect(gated(null, true, "intent")).toBe(true);
    expect(gated(null, false, "intent")).toBe(false); // still resolving: never a flash of the gate
    expect(gated({ id: "u" }, true, "intent")).toBe(false);
    expect(gated(null, true, "off")).toBe(false);
  });
});

describe("sheet copy and routing", () => {
  it("heading is specific to the action unless the caller wrote one", () => {
    expect(gateHeading("save this opportunity")).toBe("Create a free account to save this opportunity");
    expect(gateHeading("x", "Create a free account to get the application link for St. Mary")).toContain("St. Mary");
  });
  it("surface and trigger", () => {
    expect(surfaceOf("/opportunities/st-mary")).toBe("listing");
    expect(surfaceOf("/opportunities")).toBe("search");
    expect(surfaceOf("/map")).toBe("map");
    expect(surfaceOf("/guides")).toBe("other");
    expect(triggerOf("See more places on the map!")).toBe("see_more_places_on_the_map");
    expect(wallAction("shown", "listing", "apply_link")).toBe("shown.listing.apply_link");
  });
});

describe("metered nudge", () => {
  it("is due at the 3rd distinct listing, not before, and again every 3 more", () => {
    const s = memoryStore();
    expect(recordListingOpen("a", s)).toBe(1);
    expect(recordListingOpen("a", s)).toBe(1); // same listing twice counts once
    expect(recordListingOpen("b", s)).toBe(2);
    expect(meterDue(2, s)).toBe(false);
    expect(recordListingOpen("c", s)).toBe(3);
    expect(meterDue(3, s)).toBe(true);
    markMeterShown(3, s);
    expect(meterDue(3, s)).toBe(false);
    recordListingOpen("d", s);
    recordListingOpen("e", s);
    expect(meterDue(5, s)).toBe(false);
    expect(recordListingOpen("f", s)).toBe(6);
    expect(meterDue(6, s)).toBe(true);
  });
  it("never throws without storage", () => {
    expect(recordListingOpen("a", null)).toBe(1); // counts itself, remembers nothing
    expect(meterDue(3, null)).toBe(true);
  });
});

describe("map cards", () => {
  it("three distinct cards are free, the fourth is gated, re-opening a seen card is free", () => {
    const s = memoryStore();
    expect(mapCardAllowed("1", s)).toBe(true);
    expect(mapCardAllowed("2", s)).toBe(true);
    expect(mapCardAllowed("3", s)).toBe(true);
    expect(mapCardAllowed("2", s)).toBe(true);
    expect(mapCardAllowed("4", s)).toBe(false);
  });
});

describe("sticky bar", () => {
  it("stays dismissed for the session", () => {
    const s = memoryStore();
    expect(stickyBarDismissed(s)).toBe(false);
    dismissStickyBar(s);
    expect(stickyBarDismissed(s)).toBe(true);
  });
});

describe("converted tracking marker", () => {
  it("remembers the first gate shown (surface and trigger) and clears", () => {
    const s = memoryStore();
    expect(readWallShown(s)).toBeNull();
    rememberWallShown("listing", "apply_link", s);
    rememberWallShown("search", "see_more", s);
    expect(readWallShown(s)).toMatchObject({ surface: "listing", trigger: "apply_link" });
    clearWallShown(s);
    expect(readWallShown(s)).toBeNull();
  });
  it("ignores a malformed value", () => {
    const s = memoryStore();
    s.setItem("ch_wall_shown", "{nope");
    expect(readWallShown(s)).toBeNull();
  });
});

describe("entry path", () => {
  it("classifies the referrer without keeping the URL", () => {
    expect(entryKind("", "www.clinicalhours.org")).toBe("direct");
    expect(entryKind("https://www.google.com/", "www.clinicalhours.org")).toBe("search");
    expect(entryKind("https://www.clinicalhours.org/map", "www.clinicalhours.org")).toBe("internal");
    expect(entryKind("https://reddit.com/r/premed", "www.clinicalhours.org")).toBe("other");
  });
});

describe("pending intents", () => {
  const now = 1_000_000;
  const ok = (v: object) => parsePendingIntent(JSON.stringify(v), now);
  it("accepts the supported actions and keeps an http(s) url only", () => {
    expect(ok({ action: "open_apply_link", at: now, opportunityId: "o", url: "https://x.org/apply", returnTo: "/opportunities/x" })).toMatchObject({
      action: "open_apply_link",
      url: "https://x.org/apply",
      returnTo: "/opportunities/x",
    });
    expect(ok({ action: "open_apply_link", at: now, url: "javascript:alert(1)" })?.url).toBeUndefined();
    for (const action of ["reminder", "see_more_results", "open_map"]) expect(ok({ action, at: now })).not.toBeNull();
  });
  it("rejects unknown actions, expired and malformed values; never accepts an off-site return path", () => {
    expect(ok({ action: "delete_account", at: now })).toBeNull();
    expect(ok({ action: "reminder", at: now - 31 * 60 * 1000 })).toBeNull();
    expect(parsePendingIntent("{bad", now)).toBeNull();
    expect(ok({ action: "reminder", at: now, returnTo: "https://evil.example/x" })?.returnTo).toBeUndefined();
  });
});

describe("admin gate card math", () => {
  const actions = [
    { tool: "wall", action: "shown.listing.apply_link", count: 60, users: 5 },
    { tool: "wall", action: "shown.listing.save", count: 40, users: 5 },
    { tool: "wall", action: "google.listing.apply_link", count: 20, users: 5 },
    { tool: "wall", action: "email.listing.save", count: 5, users: 2 },
    { tool: "wall", action: "converted.listing.apply_link", count: 10, users: 10 },
    { tool: "wall", action: "shown.search.see_more", count: 4, users: 1 },
    { tool: "wall", action: "converted.search.see_more", count: 9, users: 9 },
    { tool: "hours", action: "shown.listing.save", count: 999, users: 1 },
    { tool: "wall", action: "garbage", count: 5, users: 1 },
  ];
  it("sums by surface and by trigger, ignoring other features and malformed names", () => {
    const s = wallSummary(actions);
    expect(s.rows.find((r) => r.key === "listing")).toMatchObject({ shown: 100, clicks: 25, signups: 10, rate: 0.1 });
    expect(s.total.shown).toBe(104);
    expect(s.triggers.find((t) => t.key === "apply_link")).toMatchObject({ label: "Application link", shown: 60, signups: 10 });
    expect(s.triggers[0].key).toBe("apply_link"); // busiest first
  });
  it("conversion is n/a when sign-ups exceed shown (anonymous views are undercounted)", () => {
    expect(wallSummary(actions).rows.find((r) => r.key === "search")!.rate).toBeNull();
    expect(wallSummary([]).total.rate).toBeNull();
  });
});
