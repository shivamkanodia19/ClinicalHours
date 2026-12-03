import { describe, expect, it } from "vitest";
import type { TrackerRow } from "@/lib/tracker/rows";
import {
  dayDiff,
  checkedOnLabel,
  groupHoursByPlace,
  nearestOpenings,
  lastCheckedLabel,
  lastShift,
  mergeComingUp,
  nextUpcoming,
  planPlaceMerge,
  snoozeOneWeek,
  pickNearby,
  pickFirstName,
  pickSavedPlaces,
  splitCityState,
  type HourLogLike,
} from "./dashboardValue";

const row = (p: Partial<TrackerRow>): TrackerRow => ({
  key: `${p.kind ?? "clinicalhours"}:${p.id ?? "x"}`,
  id: "x",
  kind: "clinicalhours",
  opportunityId: "o1",
  slug: "s",
  name: "Place",
  type: null,
  location: null,
  website: null,
  role: "",
  status: "Saved",
  appliedOn: null,
  deadline: null,
  followUp: null,
  contactName: "",
  contactEmail: "",
  hours: 0,
  notes: "",
  createdAt: "2026-01-01",
  ...p,
});

describe("pickNearby", () => {
  it("keeps open statuses only, dedupes, caps at 3, preserves order", () => {
    const rows = [
      { slug: "a", application: { status: "closed" } },
      { slug: "b", application: { status: "accepting" } },
      { slug: "b", application: { status: "accepting" } },
      { slug: "c", application: { status: "unknown" } },
      { slug: "d", application: { status: "rolling" } },
      { slug: "e", application: { status: "opening_soon" } },
      { slug: "f", application: { status: "accepting" } },
    ];
    expect(pickNearby(rows).map((r) => r.slug)).toEqual(["b", "d", "e"]);
  });
  it("handles empty and missing application", () => {
    expect(pickNearby([])).toEqual([]);
    expect(pickNearby([{ slug: "a" }])).toEqual([]);
  });
});

describe("lastCheckedLabel", () => {
  it("speaks in plain words", () => {
    expect(lastCheckedLabel("2026-12-01", "2026-12-01")).toBe("Checked today");
    expect(lastCheckedLabel("2026-11-30", "2026-12-01")).toBe("Checked yesterday");
    expect(lastCheckedLabel("2026-11-28", "2026-12-01")).toBe("Checked 3 days ago");
    expect(lastCheckedLabel("2026-11-10", "2026-12-01")).toBe("Checked 3 weeks ago");
    expect(lastCheckedLabel("2026-08-01", "2026-12-01", true)).toBe("Checked 4 months ago, may be out of date");
  });
  it("is null without a date", () => {
    expect(lastCheckedLabel(null, "2026-12-01")).toBeNull();
    expect(lastCheckedLabel("nope", "2026-12-01")).toBeNull();
  });
});

describe("splitCityState", () => {
  it("splits on the last comma", () => {
    expect(splitCityState("Boston, Massachusetts")).toEqual({ city: "Boston", state: "Massachusetts" });
    expect(splitCityState("Boston")).toBeNull();
  });
});

describe("pickSavedPlaces", () => {
  it("drops custom and closed rows, puts accepted first, caps at 3", () => {
    const rows = [
      row({ id: "1", status: "Saved" }),
      row({ id: "2", kind: "custom", opportunityId: null }),
      row({ id: "3", status: "Archived" }),
      row({ id: "4", status: "Accepted" }),
      row({ id: "5", status: "Applied" }),
      row({ id: "6", status: "Saved" }),
    ];
    expect(pickSavedPlaces(rows).map((r) => r.id)).toEqual(["4", "1", "5"]);
  });
});

describe("nextUpcoming (a follow-up moved past the two-week window is still the next thing)", () => {
  const today = "2026-12-01";
  it("finds a follow-up beyond the window that mergeComingUp leaves out", () => {
    const rows = [row({ id: "a", name: "Mercy Hospital", followUp: "2026-12-18" })];
    expect(mergeComingUp(rows, today)).toEqual([]);
    expect(nextUpcoming(rows, today)).toEqual({ date: "2026-12-18", name: "Mercy Hospital", rowKey: "clinicalhours:a" });
  });
  it("picks the earliest of several, ignores overdue and finished rows, and is null with nothing", () => {
    const rows = [
      row({ id: "a", name: "Later", followUp: "2027-01-20" }),
      row({ id: "b", name: "Sooner", deadline: "2026-12-30" }),
      row({ id: "c", name: "Overdue", followUp: "2026-11-01" }),
      row({ id: "d", name: "Done", followUp: "2026-12-16", status: "Archived" }),
    ];
    expect(nextUpcoming(rows, today)?.name).toBe("Sooner");
    expect(nextUpcoming([row({ id: "e", followUp: "2026-11-01" })], today)).toBeNull();
    expect(nextUpcoming([], today)).toBeNull();
  });
});

describe("mergeComingUp", () => {
  const today = "2026-12-01";
  it("merges own-clinic and saved-site dates, soonest first, naming the place", () => {
    const rows = [
      row({ id: "a", name: "Saved Hosp", followUp: "2026-12-05" }),
      row({ id: "b", kind: "custom", opportunityId: null, name: "My Clinic", followUp: "2026-12-02" }),
      row({ id: "c", name: "Deadline Hosp", deadline: "2026-12-20" }),
    ];
    const out = mergeComingUp(rows, today);
    expect(out.map((i) => [i.name, i.label, i.own])).toEqual([
      ["My Clinic", "Follow up tomorrow", true],
      ["Saved Hosp", "Follow up in 4 days", false],
      ["Deadline Hosp", "Due in 19 days", false],
    ]);
    expect(out[0].date).toBe("2026-12-02");
  });
  it("lists overdue first, most overdue first, with plain labels", () => {
    const rows = [
      row({ id: "a", name: "Soon", followUp: "2026-12-02" }),
      row({ id: "b", name: "Late", followUp: "2026-11-29" }),
      row({ id: "c", name: "Later", deadline: "2026-11-30" }),
    ];
    const out = mergeComingUp(rows, today);
    expect(out.map((i) => [i.name, i.label, i.overdue])).toEqual([
      ["Late", "Overdue by 2 days", true],
      ["Later", "Overdue by 1 day", true],
      ["Soon", "Follow up tomorrow", false],
    ]);
    expect(out[0].rowKey).toBe("clinicalhours:b");
  });
  it("snoozes a week from today when overdue, from the date when upcoming", () => {
    expect(snoozeOneWeek("2026-11-20", today)).toBe("2026-12-08");
    expect(snoozeOneWeek("2026-12-05", today)).toBe("2026-12-12");
  });
  it("skips far-off and finished rows", () => {
    const rows = [
      row({ id: "b", followUp: "2026-12-30" }),
      row({ id: "c", followUp: "2026-12-03", status: "Archived" }),
      row({ id: "d", deadline: "2027-02-01" }),
    ];
    expect(mergeComingUp(rows, today)).toEqual([]);
  });
  it("caps the list", () => {
    const rows = Array.from({ length: 6 }, (_, i) => row({ id: String(i), name: `P${i}`, followUp: "2026-12-03" }));
    expect(mergeComingUp(rows, today, 4)).toHaveLength(4);
  });
});

describe("groupHoursByPlace", () => {
  const log = (o: Partial<HourLogLike>): HourLogLike => ({
    organization_id: null,
    organization: "A",
    activity_type: "clinical_volunteering",
    session_date: "2026-10-01",
    hours: 2,
    ...o,
  });
  it("totals sessions, hours and date range per place, biggest first", () => {
    const out = groupHoursByPlace([
      log({ organization: "Clinic", hours: 1.5, session_date: "2026-10-05" }),
      log({ organization: "clinic ", hours: 2.5, session_date: "2026-09-01" }),
      log({ organization_id: "o1", organization: "Hospital", hours: 10, session_date: "2026-11-01" }),
    ]);
    expect(out.map((p) => [p.name, p.hours, p.sessions, p.firstDate, p.lastDate])).toEqual([
      ["Hospital", 10, 1, "2026-11-01", "2026-11-01"],
      ["Clinic", 4, 2, "2026-09-01", "2026-10-05"],
    ]);
  });
  it("groups a saved site by id even when names differ", () => {
    const out = groupHoursByPlace([
      log({ organization_id: "o1", organization: "St. Mary" }),
      log({ organization_id: "o1", organization: "Saint Mary" }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].sessions).toBe(2);
  });
  it("is empty for no logs", () => {
    expect(groupHoursByPlace([])).toEqual([]);
  });
});

describe("lastShift / dayDiff", () => {
  it("finds the newest session", () => {
    const a: HourLogLike = { organization_id: null, organization: "A", activity_type: "x", session_date: "2026-10-01", hours: 1 };
    const b = { ...a, organization: "B", session_date: "2026-11-01" };
    expect(lastShift([a, b])?.organization).toBe("B");
    expect(lastShift([])).toBeNull();
  });
  it("counts days across month ends", () => {
    expect(dayDiff("2026-11-30", "2026-12-02")).toBe(2);
  });
});

describe("groupHoursByPlace merges free text into a saved place", () => {
  it("adds a same-name free-text entry to the id-linked place", () => {
    const logs = [
      { organization_id: "o1", organization: "Shepherd Center", activity_type: "x", session_date: "2026-11-02", hours: 3 },
      { organization_id: null, organization: "shepherd center ", activity_type: "x", session_date: "2026-11-09", hours: 2 },
    ];
    const out = groupHoursByPlace(logs);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ hours: 5, sessions: 2 });
  });
});

describe("pickFirstName", () => {
  it("prefers the profile name, then Google metadata", () => {
    expect(pickFirstName("  Maria Lopez ", { full_name: "M. Other" })).toBe("Maria");
    expect(pickFirstName("", { full_name: "Sam Lee" })).toBe("Sam");
    expect(pickFirstName(null, { name: "Kai" })).toBe("Kai");
    expect(pickFirstName(undefined, {})).toBeUndefined();
  });
});

describe("nearestOpenings", () => {
  const origin = { lat: 33.4484, lng: -112.074 };
  const rows = [
    { slug: "far", distance_miles: 8, application: { status: "rolling" } },
    { slug: "near", distance_miles: 1, application: { status: "rolling" } },
    { slug: "nocoords", distance_miles: 0.5, application: { status: "rolling" } },
  ];
  const coords = new Map([
    ["far", { lat: 33.65, lng: -112.12 }],
    ["near", { lat: 33.45, lng: -112.07 }],
  ]);
  it("orders by distance from the explore origin and measures with haversine", () => {
    const r = nearestOpenings(rows, coords, origin, 3);
    expect(r.map((x) => x.slug)).toEqual(["near", "far", "nocoords"]);
    expect(r[0].miles).toBeLessThan(0.5);
    expect(r[2].miles).toBeNull();
  });
  it("keeps the directory order and distance when there is no origin", () => {
    const r = nearestOpenings(rows, coords, null, 2);
    expect(r.map((x) => [x.slug, x.miles])).toEqual([["far", 8], ["near", 1]]);
  });
});

describe("checkedOnLabel", () => {
  it("shows the real date, with the year only when it is not this year", () => {
    expect(checkedOnLabel("2026-12-01", "2026-12-01")).toBe("Checked Dec 1");
    expect(checkedOnLabel("2026-11-20", "2026-12-01")).toBe("Checked Nov 20");
    expect(checkedOnLabel("2025-08-02", "2026-12-01", true)).toBe("Checked Aug 2, 2025, may be out of date");
    expect(checkedOnLabel(null, "2026-12-01")).toBeNull();
  });
});

describe("pickSavedPlaces recency", () => {
  it("prefers places with hours, then the most recently active", () => {
    const rows = [
      row({ id: "a", createdAt: "2026-01-01", hours: 0 }),
      row({ id: "b", createdAt: "2026-02-01", hours: 0 }),
      row({ id: "c", createdAt: "2026-01-05", hours: 4.5 }),
      row({ id: "d", createdAt: "2026-03-01", hours: 0 }),
    ];
    expect(pickSavedPlaces(rows).map((r) => r.id)).toEqual(["c", "d", "b"]);
    expect(pickSavedPlaces(rows, Infinity)).toHaveLength(4);
  });
});

describe("planPlaceMerge", () => {
  const log = (o: Partial<HourLogLike & { id: string }>) => ({
    id: "1",
    organization_id: null,
    organization: "A",
    activity_type: "clinical_volunteering",
    session_date: "2026-10-01",
    hours: 2,
    ...o,
  });
  it("moves every source entry to the target's name and saved-place link", () => {
    const logs = [
      log({ id: "1", organization: "St Lukes" }),
      log({ id: "2", organization: "St. Luke's" }),
      log({ id: "3", organization: "Saint Lukes Hospital", organization_id: "opp1" }),
    ];
    const plan = planPlaceMerge(logs, "name:st lukes", "id:opp1");
    expect(plan).toEqual({ ids: ["1", "2"], name: "Saint Lukes Hospital", opportunityId: "opp1" });
  });
  it("returns null for the same place or an unknown key", () => {
    expect(planPlaceMerge([log({})], "name:a", "name:a")).toBeNull();
    expect(planPlaceMerge([log({})], "name:a", "name:zzz")).toBeNull();
  });
});
