import { trackFeature } from "@/lib/tracking";
import { rememberWallShown, wallAction, type WallSurface } from "@/lib/accountWall";

/**
 * Gate events: trackFeature("wall", "<event>.<surface>.<trigger>"). Surface and trigger live in the action name because the
 * admin Growth card reads get_product_usage, which groups by feature + action only (props are not returned).
 * "converted" is sent from trackSignupCompleted (tracking.ts) when a gate was shown earlier in the session.
 */
export type WallEntry = "search" | "internal" | "direct" | "other";

const SEARCH_HOSTS = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|brave|baidu|yandex)\./i;

/** Coarse entry path from the referrer: never the URL itself. */
export function entryKind(referrer: string, ownHost: string): WallEntry {
  if (!referrer) return "direct";
  try {
    const host = new URL(referrer).hostname;
    const own = ownHost.replace(/^www\./, "");
    if (host === ownHost || host === own || host.endsWith(`.${own}`)) return "internal";
    return SEARCH_HOSTS.test(`${host}.`) ? "search" : "other";
  } catch {
    return "other";
  }
}

export function trackWallShown(surface: WallSurface, trigger: string): void {
  if (typeof window === "undefined") return;
  rememberWallShown(surface, trigger);
  trackFeature("wall", wallAction("shown", surface, trigger), { surface, trigger, entry: entryKind(document.referrer, window.location.hostname) });
}

export function trackWallClick(kind: "google" | "email" | "signin", surface: WallSurface, trigger: string): void {
  trackFeature("wall", wallAction(kind, surface, trigger), { surface, trigger });
}
