import { describe, expect, it } from "vitest";
import { toDbPatch } from "./patch";

describe("toDbPatch", () => {
  it("maps columns per row kind", () => {
    expect(toDbPatch("clinicalhours", "followUp", "2026-03-01")).toEqual({ ok: true, patch: { reminder_date: "2026-03-01" } });
    expect(toDbPatch("custom", "followUp", "2026-03-01")).toEqual({ ok: true, patch: { follow_up_on: "2026-03-01" } });
    expect(toDbPatch("clinicalhours", "role", "  Scribe ")).toEqual({ ok: true, patch: { role_title: "Scribe" } });
  });
  it("blocks fields a kind does not have", () => {
    expect(toDbPatch("clinicalhours", "hours", "5")).toEqual({ ok: false, reason: "readonly" });
    expect(toDbPatch("clinicalhours", "name", "x")).toEqual({ ok: false, reason: "readonly" });
  });
  it("validates dates, hours, email, status, name", () => {
    expect(toDbPatch("custom", "deadline", "")).toEqual({ ok: true, patch: { deadline: null } });
    expect(toDbPatch("custom", "deadline", "soon").ok).toBe(false);
    expect(toDbPatch("custom", "hours", "12.345")).toEqual({ ok: true, patch: { hours: 12.35 } });
    expect(toDbPatch("custom", "hours", "-1").ok).toBe(false);
    expect(toDbPatch("custom", "hours", "abc").ok).toBe(false);
    expect(toDbPatch("custom", "contactEmail", "nope").ok).toBe(false);
    expect(toDbPatch("custom", "contactEmail", "a@b.org").ok).toBe(true);
    expect(toDbPatch("custom", "status", "Nope").ok).toBe(false);
    expect(toDbPatch("custom", "status", "Interview")).toEqual({ ok: true, patch: { status: "Interview" } });
    expect(toDbPatch("custom", "name", "  ").ok).toBe(false);
  });
  it("empty text becomes null and long text is clipped", () => {
    expect(toDbPatch("custom", "notes", "")).toEqual({ ok: true, patch: { notes: null } });
    const r = toDbPatch("custom", "role", "x".repeat(300));
    expect(r.ok && String(r.patch.role_title).length).toBe(200);
  });
});

describe("toDbPatch date range", () => {
  it("rejects partial years from date-input typing", () => {
    expect(toDbPatch("custom", "deadline", "0202-03-14")).toEqual({ ok: false, reason: "Enter a valid date" });
    expect(toDbPatch("custom", "deadline", "2026-03-14")).toEqual({ ok: true, patch: { deadline: "2026-03-14" } });
  });
});
