import { describe, expect, it } from "vitest";
import { hoursBySite, matchSavedPlace, normalizeOrgName } from "./hoursMatching";

describe("matchSavedPlace", () => {
  const places = [
    { id: "a", name: "Shepherd Center" },
    { id: "b", name: "Houston Methodist" },
  ];
  it("links a typed name to the saved place", () => {
    expect(matchSavedPlace(" shepherd  center ", places)?.id).toBe("a");
  });
  it("returns null for new names and blanks", () => {
    expect(matchSavedPlace("Piedmont", places)).toBeNull();
    expect(matchSavedPlace("  ", places)).toBeNull();
  });
});

describe("normalizeOrgName", () => {
  it("ignores case, punctuation, ampersands and a leading 'the'", () => {
    expect(normalizeOrgName("  The Shepherd Center, Inc. ")).toBe("shepherd center inc");
    expect(normalizeOrgName("Mary & Joseph")).toBe("mary and joseph");
    expect(normalizeOrgName(null)).toBe("");
  });
});

describe("normalizeOrgName apostrophes and Saint", () => {
  it("treats St. Luke's, St Lukes and Saint Lukes as one name", () => {
    const a = normalizeOrgName("St. Luke's");
    expect(a).toBe("st lukes");
    expect(normalizeOrgName("St Lukes")).toBe(a);
    expect(normalizeOrgName("Saint Luke\u2019s")).toBe(a);
  });
});

describe("hoursBySite", () => {
  const sites = [
    { opportunityId: "a", names: ["Shepherd Center", "Shepherd Center"] },
    { opportunityId: "b", names: ["Houston Methodist", null] },
  ];
  it("counts id-linked entries", () => {
    expect(hoursBySite([{ opportunity_id: "a", custom_organization_name: null, hours: 3 }], sites)).toEqual({ a: 3 });
  });
  it("matches free-text entries by normalized name", () => {
    const out = hoursBySite(
      [
        { opportunity_id: null, custom_organization_name: "shepherd center", hours: 8 },
        { opportunity_id: "a", custom_organization_name: null, hours: 1.5 },
        { opportunity_id: null, custom_organization_name: "Houston  Methodist.", hours: "2" },
      ],
      sites,
    );
    expect(out).toEqual({ a: 9.5, b: 2 });
  });
  it("ignores unmatched names and never re-routes id-linked entries by name", () => {
    const out = hoursBySite(
      [
        { opportunity_id: null, custom_organization_name: "Somewhere else", hours: 4 },
        { opportunity_id: "zzz", custom_organization_name: "Shepherd Center", hours: 4 },
      ],
      sites,
    );
    expect(out).toEqual({ zzz: 4 });
  });
  it("does not match blank names", () => {
    expect(hoursBySite([{ opportunity_id: null, custom_organization_name: "", hours: 2 }], [{ opportunityId: "a", names: [""] }])).toEqual({});
  });
});

import { shouldOfferTrackerAdd } from "./hoursMatching";

describe("shouldOfferTrackerAdd", () => {
  it("offers for a new free-text organization", () => {
    expect(shouldOfferTrackerAdd("Denver Free Clinic", false, ["Mayo Clinic"])).toBe(true);
  });
  it("does not offer when blank, linked to a saved place, or already on the tracker", () => {
    expect(shouldOfferTrackerAdd("  ", false, [])).toBe(false);
    expect(shouldOfferTrackerAdd("Mayo Clinic", true, [])).toBe(false);
    expect(shouldOfferTrackerAdd("the denver free clinic", false, ["Denver Free Clinic"])).toBe(false);
  });
});

import { placeSuggestions } from "./hoursMatching";

describe("placeSuggestions (weekly shift Place field, round 6 Zoe)", () => {
  it("lists saved places, then own clinics, then places from past hours, once each", () => {
    const s = placeSuggestions(
      ["Mercy General"],
      ["Hope Clinic"],
      [
        { organization: "mercy general", date: "2026-11-01" },
        { organization: "Riverside Hospice", date: "2026-11-10" },
        { organization: "Unspecified place", date: "2026-11-11" },
        { organization: "All places", date: "2026-11-12" },
      ],
    );
    expect(s.names).toEqual(["Mercy General", "Hope Clinic", "Riverside Hospice"]);
    expect(s.label).toBe("Saved places");
  });
  it("with nothing saved, offers recent places from hours, newest first", () => {
    const s = placeSuggestions([], [], [
      { organization: "Old Clinic", date: "2026-01-05" },
      { organization: "New Clinic", date: "2026-11-20" },
      { organization: "Old Clinic", date: "2026-02-05" },
    ]);
    expect(s).toEqual({ names: ["New Clinic", "Old Clinic"], label: "Recent places" });
  });
  it("is empty for a student with no hours and no places", () => {
    expect(placeSuggestions([], [], []).names).toEqual([]);
  });
});
