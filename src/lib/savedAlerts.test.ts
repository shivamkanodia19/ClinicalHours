import { describe, expect, it } from "vitest";
import { alertLabel, eventLinkLabel, eventMessage, isOpenNow, parseEvent, saveToastFor, savedTransition, sortEvents, unseen, type SavedEvent } from "./savedAlerts";

const base: SavedEvent = {
  id: "1", opportunityId: "o1", fromStatus: "unknown", toStatus: "accepting", opensOn: null, checkedOn: "2026-12-02",
  createdAt: "2026-12-02T10:00:00Z", seenAt: null, name: "mercy hospital", slug: "mercy-hospital",
};

describe("alertLabel", () => {
  it("an accepting or rolling place needs no bell", () => {
    expect(alertLabel("accepting", true, true)).toEqual({ text: "Accepting now", detail: null, bell: false });
    expect(alertLabel("rolling", true, false).bell).toBe(false);
  });
  it("closed, unknown and opening soon get the bell, on by default", () => {
    for (const s of ["closed", "unknown", "opening_soon", undefined]) {
      expect(alertLabel(s, true, true).text).toBe("We'll tell you when this opens");
      expect(alertLabel(s, true, true).bell).toBe(true);
    }
  });
  it("never promises email while sending is off", () => {
    expect(alertLabel("unknown", true, false).detail).toBe("Shows on your dashboard. Email alerts are coming soon.");
    expect(alertLabel("unknown", true, false).detail).not.toMatch(/by email|we.ll email/i);
    expect(alertLabel("unknown", true, true).detail).toBe("By email and on your dashboard.");
  });
  it("off state invites turning it on", () => {
    expect(alertLabel("unknown", false, true)).toEqual({ text: "Tell me when it opens", detail: null, bell: true });
  });
});

describe("save toast", () => {
  it("promises an alert only when the place is not open", () => {
    expect(saveToastFor("unknown").title).toBe("Saved. We'll tell you when it opens.");
    expect(saveToastFor("closed").title).toContain("tell you");
    expect(saveToastFor("accepting").title).toBe("Saved to your tracker");
    // Same words as the bell and as Settings, and no email promise while sending is paused.
    expect(saveToastFor("unknown").description).toBe("Shows on your dashboard. Email alerts are coming soon.");
    expect(saveToastFor("unknown", true).description).toBe("By email and on your dashboard.");
    expect(isOpenNow("rolling")).toBe(true);
    expect(isOpenNow("opening_soon")).toBe(false);
  });
});

describe("transitions (same rules as the SQL)", () => {
  it("matches the table", () => {
    expect(savedTransition("unknown", "accepting")).toBe("opened");
    expect(savedTransition("opening_soon", "rolling")).toBe("opened");
    expect(savedTransition("rolling", "accepting")).toBeNull();
    expect(savedTransition("accepting", "closed")).toBe("closed");
    expect(savedTransition("unknown", "closed")).toBeNull();
  });
});

describe("event copy", () => {
  it("opened", () => expect(eventMessage(base)).toBe("Mercy hospital started taking applications. Checked Dec 2."));
  it("opening soon with a date", () =>
    expect(eventMessage({ ...base, toStatus: "opening_soon", opensOn: "2027-01-15" })).toBe("Mercy hospital is opening soon, around Jan 15. Checked Dec 2."));
  it("closed", () => expect(eventMessage({ ...base, toStatus: "closed" })).toBe("Mercy hospital stopped taking applications. Checked Dec 2."));
  it("link labels", () => {
    expect(eventLinkLabel(base)).toBe("See how to apply");
    expect(eventLinkLabel({ toStatus: "closed" })).toBe("See the listing");
  });
});

describe("event rows", () => {
  const raw = { id: "1", opportunity_id: "o1", from_status: null, to_status: "accepting", opens_on: null, checked_on: "2026-12-02", created_at: "2026-12-02T10:00:00Z", seen_at: null };
  it("reads the joined place, array or object, and rejects odd slugs", () => {
    expect(parseEvent({ ...raw, opportunities: { name: "A", slug: "a-place" } }).slug).toBe("a-place");
    expect(parseEvent({ ...raw, opportunities: [{ name: "A", slug: "a-place" }] }).name).toBe("A");
    expect(parseEvent({ ...raw, opportunities: { name: "A", slug: "Bad Slug!" } }).slug).toBeNull();
    expect(parseEvent({ ...raw, opportunities: null }).name).toBe("");
  });
  it("unseen and newest-first", () => {
    const a = { ...base, id: "a", createdAt: "2026-12-01T00:00:00Z" };
    const b = { ...base, id: "b", createdAt: "2026-12-02T00:00:00Z", seenAt: "2026-12-02T01:00:00Z" };
    expect(sortEvents([a, b]).map((e) => e.id)).toEqual(["b", "a"]);
    expect(unseen([a, b]).map((e) => e.id)).toEqual(["a"]);
  });
});
