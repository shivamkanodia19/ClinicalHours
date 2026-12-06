import { describe, expect, it } from "vitest";
import { nationalDescription, NATIONAL_TITLE, topCities } from "./nationalHubCopy";

const state = (slug: string, abbr: string, cities: Array<[string, number]>) => ({
  abbr,
  slug,
  name: slug,
  count: 0,
  byType: {},
  cities: cities.map(([name, count]) => ({ name, slug: name.toLowerCase().replace(/\W+/g, "-"), count })),
});

describe("national hub copy", () => {
  it("keeps the title and description within search snippet limits", () => {
    expect(NATIONAL_TITLE.length).toBeLessThanOrEqual(60);
    expect(nationalDescription({ total: 26584 }).length).toBeLessThanOrEqual(160);
    expect(nationalDescription(null).length).toBeLessThanOrEqual(160);
  });
  it("links the largest cities that have a hub page", () => {
    const cities = topCities({ states: [state("texas", "TX", [["Houston", 292], ["Tiny", 2]]), state("arizona", "AZ", [["Phoenix", 159]])] }, 5);
    expect(cities.map((c) => c.path)).toEqual(["/clinical-volunteering/texas/houston", "/clinical-volunteering/arizona/phoenix"]);
  });
});
