/**
 * First touch: where a visitor first arrived from, recorded once per visitor (not per session).
 *
 * Why it exists: `tracking.ts` records landing path / referrer / utm per 30-minute session, so by the
 * time someone signs up (often in a later session, or after a Google OAuth round trip that reloads the
 * page) the entry page is gone. 94% of sign-ups had no entry page. This keeps the first arrival in
 * localStorage (sessionStorage as a fallback) with a timestamp, so it survives the OAuth redirect, and
 * sign-up code reads it back and stores it on the profile.
 *
 * Pure logic; storage and the current location are passed in so it is unit-testable.
 */

export const FIRST_TOUCH_KEY = "ch_first_touch_v1";
/** A first touch older than this is treated as stale: a visitor back after 90 days is a new arrival. */
export const FIRST_TOUCH_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export interface FirstTouch {
  v: 1;
  landing_path: string;
  referrer_host: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_term: string | null;
  utm_content: string | null;
  /** epoch ms the first touch was captured */
  captured_at: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface CaptureInput {
  pathname: string;
  search: string;
  referrer: string;
  /** current page host, to ignore self-referrals */
  host: string;
  now: number;
  /** true on the OAuth return trip: that page is not an arrival, so never record it as the entry page */
  oauthReturn?: boolean;
}

const IGNORED_REFERRER_HOSTS = [
  /(^|\.)clinicalhours\.org$/,
  /\.(vercel\.app|lovable\.app|lovableproject\.com|supabase\.co)$/,
  /^(localhost|127\.0\.0\.1|\[::1\])$/,
  /^accounts\.(google|youtube)\.com$/,
  /(^|\.)stripe\.com$/,
];

/** Paths that are tools for staff or auth plumbing, never an arrival worth attributing. */
const SKIP_PATH_RE = /^\/(hospital|admin|analytics|pending-approval)(\/|-|$)|^\/opportunities\/[^/]+\/admin(\/|$)|^\/auth\/google\/callback/;

export function cleanReferrerHost(referrer: string, host: string): string | null {
  if (!referrer) return null;
  try {
    const h = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    if (!h || h === host.toLowerCase().replace(/^www\./, "")) return null;
    if (IGNORED_REFERRER_HOSTS.some((re) => re.test(h))) return null;
    return h.slice(0, 255);
  } catch {
    return null;
  }
}

function param(params: URLSearchParams, key: string): string | null {
  const v = params.get(key);
  const t = v ? v.trim().toLowerCase().slice(0, 200) : "";
  return t || null;
}

/** Build the record for this arrival, or null when it should not be recorded. */
export function buildFirstTouch(i: CaptureInput): FirstTouch | null {
  if (i.oauthReturn) return null;
  const path = (i.pathname || "/").slice(0, 500);
  if (SKIP_PATH_RE.test(path)) return null;
  const params = new URLSearchParams(i.search || "");
  return {
    v: 1,
    landing_path: path,
    referrer_host: cleanReferrerHost(i.referrer, i.host),
    utm_source: param(params, "utm_source"),
    utm_medium: param(params, "utm_medium"),
    utm_campaign: param(params, "utm_campaign"),
    utm_term: param(params, "utm_term"),
    utm_content: param(params, "utm_content"),
    captured_at: i.now,
  };
}

export function parseFirstTouch(raw: string | null, now: number): FirstTouch | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<FirstTouch>;
    if (!p || p.v !== 1 || typeof p.landing_path !== "string" || typeof p.captured_at !== "number") return null;
    if (now - p.captured_at > FIRST_TOUCH_TTL_MS) return null;
    return {
      v: 1,
      landing_path: p.landing_path.slice(0, 500),
      referrer_host: typeof p.referrer_host === "string" ? p.referrer_host : null,
      utm_source: typeof p.utm_source === "string" ? p.utm_source : null,
      utm_medium: typeof p.utm_medium === "string" ? p.utm_medium : null,
      utm_campaign: typeof p.utm_campaign === "string" ? p.utm_campaign : null,
      utm_term: typeof p.utm_term === "string" ? p.utm_term : null,
      utm_content: typeof p.utm_content === "string" ? p.utm_content : null,
      captured_at: p.captured_at,
    };
  } catch {
    return null;
  }
}

function read(store: StorageLike | undefined, now: number): FirstTouch | null {
  try {
    return parseFirstTouch(store?.getItem(FIRST_TOUCH_KEY) ?? null, now);
  } catch {
    return null;
  }
}

/**
 * Record the first touch if the visitor has none yet. Returns the stored (or in-memory) record.
 * localStorage is primary; sessionStorage is the fallback when localStorage is blocked. Never throws.
 */
export function captureFirstTouch(
  input: CaptureInput,
  stores: { local?: StorageLike; session?: StorageLike },
): FirstTouch | null {
  const existing = read(stores.local, input.now) ?? read(stores.session, input.now);
  if (existing) return existing;
  const fresh = buildFirstTouch(input);
  if (!fresh) return null;
  const raw = JSON.stringify(fresh);
  let saved = false;
  try {
    stores.local?.setItem(FIRST_TOUCH_KEY, raw);
    saved = !!stores.local;
  } catch {
    /* blocked */
  }
  if (!saved) {
    try {
      stores.session?.setItem(FIRST_TOUCH_KEY, raw);
    } catch {
      /* blocked: the record only lives for this page load */
    }
  }
  return fresh;
}

export function readFirstTouch(now: number, stores: { local?: StorageLike; session?: StorageLike }): FirstTouch | null {
  return read(stores.local, now) ?? read(stores.session, now);
}

/** Flat metadata for `signup_completed`. Empty object when there is no first touch. */
export function firstTouchMetadata(ft: FirstTouch | null): Record<string, unknown> {
  if (!ft) return {};
  const out: Record<string, unknown> = { first_touch_at: new Date(ft.captured_at).toISOString(), landing_path: ft.landing_path };
  if (ft.referrer_host) out.referrer_host = ft.referrer_host;
  for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const) {
    if (ft[k]) out[k] = ft[k];
  }
  return out;
}

/** Value for profiles.signup_source (jsonb): utm_* plus when the first touch happened (path and host have their own columns). */
export function signupSourceJson(ft: FirstTouch): Record<string, string> {
  const out: Record<string, string> = { first_touch_at: new Date(ft.captured_at).toISOString() };
  for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const) {
    if (ft[k]) out[k] = ft[k] as string;
  }
  return out;
}
