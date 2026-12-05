import { describe, expect, it } from "vitest";
import {
  cityDescription,
  cityFaqs,
  cityIntro,
  cityTitle,
  stateDescription,
  stateIntro,
  stateTitle,
  statusCoverageSentence,
} from "./hubCopy";
import { hubStatusSummary, statusSentence, type ItemStatus } from "./hubStatus";
import { listingAbout, openNearby, openNearbyHeading, typeGuide, type OpenPlace } from "./listingCopy";
import type { HubItem } from "./aggregate";

const item = (over: Partial<HubItem> = {}): HubItem => ({
  slug: "a",
  name: "A Hospital",
  type: "hospital",
  city: "Lubbock",
  citySlug: "lubbock",
  hasWebsite: true,
  ...over,
});
const rolling: ItemStatus = { status: "rolling", program: "general_volunteer", checked_on: "2026-12-01" };

describe("hub titles, intros and descriptions", () => {
  it("adds real counts to titles", () => {
    expect(cityTitle("Danbury", "CT", 7)).toBe("Hospital & Clinical Volunteering in Danbury, CT: 7 Places");
    expect(cityTitle("Danbury", "CT")).toBe("Hospital & Clinical Volunteering in Danbury, CT");
    expect(stateTitle("Ohio", 839)).toBe("Clinical Volunteering & Clinical Hours in Ohio (839 places)");
  });

  it("says plainly when nothing in a place is confirmed", () => {
    const items = [item(), item({ slug: "b" })];
    expect(statusCoverageSentence(items)).toContain("has not confirmed the application status of any");
    expect(cityIntro("Lubbock", "Texas", items)).toContain("2 of them list a website");
    expect(cityDescription("Lubbock", "Texas", 2, items)).not.toContain("confirmed open");
  });

  it("reports confirmed counts from the items, not invented numbers", () => {
    const items = [item({ status: rolling }), item({ slug: "b", status: { ...rolling, status: "closed" } }), item({ slug: "c" })];
    expect(statusCoverageSentence(items)).toContain("confirmed for 2 of them (1 accepting");
    expect(cityDescription("Lubbock", "Texas", 3, items)).toContain("1 with a confirmed open volunteer application");
    expect(stateDescription({ name: "Texas", count: 3, cities: [] }, items)).toContain("1 with a confirmed open");
    expect(stateIntro({ name: "Texas", count: 3, byType: { hospital: 3 }, cities: [] }, items)).toContain("confirmed for 2 of them");
  });

  it("makes no unsourced timing or age claims in FAQs", () => {
    const text = cityFaqs("Lubbock", "Texas", [item()], []).map((f) => f.a).join(" ");
    expect(text).not.toMatch(/4 to 12 weeks|18 and older|16 and up/);
  });
});

describe("hubStatusSummary", () => {
  it("is null with no confirmed listing and describes open places otherwise", () => {
    expect(hubStatusSummary("Lubbock, TX", [item()], "2026-12-02")).toBeNull();
    const s = hubStatusSummary("Lubbock, TX", [item({ status: rolling })], "2026-12-02")!;
    expect(s.answer).toContain("no hospitals or clinics in Lubbock, TX accepting");
    expect(s.answer).toContain("1 more accept applications year-round");
    expect(s.rows[0].checked).toBe("December 1, 2026");
    expect(s.faqs).toHaveLength(3);
  });
});

describe("listing copy", () => {
  it("varies the how-it-works block by type", () => {
    const heads = ["hospital", "clinic", "hospice", "emt", "volunteer"].map((t) => typeGuide(t).heading);
    expect(new Set(heads).size).toBe(5); // "volunteer" uses the generic "site" copy
    expect(typeGuide("emt").heading).toBe("How volunteering usually works at an EMT program");
  });

  it("never claims a status it does not have", () => {
    const base = { name: "X Hospice", type: "hospice", placeLabel: "Evansville, IN", hasWebsite: false, hasPhone: false };
    expect(listingAbout(base)[1]).toContain("has not confirmed whether X Hospice is accepting");
    expect(listingAbout({ ...base, status: rolling })[1]).toBe(statusSentence("X Hospice", rolling));
    expect(listingAbout(base)[0]).toContain("no website or phone number on file");
  });

  const place = (over: Partial<OpenPlace>): OpenPlace => ({
    slug: "p",
    name: "P",
    type: "hospital",
    city: "Lubbock",
    citySlug: "lubbock",
    stateAbbr: "TX",
    stateName: "Texas",
    status: rolling,
    ...over,
  });

  it("prefers same-city open places, then same state, never itself or closed ones", () => {
    const places = [
      place({ slug: "self" }),
      place({ slug: "closed", status: { ...rolling, status: "closed" } }),
      place({ slug: "dallas", city: "Dallas", citySlug: "dallas" }),
      place({ slug: "ohio", stateAbbr: "OH", stateName: "Ohio", city: "Toledo", citySlug: "toledo" }),
    ];
    const state = openNearby(places, { slug: "self", citySlug: "lubbock", stateAbbr: "TX" })!;
    expect(state.scope).toBe("state");
    expect(state.places.map((p) => p.slug)).toEqual(["dallas"]);
    expect(openNearbyHeading(state)).toBe("Also accepting volunteers in Texas");
    const city = openNearby([...places, place({ slug: "lub2" })], { slug: "self", citySlug: "lubbock", stateAbbr: "TX" })!;
    expect(city.scope).toBe("city");
    expect(city.places.map((p) => p.slug)).toEqual(["lub2"]);
    expect(openNearby(places, { slug: "x", citySlug: null, stateAbbr: "WY" })).toBeNull();
  });
});

/**
 * Duplicate-content guard. Two listings with no confirmed status, in different cities and of different types, must not
 * read like the same page. Compares the words that the shared copy adds to a listing page (about + how-it-works).
 */
describe("duplicate-content guard", () => {
  const text = (f: Parameters<typeof listingAbout>[0]) =>
    [...listingAbout(f), typeGuide(f.type).heading, ...typeGuide(f.type).paragraphs].join(" ");
  const shingles = (t: string, n = 3) => {
    const w = t.toLowerCase().replace(/[^a-z0-9' ]/g, " ").split(/\s+/).filter(Boolean);
    return new Set(w.slice(0, w.length - n + 1).map((_, i) => w.slice(i, i + n).join(" ")));
  };
  const jaccard = (a: Set<string>, b: Set<string>) => {
    let both = 0;
    for (const x of a) if (b.has(x)) both++;
    return both / (a.size + b.size - both);
  };

  const hospital = { name: "Texas Specialty Hospital at Lubbock", type: "hospital", placeLabel: "Lubbock, TX", address: "4950 N Loop 289", hasWebsite: true, hasPhone: true };
  const hospice = { name: "Heritage Hospice Inc", type: "hospice", placeLabel: "Evansville, IN", address: null, hasWebsite: false, hasPhone: true };
  const clinic = { name: "Tampa Family Health Centers", type: "clinic", placeLabel: "Tampa, FL", address: "8213 W Waters Ave", hasWebsite: true, hasPhone: false };

  it("keeps different types and cities well apart", () => {
    for (const [a, b] of [
      [hospital, hospice],
      [hospital, clinic],
      [hospice, clinic],
    ] as const) {
      expect(jaccard(shingles(text(a)), shingles(text(b)))).toBeLessThan(0.2);
    }
  });

  it("gives every unknown-status listing at least 100 words of its own type copy", () => {
    for (const f of [hospital, hospice, clinic]) expect(text(f).split(/\s+/).length).toBeGreaterThan(100);
  });

  it("does not repeat the same text for the same type in a different city beyond the shared guide", () => {
    const a = listingAbout(hospital).join(" ");
    const b = listingAbout({ ...hospital, name: "Carilion Giles Memorial Hospital", placeLabel: "Pearisburg, VA", address: null }).join(" ");
    expect(jaccard(shingles(a), shingles(b))).toBeLessThan(0.6);
  });
});
