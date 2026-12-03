import { describe, expect, it } from "vitest";
import { alertLabel, alertPromise, signUpAlertHeading, eventLinkLabel, eventMessage, isOpenNow, parseEvent, saveToastFor, savedTransition, sortEvents, unseen, type SavedEvent } from "./savedAlerts";

const base: SavedEvent = {
  id: "1", opportunityId: "o1", fromStatus: "unknown", toStatus: "accepting", opensOn: null, checkedOn: "2026-12-02",
  createdAt: "2026-12-02T10:00:00Z", seenAt: null, name: "mercy hospital", slug: "mercy-hospital",
};

describe("alertLabel", () => {
  it("an open place needs no bell", () => {
    expect(alertLabel("accepting", true, true, "facility")).toEqual({ text: "Accepting now", detail: null, bell: false });
    expect(alertLabel("rolling", true, false, "facility").bell).toBe(false);
  });
  it("says Accepting now only when the status is facility-specific", () => {
    expect(alertLabel("accepting", true, true, "system_wide").text).toBe("Their health system is taking applications");
    expect(alertLabel("accepting", true, true, "unverified").text).not.toBe("Accepting now");
    expect(alertLabel("accepting", true, true, undefined).text).toBe("Taking applications");
    expect(alertLabel("rolling", true, true, null).text).not.toMatch(/accepting now/i);
  });
  it("closed, unknown and opening soon get the bell, on by default", () => {
    for (const s of ["closed", "unknown", "opening_soon", undefined]) {
      expect(alertLabel(s, true, false).text).toBe("We'll show on your dashboard when this place opens");
      expect(alertLabel(s, true, false).bell).toBe(true);
    }
  });
  it("never promises email while sending is off", () => {
    expect(alertLabel("unknown", true, false).detail).toBe("Email alerts are coming soon.");
    expect(alertLabel("unknown", true, false).text).not.toMatch(/by email|we.ll email|tell you/i);
    expect(alertLabel("unknown", true, true).detail).toBe("By email and on your dashboard.");
  });
  it("off state invites turning it on", () => {
    expect(alertLabel("unknown", false, true)).toEqual({ text: "Tell me when it opens", detail: null, bell: true });
  });
});

describe("one wording source for alert promises", () => {
  it("toast, sign-up dialog and bell share the same sentences", () => {
    const promise = alertPromise(false);
    expect(promise).toBe("We'll show on your dashboard when this place opens. Email alerts are coming soon.");
    expect(saveToastFor("unknown").description).toBe(promise);
    expect(signUpAlertHeading(false)).toBe("Create a free account and we'll show on your dashboard when this place opens. Email alerts are coming soon.");
    expect(`${alertLabel("unknown", true, false).text}. ${alertLabel("unknown", true, false).detail}`).toBe(promise);
  });
  it("email wording only once email is live", () => {
    expect(alertPromise(true)).toMatch(/by email/);
    expect(alertPromise(false)).not.toMatch(/by email/);
    expect(signUpAlertHeading(false)).not.toMatch(/by email/);
  });
});

describe("save toast", () => {
  it("promises an alert only when the place is not open", () => {
    expect(saveToastFor("unknown").title).toBe("Saved");
    expect(saveToastFor("closed").description).toContain("dashboard");
    expect(saveToastFor("accepting").title).toBe("Saved to your tracker");
    expect(saveToastFor("unknown", true).description).toBe(alertPromise(true));
    expect(isOpenNow("rolling")).toBe(true);
    expect(isOpenNow("opening_soon")).toBe(false);
  });
});

describe("transitions (same rules as the SQL)", () => {
  it("matches the table", () => {
    expect(savedTransition("unknown", "accepting")).toBe("first_check");
    expect(savedTransition(null, "rolling")).toBe("first_check");
    expect(savedTransition("unknown", "opening_soon")).toBe("opened");
    expect(savedTransition("closed", "accepting")).toBe("opened");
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
