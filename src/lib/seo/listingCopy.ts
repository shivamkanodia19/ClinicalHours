/**
 * Listing-page copy that is shared by the React page and the prerender, so users and crawlers read the same words.
 * Nothing here invents facts about one place: it states what the data holds (type, place, contact fields, confirmed
 * status and check date) and describes, in hedged terms, how programs of that type usually work.
 */
import { OPPORTUNITY_TYPE_LABEL } from "./jsonld";
import { statusSentence, type ItemStatus } from "./hubStatus";

export const OPEN_PLACES_PATH = "/seo-data/open-places.json";

/** A listing with a confirmed status of accepting, rolling or opening soon (the small file the build writes). */
export interface OpenPlace {
  slug: string;
  name: string;
  type: string;
  city: string | null;
  citySlug: string | null;
  stateAbbr: string | null;
  stateName: string | null;
  status: ItemStatus;
}

export interface TypeGuide {
  heading: string;
  paragraphs: string[];
}

const GUIDES: Record<string, { noun: string; paragraphs: string[] }> = {
  hospital: {
    noun: "hospital",
    paragraphs: [
      "Hospitals usually run volunteering through a volunteer services or guest relations office. Common roles are escorting patients and visitors, staffing an information desk, supporting a nursing unit and helping in the gift shop. How much patient contact a role involves differs by unit and by hospital.",
      "Hospitals post their openings and application windows on their own volunteer pages, and some run separate summer or teen programs. Age minimums, timelines and requirements are set by each hospital and change over time, so read the hospital's own volunteer page before you apply.",
    ],
  },
  clinic: {
    noun: "clinic",
    paragraphs: [
      "Clinics are often small, and many do not have a formal volunteer program. Free and community clinics tend to rely on volunteers for front desk work, patient intake, interpreting and health education, while some roles are clinical and need a license.",
      "The usual way in is to call or email the clinic and ask whether they take student volunteers. Ask what the role includes, so you know whether the hours will count as clinical experience for the schools you are applying to.",
    ],
  },
  hospice: {
    noun: "hospice",
    paragraphs: [
      "Hospice volunteer programs are usually run by a volunteer coordinator and begin with training. Common roles are companionship visits with patients, support for families and office help. Medicare-certified hospices are required by federal rules to use volunteers, so many keep active programs.",
      "Roles differ in how much direct patient contact they involve. If you plan to count the hours as clinical experience, ask the coordinator what the role includes before you start.",
    ],
  },
  emt: {
    noun: "EMT program",
    paragraphs: [
      "EMT programs are training courses rather than volunteer placements. Completing one qualifies you to apply for the national EMT certification and for EMT jobs, and paid EMT work is a common way to log patient care hours.",
      "Course length, cost and prerequisites are set by the school, so check the program's own page for current dates and requirements.",
    ],
  },
};

const GENERIC_GUIDE = {
  noun: "site",
  paragraphs: [
    "Sites like this vary a lot in how they take volunteers and students. Some have a formal program with an application and orientation, and others only respond to a call or email.",
    "Check the site's own website, or call and ask whether they take student volunteers and what the role involves, before you count on it for clinical hours.",
  ],
};

/** "How volunteering usually works at a hospice" block. Same words everywhere the listing is rendered. */
export function typeGuide(type: string): TypeGuide {
  const g = GUIDES[type] ?? GENERIC_GUIDE;
  const article = /^[aeiou]/i.test(g.noun) ? "an" : "a";
  return { heading: `How volunteering usually works at ${article} ${g.noun}`, paragraphs: g.paragraphs };
}

export interface ListingFacts {
  name: string;
  type: string;
  /** "Lubbock, TX" */
  placeLabel: string;
  address?: string | null;
  hasWebsite: boolean;
  hasPhone: boolean;
  status?: ItemStatus | null;
}

/** Plain paragraphs about this one listing, from the fields we hold. Used where no better description exists. */
export function listingAbout(f: ListingFacts): string[] {
  const typeLabel = (OPPORTUNITY_TYPE_LABEL[f.type] ?? "Clinical site").toLowerCase();
  const article = /^[aeiou]/i.test(typeLabel) ? "an" : "a";
  const contact = [f.hasWebsite ? "a website" : "", f.hasPhone ? "a phone number" : ""].filter(Boolean).join(" and ");
  const first = `${f.name} is ${article} ${typeLabel} in ${f.placeLabel}${f.address ? `, at ${f.address}` : ""}.${
    contact ? ` ClinicalHours has ${contact} on file for it.` : " ClinicalHours has no website or phone number on file for it yet."
  }`;
  const second = f.status
    ? statusSentence(f.name, f.status)
    : `ClinicalHours has not confirmed whether ${f.name} is accepting volunteer applications. Check its own website or call its volunteer office before you apply.`;
  return [first, second];
}

const OPEN_NOW = new Set(["accepting", "rolling"]);

export interface OpenNearby {
  scope: "city" | "state";
  /** Display name of the scope ("Lubbock" or "Texas"). */
  where: string;
  places: OpenPlace[];
}

/**
 * Other places near this listing whose volunteer program is confirmed open (accepting or rolling): same city first,
 * then same state. Null when there are none. The listing itself is never returned.
 */
export function openNearby(
  places: readonly OpenPlace[],
  self: { slug: string | null; citySlug: string | null; stateAbbr: string | null },
  max = 3,
): OpenNearby | null {
  const open = places.filter((p) => p.slug !== self.slug && OPEN_NOW.has(p.status.status));
  const rank = (p: OpenPlace) => (p.status.status === "accepting" ? 0 : 1);
  const pick = (list: OpenPlace[]) => [...list].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, max);
  if (self.stateAbbr && self.citySlug) {
    const inCity = open.filter((p) => p.stateAbbr === self.stateAbbr && p.citySlug === self.citySlug);
    if (inCity.length) return { scope: "city", where: inCity[0].city ?? "this city", places: pick(inCity) };
  }
  if (self.stateAbbr) {
    const inState = open.filter((p) => p.stateAbbr === self.stateAbbr);
    if (inState.length) return { scope: "state", where: inState[0].stateName ?? self.stateAbbr, places: pick(inState) };
  }
  return null;
}

/** Heading for the open-nearby block. */
export const openNearbyHeading = (o: OpenNearby) =>
  o.scope === "city" ? `Accepting volunteers in ${o.where}` : `Also accepting volunteers in ${o.where}`;
