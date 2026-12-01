import { describe, expect, it } from "vitest";
import { extractRequirements } from "../src/classify/requirements.ts";

describe("extractRequirements", () => {
  it("reads a typical adult program (UT Southwestern style)", () => {
    const t = [
      "Volunteers commit to one 2-4 hour shift each week.",
      "Adult Volunteer Program Qualifications",
      "18 years of age or older",
      "Willing to commit and complete a minimum of 50 hours of volunteer service within a 12-month time frame",
      "Submit a volunteer application with two letters of reference",
      "Clear a background check",
      "Complete mandatory volunteer orientation",
      "Annual TB test",
      "Proof of MMR vaccination series or positive blood titer",
    ].join("\n");
    const r = extractRequirements(t)!;
    expect(r.ages).toEqual([18]);
    expect(r.hours).toMatch(/minimum of 50 hours/);
    expect(r.shift).toMatch(/2-4 hour shift/);
    expect(r.references).toBe(2);
    expect(r.screening).toEqual(expect.arrayContaining(["background_check", "orientation", "tb_test"]));
    expect(r.immunizations).toEqual(["mmr"]);
  });

  it("reads student ages, interviews, health visits and fees", () => {
    const r = extractRequirements(
      "Students must be at least 15 years old and a sophomore in high school. Steps: Zoom Interview, Occupational Health Visit, " +
      "Background Check. A $25 non-refundable application fee applies. Volunteers serve a minimum of 100 hours per year. " +
      "A flu vaccine is required during flu season.")!;
    expect(r.ages).toEqual([15]);
    expect(r.screening).toEqual(expect.arrayContaining(["interview", "health_screening", "background_check"]));
    expect(r.fee).toMatch(/\$25 non-refundable application fee/);
    expect(r.hours).toMatch(/100 hours per year/);
    expect(r.immunizations).toEqual(["flu"]);
  });

  it("returns null when the page states nothing", () => {
    expect(extractRequirements("Thank you for your interest in volunteering. Volunteers make a difference every day.")).toBeNull();
  });

  it("does not read hours of operation or counts as ages", () => {
    const r = extractRequirements("Visiting hours are 8 a.m. to 8 p.m. Our 16 volunteer departments serve 20 units. Shifts are 4 hours.");
    expect(r?.ages ?? []).toEqual([]);
    expect(r?.hours ?? null).toBeNull();
    expect(r?.shift).toMatch(/4 hours/);
  });

  it("ignores flu mentioned without a vaccine context", () => {
    expect(extractRequirements("During flu season, visitors may be limited.")?.immunizations ?? []).toEqual([]);
  });
});

describe("extractRequirements: phrase clipping", () => {
  it("stops a shift phrase at a comma and never ends mid-word", () => {
    const r = extractRequirements("Volunteers commit to one 3-4 hour shift per week, with a minimum of 100 hours per year.")!;
    expect(r.shift).toBe("one 3-4 hour shift per week");
    expect(r.hours).toMatch(/minimum of 100 hours per year$/);
  });
});
