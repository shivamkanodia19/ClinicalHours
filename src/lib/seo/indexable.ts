/**
 * Which listing pages search engines may index. Almost every listing's description, hours and requirements come from
 * federal datasets or defaults, so a listing only earns an indexable page once it has something of its own: a confirmed
 * application status, or crawler-extracted requirements, volunteer contact email or direct application link (RPCs
 * seo_directory_statuses + seo_requirement_slugs, the latter widened in migration 20261223000100,
 * passed in as confirmedStatus), a student review, or requirements on the listing itself. The rest still render and pass links
 * (noindex, follow) and drop out of the sitemap. The set grows by itself as the crawler confirms more programs.
 *
 * The build writes the confirmed slugs to /seo-data/indexable-listings.json so the client applies the same rule.
 */
export const INDEXABLE_LISTINGS_PATH = "/seo-data/indexable-listings.json";

export function isIndexableListing(o: {
  confirmedStatus: boolean;
  reviewCount?: number | null;
  requirements?: readonly unknown[] | null;
}): boolean {
  return o.confirmedStatus || (o.reviewCount ?? 0) > 0 || (o.requirements ?? []).some(Boolean);
}

let confirmedPromise: Promise<Set<string> | null> | undefined;

/** Confirmed-status slugs from the build, fetched once per session. null = file missing or unreadable: index all. */
export function loadConfirmedListings(): Promise<Set<string> | null> {
  confirmedPromise ??= fetch(INDEXABLE_LISTINGS_PATH)
    .then((r) => (r.ok ? r.json() : null))
    .then((v: unknown) => (Array.isArray(v) ? new Set(v as string[]) : null))
    .catch(() => null);
  return confirmedPromise;
}
