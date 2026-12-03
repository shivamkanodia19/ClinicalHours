import { describe, expect, it } from "vitest";
import { loggedPlacesLine, untrackedHoursPlaces } from "./untracked";

const log = (organization: string, hours: number, organization_id: string | null = null) => ({
  organization,
  organization_id,
  hours,
  activity_type: "",
  session_date: "2026-10-01",
});

describe("untrackedHoursPlaces (Owen: 1,048.5 hours and 'Nothing tracked yet')", () => {
  const logs = [log("Tampa General", 400), log("Moffitt", 300), log("Hope Clinic", 200), log("Bayfront", 100), log("Free Clinic", 48.5)];

  it("every place with hours counts when the tracker is empty", () => {
    const p = untrackedHoursPlaces(logs, []);
    expect(p).toHaveLength(5);
    expect(loggedPlacesLine(p.length)).toBe("You've logged hours at 5 places.");
    expect(loggedPlacesLine(1)).toBe("You've logged hours at 1 place.");
  });

  it("places already in the tracker (by name or id) are left out", () => {
    expect(untrackedHoursPlaces(logs, [{ name: "tampa general" }, { name: "Other", opportunityId: "x" }])).toHaveLength(4);
    expect(untrackedHoursPlaces([log("Saved Site", 5, "abc")], [{ name: "Different", opportunityId: "abc" }])).toHaveLength(0);
  });

  it("no hours, nothing to add", () => {
    expect(untrackedHoursPlaces([], [])).toEqual([]);
  });
});
