/** Canonical site constants. Always build absolute URLs from SITE_URL (no www, no trailing slash). */
export const SITE_URL = "https://www.clinicalhours.org";
export const SITE_NAME = "ClinicalHours";
export const SITE_TAGLINE = "Find clinical volunteering, shadowing and clinical hours near you";
export const SITE_DESCRIPTION =
  "ClinicalHours is a free platform for pre-med, pre-PA and pre-nursing students to find clinical volunteering, shadowing and clinical-hour opportunities at hospitals, clinics, hospices and EMT programs, then track hours and export them for AMCAS, AACOMAS or CASPA.";
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.png`;
/** Where people can reach us. The support@ address has no inbox yet, so this is the one to show. */
export const SUPPORT_EMAIL = "clinicalhours.org@gmail.com";
/** Organization email in structured data; left on the public address. */
export const SCHEMA_EMAIL = "support@clinicalhours.org";
export const TWITTER_HANDLE: string | undefined = undefined;

/** Absolute canonical URL for a path ("/opportunities" → "https://www.clinicalhours.org/opportunities"). */
export function absoluteUrl(path = "/"): string {
  if (/^https?:\/\//i.test(path)) return path;
  const clean = path.startsWith("/") ? path : `/${path}`;
  // Strip query/hash and trailing slash (except root) for canonicals.
  const noQuery = clean.split(/[?#]/)[0];
  const normalized = noQuery.length > 1 ? noQuery.replace(/\/+$/, "") : noQuery;
  return `${SITE_URL}${normalized === "/" ? "/" : normalized}`;
}

/** Shown as "Last updated" on the home page FAQ. Bump it when the home copy or FAQ answers change. */
export const HOME_LAST_UPDATED = "January 2027";
