import { describe, expect, it } from "vitest";
import { HOME_FAQS, HOME_STEPS, homeIntro } from "./homeCopy";
import { groupByState, openingsPreview, openSearchHref, previewStatus, shortDate, splitOpenings, type OpeningItem } from "./openings";

const item = (over: Partial<OpeningItem>): OpeningItem => ({
  slug: over.name ?? "a",
  name: "A Hospital",
  place: "Austin, TX",
  stateSlug: "texas",
  stateName: "Texas",
  status: "accepting",
  program: "general_volunteer",
  checked_on: "2027-01-01",
  ...over,
});

const names = (items: OpeningItem[]) => openingsPreview(items, "2027-01-02").map((i) => i.name);

describe("home page openings preview", () => {
  it("drops undated, past-deadline, past-opening and high-school rows", () => {
    expect(
      names([
        item({ name: "No check date", stateName: "Ohio", checked_on: undefined }),
        item({ name: "Deadline passed", stateName: "Iowa", closes_on: "2027-01-01" }),
        item({ name: "Opening passed", stateName: "Utah", status: "opening_soon", opens_on: "2027-01-01" }),
        item({ name: "No opening date", stateName: "Maine", status: "opening_soon" }),
        item({ name: "Teen", program: "teen_volunteer" }),
        item({ name: "Current", stateName: "Nevada", closes_on: "2027-01-02" }),
      ]),
    ).toEqual(["Current"]);
  });

  it("shows only accepting or opening soon, never rolling, closed or teen-only programs", () => {
    // The snapshot holds rolling programs too. Every row here is dated, current and in its own state.
    expect(
      names([
        item({ name: "Rolling", stateName: "California", status: "rolling" }),
        item({ name: "Rolling with dates", stateName: "Florida", status: "rolling", opens_on: "2027-02-01", closes_on: "2027-03-01" }),
        item({ name: "Closed", stateName: "New York", status: "closed" }),
        item({ name: "Teen accepting", stateName: "Ohio", program: "teen_volunteer" }),
        item({ name: "Teen opening", stateName: "Illinois", program: "teen_volunteer", status: "opening_soon", opens_on: "2027-01-03" }),
        item({ name: "Accepting" }),
        item({ name: "Opening soon", stateName: "Georgia", status: "opening_soon", opens_on: "2027-01-11" }),
      ]),
    ).toEqual(["Accepting", "Opening soon"]);
  });

  it("shows one place per state and puts the next opening last", () => {
    expect(
      names([
        item({ name: "B Clinic", stateName: "California" }),
        item({ name: "Z Hospital", stateName: "California" }),
        item({ name: "Texas Hospital" }),
        item({ name: "Florida Hospital", stateName: "Florida" }),
        item({ name: "New York Hospital", stateName: "New York" }),
        item({ name: "Ohio Hospital", stateName: "Ohio" }),
        item({ name: "Opens later", stateName: "Idaho", status: "opening_soon", opens_on: "2027-03-01" }),
        item({ name: "Opens first", status: "opening_soon", opens_on: "2027-01-11" }),
      ]),
    ).toEqual(["Z Hospital", "Florida Hospital", "New York Hospital", "Opens first"]);
  });

  it("words dates the same everywhere", () => {
    expect(shortDate("2027-01-11")).toBe("Jan 11");
    expect(previewStatus(item({ status: "opening_soon", opens_on: "2027-01-11" }))).toBe("Opens Jan 11");
    expect(previewStatus(item({}))).toBe("Accepting");
  });
});

describe("home page copy", () => {
  const all = [homeIntro("26,025"), ...HOME_STEPS.map((s) => s.body), ...HOME_FAQS.flatMap((f) => [f.q, f.a])].join(" ");

  it("never says every listing has a status", () => {
    expect(all).not.toMatch(/each one shows|every (listing|one) (shows|has)|live (volunteer )?status/i);
    expect(all).toMatch(/Most listings have no confirmed status/);
  });

  it("spells out application service names and uses no em dashes", () => {
    expect(all).toContain("AMCAS (for MD schools)");
    expect(all).toContain("CASPA (for PA schools)");
    expect(all).not.toContain("\u2014");
  });
});

const row = (status: string, program = "general_volunteer", stateName: string | null = "Texas") => ({ status, program, stateName });

describe("splitOpenings", () => {
  it("lists rolling programs and keeps high school programs apart", () => {
    const s = splitOpenings([
      row("accepting"), row("opening_soon"), row("rolling"), row("rolling", "student_volunteer"),
      row("accepting", "teen_volunteer"), row("rolling", "teen_volunteer"),
    ]);
    expect([s.accepting.length, s.soon.length, s.rolling.length, s.teen.length]).toEqual([1, 1, 2, 2]);
  });
});

describe("groupByState", () => {
  it("sorts states A to Z with unplaced last", () => {
    const groups = groupByState([row("rolling", "x", null), row("rolling"), row("rolling", "x", "Ohio"), row("rolling")]);
    expect(groups.map(([s, l]) => [s, l.length])).toEqual([["Ohio", 1], ["Texas", 2], ["Other", 1]]);
  });
});

describe("openSearchHref", () => {
  it("uses the filter that includes rolling", () => {
    expect(openSearchHref("TX")).toBe("/opportunities?open=1&state=TX");
    expect(openSearchHref("TX", "Fort Worth")).toBe("/opportunities?open=1&state=TX&q=Fort%20Worth");
  });
});
