import { describe, expect, it } from "vitest";
import { buildCalendar, createCalendarHandler, fold, icsText } from "../src/calendar.js";
import type { Repo } from "../src/repo.js";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const hit = (slug: string, opens: string) => ({
  slug, name: `${slug}, Inc; North`, category: "hospital", tags: [], city: "Dallas", state: "TX",
  application: { status: "opening_soon", program: "summer_student", opens_on: opens, evidence: "Applications open March 1.", checked_on: "2026-11-30", confidence: "high", source: "facility_website" },
  links: {},
});
const repo = (over: Partial<Repo> = {}): Repo => ({
  search: async () => ({}),
  stats: async () => ({}),
  upcoming: async (a) => (a.offset === 0
    ? { results: [hit("alpha-hospital", "2027-03-01"), hit("beta-clinic", "2027-02-15")], total: 2, next_offset: null, as_of: "2026-12-01" }
    : { results: [], total: 2, next_offset: null }),
  getOpportunity: async (slug) => (slug === "alpha-hospital" ? { as_of: "2026-12-01", opportunity: { ...hit(slug, "2027-03-01"), programs: [
    { program: "summer_student", status: "opening_soon", opens_on: "2027-03-01", closes_on: "2027-04-15", evidence: "Apply March 1 to April 15.", checked_on: "2026-11-30", confidence: "high", source: "facility_website" },
    { program: "general_volunteer", status: "rolling", opens_on: null, closes_on: null },
  ] } } : null),
  ...over,
});
const get = (url: string, r = repo()) => createCalendarHandler({ repo: r, now: () => NOW })(new Request(url));

describe("calendar feed", () => {
  it("escapes text and folds long lines at 75 octets", () => {
    expect(icsText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
    const f = fold("DESCRIPTION:" + "é".repeat(80));
    for (const l of f.split("\r\n")) expect(Buffer.byteLength(l, "utf8")).toBeLessThanOrEqual(75);
    expect(f.split("\r\n").slice(1).every((l) => l.startsWith(" "))).toBe(true);
  });

  it("a state feed lists each opening as an all-day event with a reminder the day before", async () => {
    const res = await get("https://x/calendar.ics?state=tx");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/calendar/);
    expect(res.headers.get("cache-control")).toMatch(/s-maxage=21600/);
    const body = await res.text();
    expect(body).toMatch(/^BEGIN:VCALENDAR\r\n/);
    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(body).toContain("DTSTART;VALUE=DATE:20270301");
    expect(body).toContain("DTEND;VALUE=DATE:20270302");
    expect(body).toContain("TRIGGER:-P1D");
    expect(body).toContain("SUMMARY:Applications open: alpha-hospital\\, Inc\\; North");
    expect(body).toContain("X-WR-CALNAME:Clinical volunteering openings in TX (ClinicalHours)");
  });

  it("a facility feed has its opening and closing dates", async () => {
    const body = await (await get("https://x/calendar.ics?slug=alpha-hospital")).text();
    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(body).toContain("SUMMARY:Applications close: alpha-hospital");
    expect(body).toContain("DTSTART;VALUE=DATE:20270415");
    expect(body).toContain("TRIGGER:-P3D");
  });

  it("rejects bad input, unknown slugs and other methods", async () => {
    expect((await get("https://x/calendar.ics?state=Texas")).status).toBe(400);
    expect((await get("https://x/calendar.ics?slug=../etc")).status).toBe(400);
    expect((await get("https://x/calendar.ics?state=TX&slug=alpha-hospital")).status).toBe(400);
    expect((await get("https://x/calendar.ics?slug=nope-nope")).status).toBe(404);
    const post = await createCalendarHandler({ repo: repo(), now: () => NOW })(new Request("https://x/calendar.ics", { method: "POST" }));
    expect(post.status).toBe(405);
  });

  it("returns 503 when the directory is down", async () => {
    const res = await get("https://x/calendar.ics?state=TX", repo({ upcoming: async () => { throw new Error("down"); } }));
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("an empty calendar is still valid", () => {
    expect(buildCalendar("x", [], new Date(NOW))).toMatch(/BEGIN:VCALENDAR[\s\S]*END:VCALENDAR\r\n$/);
  });
});
