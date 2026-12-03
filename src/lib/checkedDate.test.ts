import { describe, expect, it } from "vitest";
import { checkedDay, localDayIso } from "./checkedDate";

describe("checkedDay", () => {
  it("uses the viewer's local day, not the UTC date (Dec 2 6:52 PM in Chicago is Dec 3 in UTC)", () => {
    const at = "2026-12-03T00:52:00Z";
    // The machine's zone decides the local day; the point is that it comes from the instant, not from the UTC date.
    expect(checkedDay(at, "2026-12-03")).toBe(localDayIso(new Date(at)));
    expect(localDayIso(new Date(2026, 11, 2, 18, 52))).toBe("2026-12-02");
  });

  it("falls back to the UTC date when there is no instant", () => {
    expect(checkedDay(null, "2026-12-03")).toBe("2026-12-03");
    expect(checkedDay(undefined, "2026-12-03T10:00:00Z")).toBe("2026-12-03");
  });

  it("is null when nothing usable arrives", () => {
    expect(checkedDay("nonsense", null)).toBeNull();
    expect(checkedDay(null, "soon")).toBeNull();
  });
});
