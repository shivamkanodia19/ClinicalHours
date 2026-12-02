import { describe, expect, it } from "vitest";
import { inputFromShift } from "./startFromShift";

const sites = [{ label: "Mercy Hospital", opportunity_id: "opp-1", tracker_item_id: null }];

describe("inputFromShift", () => {
  it("carries the date, place and hours (round 5: hours were dropped)", () => {
    expect(inputFromShift({ site: "mercy hospital", date: "2026-12-01", hours: 3.5 }, sites)).toEqual({
      entry_date: "2026-12-01",
      hours: 3.5,
      experience_label: "Mercy Hospital",
      opportunity_id: "opp-1",
      tracker_item_id: null,
    });
  });
  it("keeps a free-text place and leaves hours empty when the shift had none", () => {
    expect(inputFromShift({ site: "Hope Clinic", date: "2026-12-01", hours: null }, sites)).toMatchObject({ experience_label: "Hope Clinic", hours: null, opportunity_id: null });
  });
});
