import { describe, expect, it } from "vitest";
import {
  ANALYTICS_TZ,
  addDays,
  centralDayOf,
  centralStamp,
  centralWeekStart,
  diffDays,
  endOfCentralDay,
  startOfCentralDay,
} from "../centralTime";
import { fmtDate, fmtDateTime, fmtTime } from "../format";
import { signupsByWeek, weekStart } from "../growth";
import { overlapsRanges, resolveRange, toIsoDay } from "../timeRanges";

const iso = (d: Date) => d.toISOString();

describe("centralTime", () => {
  it("uses America/Chicago", () => expect(ANALYTICS_TZ).toBe("America/Chicago"));

  it("assigns 2026-12-02T01:30:00Z to Dec 1 Central (the 9 vs 7 bug)", () => {
    expect(centralDayOf(new Date("2026-12-02T01:30:00Z"))).toBe("2026-12-01");
    expect(centralDayOf(new Date("2026-12-02T05:59:59Z"))).toBe("2026-12-01");
    expect(centralDayOf(new Date("2026-12-02T06:00:00Z"))).toBe("2026-12-02");
  });

  it("finds Central midnight in standard time", () => {
    expect(iso(startOfCentralDay("2026-12-02"))).toBe("2026-12-02T06:00:00.000Z");
  });

  it("finds Central midnight in daylight time", () => {
    expect(iso(startOfCentralDay("2026-07-04"))).toBe("2026-07-04T05:00:00.000Z");
  });

  it("handles spring forward (2026-03-08): 23 hour day", () => {
    expect(iso(startOfCentralDay("2026-03-08"))).toBe("2026-03-08T06:00:00.000Z"); // CST
    expect(iso(startOfCentralDay("2026-03-09"))).toBe("2026-03-09T05:00:00.000Z"); // CDT
    expect(endOfCentralDay("2026-03-08").getTime() - startOfCentralDay("2026-03-08").getTime()).toBe(23 * 3_600_000);
    expect(centralDayOf(new Date("2026-03-08T07:59:59Z"))).toBe("2026-03-08"); // 01:59:59 CST
    expect(centralDayOf(new Date("2026-03-09T04:59:59Z"))).toBe("2026-03-08"); // 23:59:59 CDT
    expect(centralDayOf(new Date("2026-03-09T05:00:00Z"))).toBe("2026-03-09");
  });

  it("handles fall back (2026-11-01): 25 hour day", () => {
    expect(iso(startOfCentralDay("2026-11-01"))).toBe("2026-11-01T05:00:00.000Z"); // CDT
    expect(iso(startOfCentralDay("2026-11-02"))).toBe("2026-11-02T06:00:00.000Z"); // CST
    expect(endOfCentralDay("2026-11-01").getTime() - startOfCentralDay("2026-11-01").getTime()).toBe(25 * 3_600_000);
    expect(centralDayOf(new Date("2026-11-02T05:59:59Z"))).toBe("2026-11-01");
    expect(centralDayOf(new Date("2026-11-02T06:00:00Z"))).toBe("2026-11-02");
  });

  it("round-trips every day of 2026 (start of day belongs to that day, the instant before to the previous)", () => {
    let day = "2026-01-01";
    for (let i = 0; i < 365; i++) {
      const s = startOfCentralDay(day);
      expect(centralDayOf(s)).toBe(day);
      expect(centralDayOf(new Date(s.getTime() - 1))).toBe(addDays(day, -1));
      day = addDays(day, 1);
    }
  });

  it("does calendar arithmetic without a zone", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(diffDays("2026-11-01", "2026-11-03")).toBe(2);
  });

  it("starts weeks on Monday", () => {
    expect(centralWeekStart("2026-12-02")).toBe("2026-11-30"); // Wednesday
    expect(centralWeekStart("2026-11-30")).toBe("2026-11-30"); // Monday
    expect(centralWeekStart("2026-12-06")).toBe("2026-11-30"); // Sunday
    expect(weekStart("2026-12-07")).toBe("2026-12-07");
  });

  it("groups signups into Monday weeks", () => {
    const weeks = signupsByWeek([
      { day: "2026-11-29", google: 1, email: 0 },
      { day: "2026-11-30", google: 2, email: 1 },
      { day: "2026-12-02", google: 4, email: 3 },
    ]);
    expect(weeks).toEqual([
      { start: "2026-11-23", google: 1, email: 0, total: 1 },
      { start: "2026-11-30", google: 6, email: 4, total: 10 },
    ]);
  });
});

describe("range builders (half-open Central instants)", () => {
  // 2026-12-02 11:30 Central = 17:30Z
  const now = new Date("2026-12-02T17:30:00Z");

  it("today's Central day is Dec 2", () => expect(toIsoDay(now)).toBe("2026-12-02"));

  it("7D starts at Central midnight six days back and ends now", () => {
    const r = resolveRange({ preset: "7d" }, now);
    expect(iso(r.since)).toBe("2026-11-26T06:00:00.000Z");
    expect(r.until).toBe(now);
    expect(r.days).toBe(7);
    expect(r.granularity).toBe("day");
  });

  it("30D crossing the November DST change still starts at Central midnight", () => {
    const r = resolveRange({ preset: "30d" }, new Date("2026-11-10T18:00:00Z"));
    // 30 days ending Nov 10 begin Oct 12 (CDT, -5)
    expect(iso(r.since)).toBe("2026-10-12T05:00:00.000Z");
    const r2 = resolveRange({ preset: "7d" }, new Date("2026-11-03T18:00:00Z"));
    // Oct 28 (CDT)
    expect(iso(r2.since)).toBe("2026-10-28T05:00:00.000Z");
  });

  it("'just after Central midnight' is already the new day, 'just before' is still the old one", () => {
    expect(iso(resolveRange({ preset: "7d" }, new Date("2026-12-02T06:00:01Z")).since)).toBe("2026-11-26T06:00:00.000Z");
    expect(iso(resolveRange({ preset: "7d" }, new Date("2026-12-02T05:59:59Z")).since)).toBe("2026-11-25T06:00:00.000Z");
  });

  it("custom range is inclusive of both Central days, capped at now", () => {
    const r = resolveRange({ preset: "custom", from: "2026-11-01", to: "2026-11-01" }, now);
    expect(iso(r.since)).toBe("2026-11-01T05:00:00.000Z");
    expect(iso(r.until)).toBe("2026-11-02T06:00:00.000Z"); // 25h day, exclusive end
    expect(r.days).toBe(1);
    const open = resolveRange({ preset: "custom", from: "2026-12-01", to: "2026-12-02" }, now);
    expect(open.until).toEqual(now);
    expect(open.days).toBe(2);
  });

  it("invalid custom range falls back to 30 days", () => {
    expect(resolveRange({ preset: "custom", from: "2026-12-05", to: "2026-12-01" }, now).days).toBe(30);
  });

  it("data-gap overlap uses Central day edges", () => {
    const gap = [{ start: "2026-10-30", end: "2026-11-23" }];
    // a window that starts exactly at the Central midnight after the gap does not overlap
    expect(overlapsRanges(startOfCentralDay("2026-11-24"), now, gap)).toHaveLength(0);
    expect(overlapsRanges(startOfCentralDay("2026-11-23"), now, gap)).toHaveLength(1);
    // and one that ends exactly at the gap start does not either
    expect(overlapsRanges(startOfCentralDay("2026-10-01"), startOfCentralDay("2026-10-30"), gap)).toHaveLength(0);
  });
});

describe("formatters are Central regardless of the machine zone", () => {
  it("fmtDateTime", () => {
    expect(fmtDateTime("2026-12-02T01:30:00Z")).toBe("Dec 1, 2026, 7:30 PM");
    expect(fmtDateTime("2026-07-04T17:05:00Z")).toBe("Jul 4, 2026, 12:05 PM");
  });
  it("fmtDate shows the Central calendar day for timestamps and the plain day for date strings", () => {
    expect(fmtDate("2026-12-02T01:30:00Z")).toBe("Dec 1, 2026");
    expect(fmtDate("2026-12-02")).toBe("Dec 2, 2026");
    expect(fmtDate(null)).toBe("—");
  });
  it("fmtTime", () => expect(fmtTime("2026-12-02T01:30:00Z")).toBe("7:30 PM"));
  it("centralStamp for CSV", () => {
    expect(centralStamp("2026-12-02T01:30:00Z")).toBe("2026-12-01 19:30");
    expect(centralStamp("2026-12-14")).toBe("2026-12-14");
    expect(centralStamp(null)).toBe("");
  });
});
