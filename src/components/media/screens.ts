export interface ProductScreen {
  /** File base name in /public/media/screens. A `-1440` variant sits next to each full-size file. */
  name: string;
  /** Route the screenshot shows (kept for reference; not rendered). */
  path: string;
  /** Alt text: what the screenshot shows. */
  alt: string;
}

/** Native capture size: 1440x900 viewport at devicePixelRatio 2. */
export const SCREEN_WIDTH = 2880;
export const SCREEN_HEIGHT = 1800;

/**
 * Light-theme screenshots of the real app, captured at 1440x900 @2x.
 * Re-capture them when the pages they show change.
 */
export const PRODUCT_SCREENS = {
  search: {
    name: "opportunities-search",
    path: "/opportunities?q=Houston",
    alt: "Screenshot of the opportunities page searching Houston: a list of 92 hospitals and clinics next to a map of the Houston area with clustered pins.",
  },
  detail: {
    name: "opportunity-detail",
    path: "/opportunities/acuity-hospital-of-houston",
    alt: "Screenshot of a hospital listing: typical commitment, how to apply and openings at the top, then a details table, with Save place and Visit website buttons.",
  },
  hours: {
    name: "hour-tracker",
    path: "/hours",
    alt: "Screenshot of the hour tracker with sample entries: 39.5 total hours in a ring chart, sessions and places counts, hours by kind and a calendar of days logged.",
  },
} satisfies Record<string, ProductScreen>;
