import { describe, expect, it } from "vitest";
import { isImportLocation, isImportType, parsePlaceString } from "./location";

describe("import labels", () => {
  it("flags batch names, csv and parenthesized names", () => {
    for (const t of ["Batch CSV 5 (Raghav)", "Batch 3 (Mid)", "Batch 4 (Central/South)", "Texas Hospitals", "West Coast Hospitals"]) {
      expect(isImportLocation(t)).toBe(true);
    }
  });
  it("leaves real places alone, including ones that contain the letters csv", () => {
    for (const t of ["Mechanicsville, VA", "Nashville, TN", "St. Louis, MO", "Austin"]) expect(isImportLocation(t)).toBe(false);
  });
  it("type: hospital is real, batch labels are not", () => {
    expect(isImportType("hospital")).toBe(false);
    expect(isImportType("Batch CSV 5 (Raghav)")).toBe(true);
  });
  it("Mechanicsville still parses as a city", () => {
    expect(parsePlaceString("Mechanicsville, VA").city).toBe("Mechanicsville");
    expect(parsePlaceString("Batch CSV 5").city).toBeNull();
  });
});
