import { describe, expect, it } from "vitest";
import {
  countByStatus,
  dateOnly,
  filterRows,
  isOverdue,
  mergeRows,
  nextDeadline,
  normalizeStatus,
  sortRows,
  statusBreakdown,
  statusBreakdownText,
  upcomingDates,
  type CustomInput,
  type SavedInput,
} from "./rows";

const saved = (over: Partial<SavedInput> = {}): SavedInput => ({
  id: "s1",
  opportunity_id: "o1",
  status: "Applied",
  notes: null,
  deadline: null,
  reminder_date: null,
  applied_on: null,
  contact_name: null,
  contact_email: null,
  role_title: null,
  created_at: "2026-01-02T00:00:00Z",
  opportunities: { id: "o1", name: "Mercy Hospital", slug: "mercy", type: "hospital", location: "Austin, TX", website: null },
  ...over,
});
const custom = (over: Partial<CustomInput> = {}): CustomInput => ({
  id: "c1",
  organization_name: "Dr. Lee Family Clinic",
  role_title: null,
  location: null,
  website: null,
  status: "Saved",
  applied_on: null,
  deadline: null,
  follow_up_on: null,
  contact_name: null,
  contact_email: null,
  hours: 12,
  notes: null,
  created_at: "2026-01-03T00:00:00Z",
  ...over,
});

describe("mergeRows", () => {
  it("unifies both sources, newest first, with hours", () => {
    const rows = mergeRows([saved()], [custom()], { o1: 40 });
    expect(rows.map((r) => r.key)).toEqual(["custom:c1", "clinicalhours:s1"]);
    expect(rows[1]).toMatchObject({ kind: "clinicalhours", slug: "mercy", hours: 40, followUp: null });
    expect(rows[0]).toMatchObject({ kind: "custom", hours: 12, name: "Dr. Lee Family Clinic" });
  });
  it("handles array-shaped joins, missing joins and unknown statuses", () => {
    const rows = mergeRows(
      [
        saved({ opportunities: [{ id: "o1", name: "A", type: null, location: null, website: null }], status: "weird" }),
        saved({ id: "s2", opportunities: null, status: null, created_at: "2026-01-01T00:00:00Z" }),
      ],
      [],
    );
    expect(rows[0].name).toBe("A");
    expect(rows[0].status).toBe("Saved");
    expect(rows[1].name).toBe("Unknown site");
    expect(rows[0].hours).toBe(0);
  });
  it("normalizes status case", () => {
    expect(normalizeStatus("interview")).toBe("Interview");
    expect(normalizeStatus(undefined)).toBe("Saved");
  });
});

describe("sortRows", () => {
  const rows = mergeRows(
    [saved({ id: "a", deadline: "2026-03-01" }), saved({ id: "b", deadline: null }), saved({ id: "c", deadline: "2026-02-01" })],
    [],
  );
  it("sorts dates asc/desc and always puts empties last", () => {
    expect(sortRows(rows, "deadline", "asc").map((r) => r.id)).toEqual(["c", "a", "b"]);
    expect(sortRows(rows, "deadline", "desc").map((r) => r.id)).toEqual(["a", "c", "b"]);
  });
  it("sorts status by pipeline order and hours numerically", () => {
    const m = mergeRows([saved({ id: "x", status: "Rejected" }), saved({ id: "y", status: "Saved" })], [custom({ hours: 100 })], { o1: 9 });
    expect(sortRows(m, "status", "asc").map((r) => r.status)).toEqual(["Saved", "Saved", "Rejected"]);
    expect(sortRows(m, "hours", "desc")[0].hours).toBe(100);
  });
  it("does not mutate input", () => {
    const copy = [...rows];
    sortRows(rows, "site", "asc");
    expect(rows).toEqual(copy);
  });
});

describe("filterRows", () => {
  const rows = mergeRows(
    [saved({ status: "Applied", notes: "met Dr. Patel" })],
    [custom({ status: "Interview", role_title: "Scribe" })],
  );
  it("filters by status and search", () => {
    expect(filterRows(rows, { status: "Applied" })).toHaveLength(1);
    expect(filterRows(rows, { status: "all" })).toHaveLength(2);
    expect(filterRows(rows, { query: "patel" })).toHaveLength(1);
    expect(filterRows(rows, { query: "scribe", status: "Applied" })).toHaveLength(0);
  });
});

describe("isOverdue", () => {
  it("flags past follow-ups on open rows only", () => {
    expect(isOverdue({ followUp: "2026-01-01", status: "Applied" }, "2026-02-01")).toBe(true);
    expect(isOverdue({ followUp: "2026-02-01", status: "Applied" }, "2026-02-01")).toBe(false);
    expect(isOverdue({ followUp: "2026-01-01", status: "Rejected" }, "2026-02-01")).toBe(false);
    expect(isOverdue({ followUp: null, status: "Applied" }, "2026-02-01")).toBe(false);
  });
});

describe("summaries", () => {
  const rows = mergeRows(
    [saved({ id: "a", deadline: "2026-03-01", reminder_date: "2026-02-10" }), saved({ id: "b", status: "Rejected", deadline: "2026-02-05" })],
    [custom({ deadline: "2026-02-20" })],
  );
  it("counts statuses", () => {
    expect(countByStatus(rows)).toMatchObject({ Applied: 1, Rejected: 1, Saved: 1, Interview: 0 });
  });
  it("breaks down every status with the tracker's own words", () => {
    expect(statusBreakdown(rows).map((x) => x.status)).toEqual(["Saved", "Applied", "Rejected"]);
    expect(statusBreakdownText(rows)).toBe("1 Saved · 1 Applied · 1 Rejected");
    expect(statusBreakdown(rows).reduce((n, x) => n + x.count, 0)).toBe(rows.length);
    expect(statusBreakdownText([])).toBe("");
  });
  it("lists upcoming dates ignoring closed rows", () => {
    const u = upcomingDates(rows, 3);
    expect(u.map((x) => x.date)).toEqual(["2026-02-10", "2026-02-20", "2026-03-01"]);
  });
  it("finds the next future deadline", () => {
    expect(nextDeadline(rows, "2026-02-15")?.date).toBe("2026-02-20");
    expect(nextDeadline([], "2026-02-15")).toBeNull();
  });
});

describe("dateOnly / timestamptz follow-up", () => {
  it("trims timestamps to a date input value", () => {
    expect(dateOnly("2026-12-08T00:00:00+00:00")).toBe("2026-12-08");
    expect(dateOnly("2026-12-08")).toBe("2026-12-08");
    expect(dateOnly("")).toBeNull();
    expect(dateOnly(null)).toBeNull();
    expect(dateOnly("garbage")).toBeNull();
  });
  it("mergeRows exposes a saved row's timestamptz reminder as a plain date", () => {
    const [row] = mergeRows([saved({ reminder_date: "2026-12-08T00:00:00+00:00" })], []);
    expect(row.followUp).toBe("2026-12-08");
  });
});
