/**
 * States with the most listings (live DB, 2026-12-03: CA 4,393, TX 2,549, FL 974, NY 942, PA 896, OH 841,
 * IL 838, GA 818, IN 677, MI 652, NC 640, LA 613). Ordered by listing count.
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
  make("California", "CA"),
  make("Texas", "TX"),
  make("Florida", "FL"),
  make("New York", "NY"),
  make("Pennsylvania", "PA"),
  make("Ohio", "OH"),
  make("Illinois", "IL"),
  make("Georgia", "GA"),
  make("Indiana", "IN"),
  make("Michigan", "MI"),
  make("North Carolina", "NC"),
  make("Louisiana", "LA"),
];

export const stateHref = (s: StateLink) => `/clinical-volunteering/${s.slug}`;
