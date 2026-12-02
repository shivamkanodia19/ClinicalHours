import { describe, expect, it } from "vitest";
import { insertableRow, isBareCustomRow, isBareSavedRow } from "./undoRemove";

describe("isBareSavedRow", () => {
  it("is bare when nothing was typed and status is Saved", () => {
    expect(isBareSavedRow({ status: "Saved", notes: null, deadline: null, reminder_date: null })).toBe(true);
    expect(isBareSavedRow({ status: null, notes: "  " })).toBe(true);
  });
  it("is not bare with notes, dates, contact or a changed status", () => {
    expect(isBareSavedRow({ status: "Saved", notes: "call Tue" })).toBe(false);
    expect(isBareSavedRow({ status: "Saved", reminder_date: "2026-12-08T00:00:00+00:00" })).toBe(false);
    expect(isBareSavedRow({ status: "Applied" })).toBe(false);
    expect(isBareSavedRow({ status: "Saved", contact_email: "a@b.co" })).toBe(false);
  });
});

describe("isBareCustomRow", () => {
  it("counts typed hours as work", () => {
    expect(isBareCustomRow({ status: "Saved", hours: null })).toBe(true);
    expect(isBareCustomRow({ status: "Saved", hours: 12 })).toBe(false);
  });
});

describe("insertableRow", () => {
  it("drops joined objects but keeps columns", () => {
    expect(insertableRow({ id: "1", notes: "x", opportunities: { name: "A" } })).toEqual({ id: "1", notes: "x" });
  });
});
