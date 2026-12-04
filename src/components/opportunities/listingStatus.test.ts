import { describe, expect, it } from "vitest";
import { isOpenStatus, milesBetween, nearestOpen, openFirst, statusChip } from "./listingStatus";

describe("listing status on Explore", () => {
  it("only accepting, rolling and opening soon count as taking applications", () => {
    expect(["accepting", "rolling", "opening_soon"].every(isOpenStatus)).toBe(true);
    expect(isOpenStatus("closed")).toBe(false);
    expect(isOpenStatus("unknown")).toBe(false);
    expect(isOpenStatus(null)).toBe(false);
  });

  it("uses the listing page wording, and shows no chip when the status is not known", () => {
    expect(statusChip("accepting")?.label).toBe("Accepting");
    expect(statusChip("opening_soon")?.label).toBe("Opening soon");
    expect(statusChip("rolling")?.label).toBe("Rolling");
    expect(statusChip("closed")?.label).toBe("Closed");
    expect(statusChip("unknown")).toBeNull();
    expect(statusChip(undefined)).toBeNull();
  });

  it("puts known-open places first and keeps the order inside each group", () => {
    const rows = [
      { id: "a", app_status: null },
      { id: "b", app_status: "rolling" },
      { id: "c", app_status: "closed" },
      { id: "d", app_status: "accepting" },
    ];
    expect(openFirst(rows).map((r) => r.id)).toEqual(["b", "d", "a", "c"]);
  });

  it("puts places with a volunteer program page after the open ones and before the rest", () => {
    const rows = [
      { id: "a", app_status: null },
      { id: "p1", app_status: "program_listed" },
      { id: "b", app_status: "rolling" },
      { id: "c", app_status: "closed" },
      { id: "p2", app_status: "program_listed" },
    ];
    expect(openFirst(rows).map((r) => r.id)).toEqual(["b", "p1", "p2", "a", "c"]);
    expect(isOpenStatus("program_listed")).toBe(false);
    expect(statusChip("program_listed")?.label).toBe("Program listed");
  });

  it("orders open places by distance, drops those with no coordinates or past the radius, and counts exactly", () => {
    const origin = { lat: 30.2672, lng: -97.7431 }; // Austin
    const rows = [
      { id: "dallas", latitude: 32.7767, longitude: -96.797 },
      { id: "austin", latitude: 30.27, longitude: -97.74 },
      { id: "nogeo", latitude: null, longitude: null },
      { id: "nyc", latitude: 40.7128, longitude: -74.006 },
    ];
    const all = nearestOpen(rows, origin, null, 0, 10);
    expect(all.page.map((r) => r.id)).toEqual(["austin", "dallas", "nyc"]);
    expect(all.total).toBe(3);
    const near = nearestOpen(rows, origin, 250, 0, 10);
    expect(near.page.map((r) => r.id)).toEqual(["austin", "dallas"]);
    const second = nearestOpen(rows, origin, null, 1, 1);
    expect(second.page.map((r) => r.id)).toEqual(["dallas"]);
    expect(second.total).toBe(3);
  });

  it("measures about 182 miles from Austin to Dallas", () => {
    expect(Math.round(milesBetween(30.2672, -97.7431, 32.7767, -96.797))).toBeGreaterThan(175);
    expect(Math.round(milesBetween(30.2672, -97.7431, 32.7767, -96.797))).toBeLessThan(195);
  });
});
