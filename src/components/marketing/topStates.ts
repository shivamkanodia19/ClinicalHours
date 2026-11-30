/**
 * States with the most listings (live DB, Nov 2026: TX 702, CA 490, FL 292, IL 239, PA 237,
 * WI 237, NY 220, MI 202, AZ 185, OH 184, IN 179, VA 177). Ordered by listing count.
 * Slugs match /clinical-volunteering/:state (lowercase, hyphenated full name).
 */
export interface StateLink {
  name: string;
  abbr: string;
  slug: string;
}

const make = (name: string, abbr: string): StateLink => ({
  name,
  abbr,
  slug: name.toLowerCase().replace(/\s+/g, "-"),
});

export const TOP_STATES: StateLink[] = [
  make("Texas", "TX"),
  make("California", "CA"),
  make("Florida", "FL"),
  make("Illinois", "IL"),
  make("Pennsylvania", "PA"),
  make("Wisconsin", "WI"),
  make("New York", "NY"),
  make("Michigan", "MI"),
  make("Arizona", "AZ"),
  make("Ohio", "OH"),
  make("Indiana", "IN"),
  make("Virginia", "VA"),
];

export const stateHref = (s: StateLink) => `/clinical-volunteering/${s.slug}`;
