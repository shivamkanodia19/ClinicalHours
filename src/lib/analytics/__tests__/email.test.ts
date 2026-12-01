import { describe, expect, it } from "vitest";
import { audienceSummary, cleanAudience, confirmationMatches, firstNameOf, mergeFirstName, renderBodyHtml } from "../email";

describe("email helpers", () => {
  it("merges first_name tolerant of spacing and case", () => {
    expect(mergeFirstName("Hi {{first_name}} and {{ FIRST_NAME }}", "Ana")).toBe("Hi Ana and Ana");
  });
  it("derives first name with fallback", () => {
    expect(firstNameOf("Ana Maria Lopez")).toBe("Ana");
    expect(firstNameOf("  ")).toBe("there");
    expect(firstNameOf(null)).toBe("there");
  });
  it("escapes html in the body and the merged name", () => {
    expect(renderBodyHtml("<b>{{first_name}}</b>\nline2", "<i>x</i>")).toBe("&lt;b&gt;&lt;i&gt;x&lt;/i&gt;&lt;/b&gt;<br>line2");
  });
  it("cleans audience", () => {
    expect(cleanAudience({ base: "opted_in", graduation_years: [], has_school: false, active_within_days: 0 })).toEqual({ base: "opted_in" });
    expect(cleanAudience({ base: "all", graduation_years: [2028, 2026], has_resume: true, active_within_days: 30.7 })).toEqual({
      base: "all",
      graduation_years: [2026, 2028],
      has_resume: true,
      active_within_days: 30,
    });
  });
  it("requires typed count match", () => {
    expect(confirmationMatches("42", 42)).toBe(true);
    expect(confirmationMatches(" 42 ", 42)).toBe(true);
    expect(confirmationMatches("41", 42)).toBe(false);
    expect(confirmationMatches("0", 0)).toBe(false);
  });
  it("summarizes audience", () => {
    expect(audienceSummary({ base: "all", has_resume: true })).toBe("All students · has resume");
    expect(audienceSummary(null)).toBe("-");
  });
});
