import { OPEN_PLACES_PATH, type OpenPlace } from "./listingCopy";

let promise: Promise<OpenPlace[] | null> | undefined;

/** Listings with a confirmed status, from the build (a few hundred rows). null = file missing (local dev) or unreadable. */
export function loadOpenPlaces(): Promise<OpenPlace[] | null> {
  promise ??= fetch(OPEN_PLACES_PATH)
    .then((r) => (r.ok ? r.json() : null))
    .then((v: unknown) => (Array.isArray(v) ? (v as OpenPlace[]) : null))
    .catch(() => null);
  return promise;
}
