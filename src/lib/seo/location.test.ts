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
  it("gives each city one spelling so variants share a hub page", () => {
    expect(parsePlaceString("Saint Louis, MO").city).toBe("St. Louis");
    expect(parsePlaceString("St Louis, MO").city).toBe("St. Louis");
    expect(parsePlaceString("St. Louis, MO").city).toBe("St. Louis");
    expect(parsePlaceString("Saint Louis Park, MN").city).toBe("St. Louis Park");
    expect(parsePlaceString("Washington DC, DC").city).toBe("Washington");
    expect(parsePlaceString("Washington D.C., DC").city).toBe("Washington");
    expect(parsePlaceString("Las Vegas NV, NV").city).toBe("Las Vegas");
    expect(parsePlaceString("N. Hollywood, CA").city).toBe("North Hollywood");
    expect(parsePlaceString("N Las Vegas, NV").city).toBe("North Las Vegas");
  });
  it("leaves real names alone", () => {
    expect(parsePlaceString("Ste. Genevieve, MO").city).toBe("Ste. Genevieve");
    expect(parsePlaceString("Stamford, CT").city).toBe("Stamford");
    expect(parsePlaceString("Norfolk, VA").city).toBe("Norfolk");
    expect(parsePlaceString("Washington, DC").city).toBe("Washington");
    expect(parsePlaceString("New York, NY").city).toBe("New York");
  });
});
