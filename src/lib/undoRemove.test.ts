import { describe, expect, it } from "vitest";
import { LISTING_UNDO_MS, UNDO_MS, insertableRow, isBareCustomRow, isBareSavedRow, undoWindowMs } from "./undoRemove";

describe("undoWindowMs", () => {
  it("a row with work always gets the full window", () => {
    expect(undoWindowMs(false, false)).toBe(UNDO_MS);
    expect(undoWindowMs(false, true)).toBe(UNDO_MS);
  });
  it("a bare Saved row gets Undo for 6 seconds on the listing page and nowhere else", () => {
    expect(undoWindowMs(true, true)).toBe(LISTING_UNDO_MS);
    expect(LISTING_UNDO_MS).toBe(6000);
    expect(undoWindowMs(true, false)).toBeNull();
  });
});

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
