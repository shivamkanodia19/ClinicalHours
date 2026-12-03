/**
 * Intent gate: the directory stays fully public and crawlable (search traffic is the acquisition channel). A free account is
 * asked for only for things that need one: saving, reminders and alerts, live checks, plus a gentle metered nudge. Application
 * links, contact details, every result page and every map card are open to everyone, people and AI assistants alike (owner
 * decision 2026-12-03: AI assistants and the students they send should get the full value). Nothing opens on page load and nothing hides content.
 *
 * KILL SWITCH: change the fallback below to "off" (one line), or set VITE_ACCOUNT_WALL=off at build time.
 * Signed-in students see the same thing in both modes.
 */
import { parseWallMode, type AccountWallMode } from "./accountWallMode";

export type { AccountWallMode };

export const ACCOUNT_WALL: AccountWallMode = parseWallMode(import.meta.env?.VITE_ACCOUNT_WALL, "intent");

export type WallSurface = "listing" | "search" | "map" | "other";

export function gateOn(mode: AccountWallMode = ACCOUNT_WALL): boolean {
  return mode === "intent";
}

/** A signed-out visitor is gated only when the switch is on and auth has finished resolving. */
export function gated(user: unknown, isReady: boolean, mode: AccountWallMode = ACCOUNT_WALL): boolean {
  return gateOn(mode) && isReady && !user;
}

export function surfaceOf(pathname: string): WallSurface {
  if (/^\/opportunities\/[^/]+/.test(pathname)) return "listing";
  if (pathname === "/opportunities" || pathname === "/explore") return "search";
  if (pathname === "/map") return "map";
  return "other";
}

/** "Create a free account to {action}" unless the caller wrote its own heading. */
export function gateHeading(action: string, heading?: string): string {
  return heading ?? `Create a free account to ${action}`;
}

export const GATE_BULLETS = ["Save places and come back to them", "We tell you when it opens", "Track every place and hour"];

export const triggerOf = (action: string) => action.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "other";

/** trackFeature("wall", wallAction("shown", "listing", "apply_link")) -> "shown.listing.apply_link". The admin card splits on ".". */
export const wallAction = (event: "shown" | "google" | "email" | "signin" | "converted", surface: string, trigger: string) =>
  `${event}.${surface}.${trigger}`;

type Store = Pick<Storage, "getItem" | "setItem">;
const sess = (): Store | null => {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
};

function readList(key: string, store: Store | null): string[] {
  try {
    const v = JSON.parse(store?.getItem(key) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function writeJson(key: string, value: unknown, store: Store | null): void {
  try {
    store?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked: the nudge just never shows */
  }
}

// ── Metered nudge: after 3 distinct listing pages in a session, then every 3 more ──────────────────────────────────────────
export const METER_EVERY = 3;
const SEEN_KEY = "ch_wall_listings";
const METER_LAST_KEY = "ch_wall_meter_last";

/** Counts a listing once per session; returns how many distinct listings have been opened. */
export function recordListingOpen(slug: string, store: Store | null = sess()): number {
  const seen = readList(SEEN_KEY, store);
  if (!seen.includes(slug)) {
    seen.push(slug);
    writeJson(SEEN_KEY, seen.slice(-200), store);
  }
  return seen.length;
}

export function meterDue(count: number, store: Store | null = sess()): boolean {
  let last = 0;
  try {
    last = Number(store?.getItem(METER_LAST_KEY) ?? 0) || 0;
  } catch {
    /* ignore */
  }
  return count >= METER_EVERY && count >= last + METER_EVERY;
}

export function markMeterShown(count: number, store: Store | null = sess()): void {
  writeJson(METER_LAST_KEY, count, store);
}

// ── Map: the first 3 place cards are free, the 4th asks for an account ─────────────────────────────────────────────────────
export const MAP_FREE_CARDS = 3;
const MAP_KEY = "ch_wall_map_cards";

/** True when this card may open. Re-opening a card already seen is always allowed. */
export function mapCardAllowed(id: string, store: Store | null = sess()): boolean {
  const seen = readList(MAP_KEY, store);
  if (seen.includes(id)) return true;
  if (seen.length >= MAP_FREE_CARDS) return false;
  seen.push(id);
  writeJson(MAP_KEY, seen, store);
  return true;
}

// ── Sticky sign-up bar dismissal ───────────────────────────────────────────────────────────────────────────────────────────
const BAR_KEY = "ch_wall_bar_dismissed";
export function stickyBarDismissed(store: Store | null = sess()): boolean {
  try {
    return store?.getItem(BAR_KEY) === "1";
  } catch {
    return false;
  }
}
export function dismissStickyBar(store: Store | null = sess()): void {
  try {
    store?.setItem(BAR_KEY, "1");
  } catch {
    /* ignore */
  }
}

// ── Session marker: a gate was shown, so a sign-up later in the session counts as "converted" ──────────────────────────────
const SHOWN_KEY = "ch_wall_shown";

export function rememberWallShown(surface: WallSurface, trigger: string, store?: Pick<Storage, "getItem" | "setItem">): void {
  try {
    const s = store ?? sessionStorage;
    if (!s.getItem(SHOWN_KEY)) s.setItem(SHOWN_KEY, JSON.stringify({ surface, trigger, at: Date.now() }));
  } catch {
    /* storage blocked: conversions just go uncounted */
  }
}

export function readWallShown(store?: Pick<Storage, "getItem">): { surface: WallSurface; trigger: string; at: number } | null {
  try {
    const raw = (store ?? sessionStorage).getItem(SHOWN_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { surface?: string; trigger?: string; at?: number };
    if (!v.surface || typeof v.at !== "number") return null;
    return { surface: v.surface as WallSurface, trigger: v.trigger ?? "other", at: v.at };
  } catch {
    return null;
  }
}

export function clearWallShown(store?: Pick<Storage, "removeItem">): void {
  try {
    (store ?? sessionStorage).removeItem(SHOWN_KEY);
  } catch {
    /* ignore */
  }
}
