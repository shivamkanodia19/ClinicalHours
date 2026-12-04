import { describe, expect, it } from "vitest";
import {
  SIGNED_OUT_CHECK_MESSAGE, signedOutCheckHeading, checkPanel, requestedLine, requestStalled, appFromCheck, daysSince, isValidAnswer, needsCheck, nextSurveyQuestion, primaryAction, shouldQueue, statusLine, viewForCheck,
  SURVEY, SURVEY_PRIVACY, SURVEY_QUESTIONS, csvCell, disagreesWithCrawler, parseStudentReports, studentReportLines, type ListingApp,
} from "./logic";

const NOW = new Date("2026-12-02T15:00:00Z");
const app = (over: Partial<ListingApp> = {}): ListingApp => ({
  status: "accepting", apply_url: null, opens_on: null, closes_on: null, checked_on: "2026-12-02", stale: false, ...over,
});

describe("statusLine", () => {
  it("says it plainly with the checked date", () => {
    expect(statusLine(app())).toBe("Taking applications. Checked Dec 2.");
  });
  it("handles every status", () => {
    expect(statusLine(app({ status: "rolling" }))).toContain("rolling");
    expect(statusLine(app({ status: "opening_soon", opens_on: "2027-01-05" }))).toBe("Opens Jan 5. Checked Dec 2.");
    expect(statusLine(app({ status: "opening_soon" }))).toBe("Opening soon. Checked Dec 2.");
    expect(statusLine(app({ status: "closed" }))).toBe("Not taking applications right now. Checked Dec 2.");
  });
  it("is honest when unknown or missing", () => {
    expect(statusLine(app({ status: "unknown" }))).toBe("Not confirmed yet.");
    expect(statusLine(null)).toBe("Not confirmed yet.");
    // no date next to an unknown status: the directory "verified" month is about the address, not openings
    expect(statusLine(app({ status: "unknown", checked_on: "2026-12-02" }))).not.toMatch(/Dec|Checked/);
  });
  it("flags stale answers", () => {
    expect(statusLine(app({ stale: true }))).toContain("may be out of date");
  });
});

describe("primaryAction", () => {
  it("opens lead with How to apply", () => {
    expect(primaryAction(app({ status: "accepting" }))).toBe("apply");
    expect(primaryAction(app({ status: "rolling" }))).toBe("apply");
  });
  it("everything else leads with Tell me when this opens", () => {
    for (const status of ["opening_soon", "closed", "unknown"] as const) expect(primaryAction(app({ status }))).toBe("tell_me");
    expect(primaryAction(null)).toBe("tell_me");
  });
});

describe("needsCheck (Ask us to check)", () => {
  it("shows for unknown or missing", () => {
    expect(needsCheck(null, NOW)).toBe(true);
    expect(needsCheck(app({ status: "unknown" }), NOW)).toBe(true);
  });
  it("shows for a missing or old checked date, not for a fresh one", () => {
    expect(needsCheck(app({ checked_on: null }), NOW)).toBe(true);
    expect(needsCheck(app({ checked_on: "2026-11-02" }), NOW)).toBe(false); // exactly 30 days
    expect(needsCheck(app({ checked_on: "2026-11-01" }), NOW)).toBe(true); // 31 days
    expect(needsCheck(app({ checked_on: "2026-12-01" }), NOW)).toBe(false);
  });
  it("daysSince ignores bad input", () => {
    expect(daysSince("nope", NOW)).toBeNull();
    expect(daysSince(null, NOW)).toBeNull();
    expect(daysSince("2026-12-01", NOW)).toBe(1);
  });
});

describe("check response handling", () => {
  it("whitelists the result and drops non-http links", () => {
    const a = appFromCheck({ status: "accepting", apply_url: "javascript:alert(1)", checked_on: "2026-12-02" });
    expect(a?.apply_url).toBeNull();
    expect(appFromCheck({ status: "weird" })?.status).toBe("unknown");
    expect(appFromCheck({ status: "closed", apply_url: "https://x.org/a" })?.apply_url).toBe("https://x.org/a");
  });
  it("shows the new status after a successful check", () => {
    const v = viewForCheck({ ok: true, outcome: "ok", changed: true, result: { status: "accepting", checked_on: "2026-12-02" } });
    expect(v).toMatchObject({ kind: "result", changed: true });
  });
  it("says it still can't tell when the page gives no answer", () => {
    expect(viewForCheck({ ok: true, outcome: "unchanged", result: { status: "unknown" } }).kind).toBe("still_unknown");
    expect(viewForCheck({ ok: true, outcome: "robots" }).kind).toBe("still_unknown");
  });
  it("treats 'checked today' as a result, other denials as messages", () => {
    expect(viewForCheck({ ok: true, outcome: "denied", checked_today: true, result: { status: "closed", checked_on: "2026-12-02" } }).kind).toBe("result");
    expect(viewForCheck({ ok: true, outcome: "denied", message: "Live checks are paused right now. We've queued this one.", queue: true })).toMatchObject({ kind: "denied" });
  });
  it("fails softly", () => {
    expect(viewForCheck(null).kind).toBe("failed");
    expect(viewForCheck({ ok: false }).kind).toBe("failed");
  });
  it("uses the exact signed-out copy (live checks need an account)", () => {
    expect(SIGNED_OUT_CHECK_MESSAGE).toBe("Create a free account to check this place's site now.");
    expect(signedOutCheckHeading(true)).toBe("We've queued this check. Create a free account to check this place's site now.");
    expect(signedOutCheckHeading(false)).not.toMatch(/queued|next day/i);
    // the function's own signin_required answer asks the page to queue, and the page treats it like any other queued denial
    expect(shouldQueue({ ok: true, outcome: "denied", reason: "signin_required", queue: true })).toBe(true);
  });
  it("treats a function-side 'queued' (newer rules) as already filed", () => {
    expect(viewForCheck({ ok: true, outcome: "queued" })).toMatchObject({ kind: "denied", queued: true });
    expect(shouldQueue({ ok: true, outcome: "queued" })).toBe(false);
  });
  it("queues only when the function says so", () => {
    expect(shouldQueue({ outcome: "denied", queue: true })).toBe(true);
    expect(shouldQueue({ outcome: "denied", queue: false })).toBe(false);
    expect(shouldQueue({ outcome: "ok", queue: true })).toBe(false);
    expect(shouldQueue(null)).toBe(false);
  });
});

describe("admin helpers", () => {
  it("flags only clear conflicts with the crawler", () => {
    expect(disagreesWithCrawler("taking_volunteers", "yes", "closed")).toBe(true);
    expect(disagreesWithCrawler("taking_volunteers", "no", "accepting")).toBe(true);
    expect(disagreesWithCrawler("taking_volunteers", "no", "rolling")).toBe(true);
    expect(disagreesWithCrawler("taking_volunteers", "yes", "accepting")).toBe(false);
    expect(disagreesWithCrawler("taking_volunteers", "yes", "unknown")).toBe(false);
    expect(disagreesWithCrawler("taking_volunteers", "not_sure", "closed")).toBe(false);
    expect(disagreesWithCrawler("how_applied", "email", "closed")).toBe(false);
  });
  it("quotes CSV cells and neutralizes formulas", () => {
    expect(csvCell('a "b"')).toBe('"a ""b"""');
    expect(csvCell("=SUM(A1)")).toBe(`"'=SUM(A1)"`);
    expect(csvCell(null)).toBe('""');
  });
});

describe("survey", () => {
  it("has exactly two questions with the agreed answers", () => {
    expect(SURVEY_QUESTIONS).toEqual(["taking_volunteers", "how_applied"]);
    expect(SURVEY.taking_volunteers.options.map((o) => o.value)).toEqual(["yes", "no", "not_sure"]);
    expect(SURVEY.how_applied.options.map((o) => o.value)).toEqual(["online_form", "email", "phone", "in_person", "school", "other"]);
  });
  it("validates answers per question", () => {
    expect(isValidAnswer("taking_volunteers", "yes")).toBe(true);
    expect(isValidAnswer("taking_volunteers", "email")).toBe(false);
    expect(isValidAnswer("how_applied", "school")).toBe(true);
    expect(isValidAnswer("min_age", "16")).toBe(false);
  });
  it("asks one question at a time on a listing page", () => {
    expect(nextSurveyQuestion({}, "listing")).toBe("taking_volunteers");
    expect(nextSurveyQuestion({ taking_volunteers: "yes" }, "listing")).toBeNull();
    expect(nextSurveyQuestion({ taking_volunteers: "yes" }, "listing", "Applied")).toBe("how_applied");
    expect(nextSurveyQuestion({ taking_volunteers: "yes", how_applied: "email" }, "listing", "Applied")).toBeNull();
  });
  it("follows up on saved rows that are Applied, Accepted or Rejected", () => {
    expect(nextSurveyQuestion({}, "saved_row", "Applied")).toBe("how_applied");
    expect(nextSurveyQuestion({ how_applied: "phone" }, "saved_row", "Accepted")).toBe("taking_volunteers");
    expect(nextSurveyQuestion({ how_applied: "phone", taking_volunteers: "no" }, "saved_row", "Rejected")).toBeNull();
    expect(nextSurveyQuestion({}, "saved_row", "Saved")).toBeNull();
    expect(nextSurveyQuestion({}, "saved_row", undefined)).toBeNull();
  });
});

describe("system-wide status wording", () => {
  it("says the health system, not the place, when the page covers every location", () => {
    expect(statusLine(app({ scope: "system_wide" }))).toBe("Their health system is taking applications. Checked Dec 2.");
    expect(statusLine(app({ scope: "facility" }))).toBe("Taking applications. Checked Dec 2.");
  });
});

describe("checkPanel: state that survives a reload", () => {
  const none = { checkedAt: null, requestedAt: null } as const;
  const unknown = app({ status: "unknown", checked_on: null });
  it("a read in the last day replaces the link (server record)", () => {
    const p = checkPanel(unknown, { checked_at: "2026-12-02T20:42:00Z", requested_at: null }, none);
    expect(p).toMatchObject({ kind: "checked", noAnswer: true });
  });
  it("a known status gets the stamp without the no-answer line", () => {
    expect(checkPanel(app(), { checked_at: "2026-12-02T20:42:00Z", requested_at: null }, none)).toMatchObject({ kind: "checked", noAnswer: false });
  });
  it("an open request shows its date while there is still no answer", () => {
    const recent = new Date(Date.now() - 86_400_000).toISOString();
    expect(checkPanel(unknown, { checked_at: null, requested_at: recent }, none).kind).toBe("requested");
    expect(requestedLine(new Date(2026, 11, 2))).toBe("Requested Dec 2. Usually 1–3 days.");
  });
  it("after 7 days without a result the request is stalled (Ask again)", () => {
    const old = new Date(Date.now() - 8 * 86_400_000).toISOString();
    expect(checkPanel(unknown, { checked_at: null, requested_at: old }, none).kind).toBe("stalled");
    expect(requestStalled(new Date(Date.now() - 6 * 86_400_000))).toBe(false);
    expect(requestStalled(new Date(Date.now() - 7 * 86_400_000))).toBe(true);
  });
  it("a check that finished wins over an old request", () => {
    const old = new Date(Date.now() - 8 * 86_400_000).toISOString();
    expect(checkPanel(unknown, { checked_at: new Date().toISOString(), requested_at: old }, none).kind).toBe("checked");
  });
  it("a request no longer matters once the status is known and fresh", () => {
    expect(checkPanel(app(), { checked_at: null, requested_at: new Date().toISOString() }, none).kind).toBe("none");
  });
  it("falls back to this device when the server has nothing", () => {
    expect(checkPanel(unknown, null, { checkedAt: "unknown_time", requestedAt: null })).toMatchObject({ kind: "checked", at: null });
    expect(checkPanel(unknown, null, { checkedAt: null, requestedAt: new Date() }).kind).toBe("requested");
    expect(checkPanel(unknown, null, none).kind).toBe("none");
  });
  it("a cached refusal with no answer reads as 'read, still can't tell', not an apology", () => {
    const v = viewForCheck({ ok: true, outcome: "denied", reason: "cached", checked_today: true, result: { status: "unknown" } });
    expect(v).toEqual({ kind: "still_unknown", message: "We read their page and still can't tell." });
  });
});

describe("check dates use the viewer's day", () => {
  it("appFromCheck turns the instant into the local calendar day, not the UTC date", () => {
    const at = "2026-12-03T00:52:00Z"; // Dec 2, 6:52 PM in Chicago
    const a = appFromCheck({ status: "rolling", checked_on: "2026-12-03", checked_at: at });
    const d = new Date(at);
    const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    expect(a?.checked_on).toBe(local);
  });
  it("without an instant the UTC date is kept", () => {
    expect(appFromCheck({ status: "rolling", checked_on: "2026-12-03" })?.checked_on).toBe("2026-12-03");
  });
});

describe("student reports count", () => {
  it("reads only counts and a year-month, and is null when nobody answered", () => {
    expect(parseStudentReports({ yes: 3, no: 0, yes_latest: "2026-12", no_latest: null })).toEqual({ yes: 3, no: 0, yes_latest: "2026-12", no_latest: null });
    expect(parseStudentReports({ yes: 0, no: 0, yes_latest: null, no_latest: null })).toBeNull();
    expect(parseStudentReports(null)).toBeNull();
    expect(parseStudentReports({ yes: "5", no: -2, yes_latest: "soon" })).toBeNull();
    expect(parseStudentReports({ yes: 1, no: 0, yes_latest: "2026-13" })?.yes_latest).toBeNull();
  });

  it("words the lines in plain language with the month", () => {
    const r = { yes: 1, no: 4, yes_latest: "2026-12", no_latest: "2026-11" };
    expect(studentReportLines(r, "unknown")).toEqual([
      "1 student said they were taking volunteers (Dec 2026).",
      "4 students said they were not taking volunteers (latest Nov 2026).",
    ]);
    expect(studentReportLines(null, "rolling")).toEqual([]);
  });

  it("says so when students disagree with the crawler, and not otherwise", () => {
    const yes = { yes: 2, no: 0, yes_latest: "2026-12", no_latest: null };
    expect(studentReportLines(yes, "closed")[0]).toBe("2 students said they were taking volunteers (latest Dec 2026). That differs from what their page says.");
    expect(studentReportLines(yes, "rolling")[0]).not.toMatch(/differs/);
    const no = { yes: 0, no: 1, yes_latest: null, no_latest: "2026-12" };
    expect(studentReportLines(no, "accepting")[0]).toMatch(/differs/);
  });

  it("the privacy line promises an anonymous count and no dashes", () => {
    expect(SURVEY_PRIVACY).toMatch(/anonymous count/);
    expect(SURVEY_PRIVACY + studentReportLines({ yes: 1, no: 1, yes_latest: "2026-12", no_latest: "2026-12" }, "closed").join(" ")).not.toMatch(/—/);
  });
});
