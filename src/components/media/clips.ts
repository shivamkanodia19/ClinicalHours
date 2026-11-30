export interface ProductClip {
  /** Clip base name in /public/media. */
  name: string;
  /** Short tab label. */
  label: string;
  /** Route the recording shows (kept for reference; not rendered). */
  path: string;
  /** Accessible description of what the clip shows. */
  description: string;
}

/**
 * Real screen recordings of the product. dashboard-3 (contact page) and dashboard-4
 * (profile, shows a real account email) are intentionally excluded.
 */
export const PRODUCT_CLIPS: ProductClip[] = [
  {
    name: "dashboard-1",
    label: "Search",
    path: "opportunities",
    description: "Screen recording: searching clinical opportunities sorted by distance and adding one to the tracker.",
  },
  {
    name: "dashboard-2",
    label: "Map",
    path: "map",
    description: "Screen recording: browsing hospitals and clinics on the interactive opportunity map.",
  },
];
