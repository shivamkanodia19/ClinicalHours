import { describe, expect, it } from "vitest";
import { feedbackPage, feedbackToCsv, milestoneDue, searchMissBody, validateFeedback, type AdminFeedbackRow } from "./feedback";

describe("validateFeedback", () => {
  it("trims and accepts", () => expect(validateFeedback("  more hospices \n")).toEqual({ ok: true, body: "more hospices", error: "" }));
  it("rejects empty", () => expect(validateFeedback("  \n ").ok).toBe(false));
  it("rejects too long, accepts exactly 1000", () => {
    expect(validateFeedback("a".repeat(1001)).ok).toBe(false);
    expect(validateFeedback("a".repeat(1000)).ok).toBe(true);
  });
  it("strips control characters", () => expect(validateFeedback("a\u0001b")).toEqual({ ok: true, body: "ab", error: "" }));
});

describe("feedbackPage", () => {
  it("drops query and hash", () => expect(feedbackPage("/opportunities?q=x#a")).toBe("/opportunities"));
});

describe("milestoneDue", () => {
  it("needs 3 sessions or 3 saves and never twice", () => {
    expect(milestoneDue({ sessions: 2, saved: 2, alreadyAsked: false })).toBe(false);
    expect(milestoneDue({ sessions: 3, saved: 0, alreadyAsked: false })).toBe(true);
    expect(milestoneDue({ sessions: 0, saved: 3, alreadyAsked: false })).toBe(true);
    expect(milestoneDue({ sessions: 9, saved: 9, alreadyAsked: true })).toBe(false);
  });
});

describe("searchMissBody", () => {
  it("includes query and set filters only", () =>
    expect(searchMissBody("hospice  in  Boise", { type: "hospice", state: "", near: false, radius: 25 })).toBe(
      "Searched: hospice in Boise | Filters: type=hospice, radius=25",
    ));
  it("handles filters only", () => expect(searchMissBody("", { type: "clinic" })).toBe("Searched with filters only | Filters: type=clinic"));
});

describe("feedbackToCsv who-sent-it columns", () => {
  it("marks signed-out visitors and test accounts", () => {
    const base: AdminFeedbackRow = { id: "1", created_at: "2026-12-14", user_id: null, student_name: null, student_email: null, is_internal: false, page: "/", kind: "search_miss", body: "x", read_at: null };
    const lines = feedbackToCsv([base, { ...base, user_id: "u", student_name: "Ch Persona", student_email: "ch-persona-1@x.org", is_internal: true }]).split("\n");
    expect(lines[0]).toContain("internal_test");
    expect(lines[1]).toContain("Signed-out visitor");
    expect(lines[2]).toContain('"yes"');
  });
});

describe("feedbackToCsv", () => {
  it("neutralizes formula cells and escapes quotes", () => {
    const row: AdminFeedbackRow = {
      id: "1", created_at: "2026-12-14", user_id: "u", student_name: "=cmd", student_email: "a@b.c", is_internal: false,
      page: "/dashboard", kind: "wish", body: '+1 "more"', read_at: null,
    };
    const csv = feedbackToCsv([row]).split("\n")[1];
    expect(csv).toContain(`"'=cmd"`);
    expect(csv).toContain(`"'+1 ""more"""`);
  });
});
