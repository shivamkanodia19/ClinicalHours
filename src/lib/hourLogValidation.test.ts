import { describe, expect, it } from "vitest";
import { isRealIsoDate, validateSessionDate, validateSessionHours } from "./hourLogValidation";

const TODAY = "2026-12-01";

describe("validateSessionDate", () => {
  it("accepts today and past dates", () => {
    expect(validateSessionDate("2026-12-01", TODAY)).toBe("");
    expect(validateSessionDate("2026-03-01", TODAY)).toBe("");
  });
  it("rejects future dates (03/01/2027 must not be silently accepted)", () => {
    expect(validateSessionDate("2027-03-01", TODAY)).toMatch(/future/);
  });
  it("rejects empty and incomplete values", () => {
    expect(validateSessionDate("", TODAY)).toMatch(/complete date/);
    expect(validateSessionDate("2026-12", TODAY)).toMatch(/complete date/);
  });
  it("rejects intermediate typed years like 0002", () => {
    expect(validateSessionDate("0002-03-01", TODAY)).toMatch(/1990/);
  });
  it("rejects impossible calendar dates", () => {
    expect(isRealIsoDate("2026-02-30")).toBe(false);
    expect(isRealIsoDate("2024-02-29")).toBe(true);
  });
});

describe("validateSessionHours", () => {
  it("accepts normal values", () => {
    expect(validateSessionHours("2")).toBe("");
    expect(validateSessionHours("24")).toBe("");
    expect(validateSessionHours("0.25")).toBe("");
  });
  it("rejects zero, negative, blank and over 24", () => {
    expect(validateSessionHours("0")).not.toBe("");
    expect(validateSessionHours("-1")).not.toBe("");
  });
  it("lets an imported total go past 24 hours but never to 0", () => {
    expect(validateSessionHours("120", { isTotal: true })).toBe("");
    expect(validateSessionHours("120")).not.toBe("");
    expect(validateSessionHours("0", { isTotal: true })).not.toBe("");
    expect(validateSessionHours("")).not.toBe("");
    expect(validateSessionHours("41124")).toMatch(/24 hours/);
  });
});
