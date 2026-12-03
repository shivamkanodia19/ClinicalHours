/**
 * Student analytics client (v2).
 *
 * - anon_id: persistent per browser (localStorage), unchanged across login, so
 *   pre-signup browsing is stitched to the account server-side.
 * - session_key: per tab (sessionStorage), rotated after 30 minutes idle.
 * - First touch captured once per session: landing path, referrer host (own
 *   host / OAuth / Stripe round-trips ignored), utm_source/medium/campaign.
 * - Every event carries an event_id (idempotent ingest). Events are queued and
 *   sent in batches every 2s and on tab hide / pagehide via fetch keepalive.
 * - When signed in, the Supabase access token is sent as Authorization; the
 *   server derives user_id from it (a client-supplied user id is ignored).
 * - Nothing is sent from /hospital*, /admin*, /analytics* (internal tools).
 *
 * Event taxonomy, properties and call sites: docs/revamp/tracking.md
 */

import { supabase } from "@/integrations/supabase/client";
import { clearWallShown, readWallShown } from "@/lib/accountWall";
import { captureFirstTouch, firstTouchMetadata, readFirstTouch, type FirstTouch } from "@/lib/firstTouch";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type TrackingEventType =
  | "page_view"
  | "identify"
  | "login"
  | "logout"
  | "auth_viewed"
  | "signup_started"
  | "signup_completed"
  | "email_verified"
  | "profile_completed"
  | "guest_mode_entered"
  | "opportunity_viewed"
  | "opportunity_search"
  | "filter_changed"
  | "opportunity_saved"
  | "opportunity_unsaved"
  | "tracker_status_changed"
  | "outbound_apply_click"
  | "apply_started"
  | "apply_submitted"
  | "hours_logged"
  | "hours_edited"
  | "hours_deleted"
  | "premium_viewed"
  | "checkout_started"
  | "tool_used"
  | "client_error"
  | "web_vitals"
  // legacy names (still accepted by the server; prefer the helpers below)
  | "signup"
  | "button_click"
  | "guest_conversion"
  | "apply_link_clicked"
  | "profile_incomplete_bounce";

export interface TrackingMetadata {
  [key: string]: unknown;
}

export type OpportunityViewSource = "list" | "detail" | "dialog" | "map" | "search" | "dashboard" | "other";
export type AuthMethod = "email" | "google" | "hospital";
export type ToolName = "amcas" | "competencies" | "costs" | "quiz" | "map" | "secondaries" | "projects" | (string & {});

interface QueuedEvent {
  event_id: string;
  event_type: TrackingEventType;
  session_id: string;
  session_key: string;
  anon_id: string;
  page_url: string;
  referrer_url?: string;
  user_agent: string;
  screen_width?: number;
  screen_height?: number;
  timezone?: string;
  metadata: TrackingMetadata;
  client_ts: number;
  landing_path?: string;
  first_referrer_host?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
}

interface SessionState {
  id: string;
  last: number;
  landing_path?: string;
  first_referrer_host?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const ANON_KEY = "ch_anon_id";
const SESSION_KEY = "ch_session_v2";
/** Set (sessionStorage) before any Google OAuth redirect so the return trip on /auth emits signup_completed or login. */
export const OAUTH_PENDING_KEY = "ch_oauth_pending";
const IDENTIFIED_KEY = "ch_identified_user";
const LEGACY_DEVICE_KEYS = ["clinicalhours_tracking_session_id", "clinicalhours_guest_session_id"];

const SESSION_IDLE_MS = 30 * 60 * 1000;
const FLUSH_INTERVAL_MS = 2000;
const MAX_BATCH = 25;
const MAX_QUEUE = 200;
const PAGE_VIEW_SAME_PATH_MS = 2000;
const PAGE_VIEW_MAX_PER_MIN = 30;
const ERROR_SAMPLE_RATE = 0.25;
const ERROR_MAX_PER_PAGE = 5;
const VITALS_SAMPLE_RATE = 0.5;

const IGNORED_REFERRER_HOSTS = [
  /(^|\.)clinicalhours\.org$/,
  /\.(vercel\.app|lovable\.app|lovableproject\.com|supabase\.co)$/,
  /^(localhost|127\.0\.0\.1|\[::1\])$/,
  /^accounts\.(google|youtube)\.com$/,
  /(^|\.)stripe\.com$/,
];

const INTERNAL_PATH_RE = /^\/(hospital|admin|analytics|pending-approval)(\/|-|$)|^\/opportunities\/[^/]+\/admin(\/|$)/;

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let queue: Array<{ event: QueuedEvent; token: string | null }> = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;
let initialized = false;
let accessToken: string | null = null;
let currentUserId: string | null = null;
let memoryAnonId: string | null = null;
let memorySession: SessionState | null = null;
let referrerConsumed = false;
const pageViewTimes: number[] = [];
const lastPageViewByPath = new Map<string, number>();
let errorsThisPage = 0;
const errorSampled = Math.random() < ERROR_SAMPLE_RATE;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

function trackingEnabled(): boolean {
  if (!isBrowser()) return false;
  if (import.meta.env.DEV && import.meta.env.VITE_ENABLE_TRACKING !== "true") return false;
  return true;
}

function uuid(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeGet(storage: Storage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeSet(storage: Storage | undefined, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    /* storage blocked: keep in memory */
  }
}

function local(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function sessionStore(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

export function isInternalPath(pathname: string = isBrowser() ? window.location.pathname : ""): boolean {
  return INTERNAL_PATH_RE.test(pathname);
}

/** Persistent browser id. Reuses the legacy device id so history stays linked. */
export function getAnonId(): string {
  if (memoryAnonId) return memoryAnonId;
  let id = safeGet(local(), ANON_KEY);
  if (!id || !UUID_RE.test(id)) {
    id = LEGACY_DEVICE_KEYS.map((k) => safeGet(local(), k)).find((v): v is string => !!v && UUID_RE.test(v)) ?? uuid();
    safeSet(local(), ANON_KEY, id);
  }
  memoryAnonId = id.toLowerCase();
  return memoryAnonId;
}

function referrerHost(): string | undefined {
  if (referrerConsumed) return undefined; // only the first session of a page load has a real referrer
  referrerConsumed = true;
  try {
    if (!document.referrer) return undefined;
    const host = new URL(document.referrer).hostname.toLowerCase().replace(/^www\./, "");
    if (!host || host === window.location.hostname.replace(/^www\./, "")) return undefined;
    if (IGNORED_REFERRER_HOSTS.some((re) => re.test(host))) return undefined;
    return host;
  } catch {
    return undefined;
  }
}

function utm(params: URLSearchParams, key: string): string | undefined {
  const v = params.get(key);
  return v ? v.trim().toLowerCase().slice(0, 200) || undefined : undefined;
}

function readSession(): SessionState | null {
  if (memorySession) return memorySession;
  const raw = safeGet(sessionStore(), SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SessionState;
    if (parsed && typeof parsed.id === "string" && UUID_RE.test(parsed.id) && typeof parsed.last === "number") {
      memorySession = parsed;
      return parsed;
    }
  } catch {
    /* corrupt */
  }
  return null;
}

function writeSession(s: SessionState): void {
  memorySession = s;
  safeSet(sessionStore(), SESSION_KEY, JSON.stringify(s));
}

/** Current session, rotated after 30 minutes of inactivity. */
function touchSession(): SessionState {
  const now = Date.now();
  const existing = readSession();
  if (existing && now - existing.last < SESSION_IDLE_MS) {
    existing.last = now;
    writeSession(existing);
    return existing;
  }
  const params = new URLSearchParams(window.location.search);
  const fresh: SessionState = {
    id: uuid(),
    last: now,
    landing_path: window.location.pathname.slice(0, 500),
    first_referrer_host: referrerHost(),
    utm_source: utm(params, "utm_source"),
    utm_medium: utm(params, "utm_medium"),
    utm_campaign: utm(params, "utm_campaign"),
  };
  writeSession(fresh);
  return fresh;
}

/** Legacy export: returns the current session key. */
export function getTrackingSessionId(_isAuthenticated = false): string {
  if (!isBrowser()) return uuid();
  return touchSession().id;
}

/** Legacy export: no-op (anon_id now persists across login/logout by design). */
export function resetAuthTrackingSession(): void {
  try {
    sessionStore()?.removeItem(IDENTIFIED_KEY);
  } catch {
    /* ignore */
  }
}

function endpoint(): string | null {
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  return base ? `${base.replace(/\/$/, "")}/functions/v1/track` : null;
}

// ---------------------------------------------------------------------------
// Queue + transport
// ---------------------------------------------------------------------------

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flush(false);
  }, FLUSH_INTERVAL_MS);
}

async function send(events: QueuedEvent[], token: string | null, unloading: boolean): Promise<boolean> {
  const url = endpoint();
  if (!url) return true;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ v: 2, events }),
      keepalive: true,
      credentials: "omit",
    });
    // 4xx (bad payload / rate limited) will not succeed on retry.
    return res.ok || (res.status >= 400 && res.status < 500);
  } catch {
    if (unloading) return true;
    return false;
  }
}

/** Send everything queued. Called on a timer, on tab hide and on pagehide. */
export async function flush(unloading = false): Promise<void> {
  if (flushing && !unloading) return;
  if (!queue.length) return;
  flushing = true;
  try {
    while (queue.length) {
      const token = queue[0].token;
      const batch: QueuedEvent[] = [];
      while (queue.length && batch.length < MAX_BATCH && queue[0].token === token) {
        batch.push(queue.shift()!.event);
      }
      const ok = await send(batch, token, unloading);
      if (!ok) {
        // Network failure: put back once (event_id makes a retry idempotent) and stop.
        queue = [...batch.map((event) => ({ event, token })), ...queue].slice(-MAX_QUEUE);
        break;
      }
    }
  } finally {
    flushing = false;
    if (queue.length && !unloading) scheduleFlush();
  }
}

/** Query keys safe to record. Everything else (email, uid, token, code, name...) is dropped. */
const SAFE_QUERY_KEYS = new Set(["q", "state", "type", "city", "radius", "near", "page", "sort", "tab", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref"]);

function safePageUrl(): string {
  const params = new URLSearchParams(window.location.search);
  const kept = new URLSearchParams();
  params.forEach((v, k) => { if (SAFE_QUERY_KEYS.has(k.toLowerCase())) kept.set(k, v.slice(0, 200)); });
  const qs = kept.toString();
  return (window.location.pathname + (qs ? `?${qs}` : "")).slice(0, 2000);
}

function enqueue(eventType: TrackingEventType, metadata: TrackingMetadata = {}): void {
  if (!trackingEnabled()) {
    if (import.meta.env.DEV) console.debug("[tracking:dev]", eventType, metadata);
    return;
  }
  if (isInternalPath()) return;
  initTracking();

  const session = touchSession();
  const event: QueuedEvent = {
    event_id: uuid(),
    event_type: eventType,
    session_id: session.id,
    session_key: session.id,
    anon_id: getAnonId(),
    page_url: safePageUrl(),
    referrer_url: document.referrer ? document.referrer.split("?")[0].slice(0, 2000) : undefined,
    user_agent: navigator.userAgent,
    screen_width: window.screen?.width || window.innerWidth,
    screen_height: window.screen?.height || window.innerHeight,
    timezone: (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        return undefined;
      }
    })(),
    metadata: cleanMetadata(metadata),
    client_ts: Date.now(),
    landing_path: session.landing_path,
    first_referrer_host: session.first_referrer_host,
    utm_source: session.utm_source,
    utm_medium: session.utm_medium,
    utm_campaign: session.utm_campaign,
  };

  queue.push({ event, token: accessToken });
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
  if (queue.length >= MAX_BATCH) void flush(false);
  else scheduleFlush();
}

function cleanMetadata(md: TrackingMetadata): TrackingMetadata {
  const out: TrackingMetadata = {};
  for (const [k, v] of Object.entries(md ?? {})) {
    if (v === undefined || typeof v === "function") continue;
    out[k] = typeof v === "string" ? v.slice(0, 500) : v;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Init: auth token tracking, unload flush, error capture, web vitals
// ---------------------------------------------------------------------------

/** Idempotent. Called automatically on the first event; PageViewTracker also calls it. */
export function initTracking(): void {
  if (initialized || !isBrowser()) return;
  initialized = true;
  recordFirstTouch();

  try {
    supabase.auth.onAuthStateChange((_event, session) => {
      accessToken = session?.access_token ?? null;
      currentUserId = session?.user?.id ?? null;
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        accessToken = data.session.access_token;
        currentUserId = data.session.user.id;
      }
    });
  } catch {
    /* tracking must never break the app */
  }

  const onHide = () => {
    if (document.visibilityState === "hidden") void flush(true);
  };
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", () => void flush(true));

  if (trackingEnabled()) {
    installErrorTracking();
    void trackWebVitals();
  }
}

function installErrorTracking(): void {
  window.addEventListener("error", (e) => {
    trackClientError(e.error ?? e.message, { source: "window.onerror", filename: e.filename, line: e.lineno });
  });
  window.addEventListener("unhandledrejection", (e) => {
    trackClientError(e.reason, { source: "unhandledrejection" });
  });
}

// ---------------------------------------------------------------------------
// Core API (legacy-compatible)
// ---------------------------------------------------------------------------

/**
 * Generic event. `_userId` is ignored (identity comes from the auth token);
 * it stays in the signature so existing callers compile unchanged.
 */
export async function trackEvent(
  eventType: TrackingEventType,
  metadata?: TrackingMetadata,
  _userId?: string,
): Promise<void> {
  // Legacy shim: Auth.tsx used to send a fake page_view for guest mode.
  if (eventType === "page_view" && metadata?.action === "guest_mode_entered") {
    enqueue("guest_mode_entered", {});
    return;
  }
  if (eventType === "page_view") {
    trackPageView();
    return;
  }
  enqueue(eventType, metadata ?? {});
}

/**
 * One page_view per call, guarded against redirect-loop floods:
 * at most 1 per path per 2s and 30 per minute overall.
 */
export function trackPageView(_userId?: string, metadata?: TrackingMetadata): void {
  if (!isBrowser()) return;
  const path = window.location.pathname;
  if (isInternalPath(path)) return;
  const now = Date.now();

  const last = lastPageViewByPath.get(path);
  if (last !== undefined && now - last < PAGE_VIEW_SAME_PATH_MS) return;
  while (pageViewTimes.length && now - pageViewTimes[0] > 60_000) pageViewTimes.shift();
  if (pageViewTimes.length >= PAGE_VIEW_MAX_PER_MIN) return;

  lastPageViewByPath.set(path, now);
  pageViewTimes.push(now);
  errorsThisPage = 0;
  enqueue("page_view", { ...(metadata ?? {}), ...(window.location.search ? { has_query: true } : {}) });
}

/**
 * Mark the moment a browser becomes a known user (login/signup/session restore).
 * The server stitches earlier anon events through anon_id; this only records
 * the transition. Emits at most once per user per tab session.
 */
export function identify(userId: string | null | undefined): void {
  if (!isBrowser()) return;
  if (!userId) {
    currentUserId = null;
    return;
  }
  currentUserId = userId;
  if (!accessToken) {
    // Auth resolved before our own listener saw the session: fetch the token and
    // attach it to events queued in this page load so they are attributed.
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        const s = data.session;
        if (!s || s.user.id !== userId) return;
        accessToken = s.access_token;
        for (const q of queue) if (!q.token) q.token = s.access_token;
      })
      .catch(() => undefined);
  }
  if (safeGet(sessionStore(), IDENTIFIED_KEY) === userId) return;
  safeSet(sessionStore(), IDENTIFIED_KEY, userId);
  enqueue("identify", {});
}

/**
 * The visitor's first arrival (landing path, referrer host, utm_*), kept across sessions and the OAuth
 * redirect. Captured once on the first page load. See src/lib/firstTouch.ts.
 */
export function getFirstTouch(): FirstTouch | null {
  if (!isBrowser()) return null;
  return readFirstTouch(Date.now(), { local: local(), session: sessionStore() });
}

function recordFirstTouch(): void {
  try {
    captureFirstTouch(
      {
        pathname: window.location.pathname,
        search: window.location.search,
        referrer: document.referrer,
        host: window.location.hostname,
        now: Date.now(),
        // Returning from Google: the page is /auth, not an arrival (the original landing was stored before the redirect).
        oauthReturn: safeGet(sessionStore(), OAUTH_PENDING_KEY) !== null,
      },
      { local: local(), session: sessionStore() },
    );
  } catch {
    /* tracking must never break the app */
  }
}

/** For call sites that need it (e.g. to skip work for signed-out users). */
export function getTrackedUserId(): string | null {
  return currentUserId;
}

// ---------------------------------------------------------------------------
// Typed helpers (full taxonomy)
// ---------------------------------------------------------------------------

export function trackAuthViewed(props: { mode?: "signin" | "signup" | "reset"; from?: string } = {}): void {
  enqueue("auth_viewed", props);
}

export function trackSignupStarted(method: AuthMethod, props: TrackingMetadata = {}): void {
  enqueue("signup_started", { method, ...props });
}

export function trackSignupCompleted(method: AuthMethod, props: TrackingMetadata = {}): void {
  // Entry page / referrer / utm of the visitor's first touch, so a sign-up row carries its own source.
  enqueue("signup_completed", { method, ...firstTouchMetadata(getFirstTouch()), ...props });
  // A wall was shown earlier in this session (see accountWall.ts): this sign-up counts as converted, once.
  const wall = readWallShown();
  if (wall) {
    trackFeature("wall", `converted.${wall.surface}.${wall.trigger}`, { surface: wall.surface, trigger: wall.trigger, method });
    clearWallShown();
  }
}

/** Legacy: Auth.tsx calls trackSignup(userId, source). Emits signup_completed. */
export function trackSignup(_userId: string, source?: string): void {
  const method: AuthMethod = source === "google" ? "google" : source === "hospital" ? "hospital" : "email";
  trackSignupCompleted(method);
}

export function trackLogin(_userId: string, method?: string): void {
  enqueue("login", { method: method || "email" });
}

export function trackLogout(): void {
  enqueue("logout", {});
}

export function trackEmailVerified(props: TrackingMetadata = {}): void {
  enqueue("email_verified", props);
}

export function trackProfileCompleted(props: { fields_filled?: string[]; completeness?: number } = {}): void {
  enqueue("profile_completed", props);
}

export function trackGuestModeEntered(props: { from?: string } = {}): void {
  enqueue("guest_mode_entered", props);
}

/** Legacy: kept for compatibility; signup_completed + anon_id stitching replaces it. */
export function trackGuestConversion(_userId: string): void {
  enqueue("guest_conversion", { conversion_source: "signup" });
}

export function trackOpportunityViewed(
  opportunityId: string,
  propsOrUserId?: string | { source?: OpportunityViewSource; position?: number; slug?: string },
): void {
  const props = typeof propsOrUserId === "object" && propsOrUserId ? propsOrUserId : {};
  enqueue("opportunity_viewed", { opportunity_id: opportunityId, ...props });
}

export function trackOpportunitySearch(
  query: string,
  resultCount: number,
  propsOrUserId?: string | { filters?: Record<string, unknown>; source?: string },
): void {
  const q = (query ?? "").trim();
  if (q.length < 2) return;
  const props = typeof propsOrUserId === "object" && propsOrUserId ? propsOrUserId : {};
  const count = Number.isFinite(resultCount) ? Math.max(0, Math.floor(resultCount)) : undefined;
  enqueue("opportunity_search", {
    query: q.slice(0, 200),
    result_count: count,
    zero_results: count === 0,
    ...props,
  });
}

export function trackFilterChanged(filter: string, value: unknown, props: TrackingMetadata = {}): void {
  const v = Array.isArray(value) ? value.slice(0, 20) : typeof value === "string" ? value.slice(0, 200) : value;
  enqueue("filter_changed", { filter, value: v, ...props });
}

export function trackOpportunitySaved(
  opportunityId: string,
  propsOrUserId?: string | { source?: OpportunityViewSource },
): void {
  const props = typeof propsOrUserId === "object" && propsOrUserId ? propsOrUserId : {};
  enqueue("opportunity_saved", { opportunity_id: opportunityId, ...props });
}

export function trackOpportunityUnsaved(
  opportunityId: string,
  propsOrUserId?: string | { source?: OpportunityViewSource },
): void {
  const props = typeof propsOrUserId === "object" && propsOrUserId ? propsOrUserId : {};
  enqueue("opportunity_unsaved", { opportunity_id: opportunityId, ...props });
}

export function trackTrackerStatusChanged(opportunityId: string, status: string, props: TrackingMetadata = {}): void {
  enqueue("tracker_status_changed", { opportunity_id: opportunityId, status, ...props });
}

/** The core conversion: a student leaves to apply on the opportunity's own site. */
export function trackOutboundApplyClick(
  opportunityId: string,
  url: string | null | undefined,
  props: { source?: OpportunityViewSource; label?: string } = {},
): void {
  let destination_host: string | undefined;
  try {
    destination_host = url ? new URL(url).hostname.replace(/^www\./, "") : undefined;
  } catch {
    destination_host = undefined;
  }
  enqueue("outbound_apply_click", { opportunity_id: opportunityId, destination_host, ...props });
}

export function trackApplyStarted(positionId: string, props: TrackingMetadata = {}): void {
  enqueue("apply_started", { position_id: positionId, ...props });
}

export function trackApplySubmitted(positionId: string, props: TrackingMetadata = {}): void {
  enqueue("apply_submitted", { position_id: positionId, ...props });
}

/** Legacy: OpportunityDetail.tsx internal /apply link. Emits apply_started. */
export function trackApplyLinkClicked(positionId: string, _userId?: string): void {
  trackApplyStarted(positionId, { source: "detail" });
}

export function trackHoursLogged(props: {
  hours?: number | null;
  activity_type?: string | null;
  opportunity_id?: string | null;
  action?: "created" | "edited" | "deleted";
}): void {
  const { action = "created", ...rest } = props;
  const type: TrackingEventType = action === "edited" ? "hours_edited" : action === "deleted" ? "hours_deleted" : "hours_logged";
  enqueue(type, rest);
}

export function trackPremiumViewed(props: { source?: string } = {}): void {
  enqueue("premium_viewed", props);
}

export function trackCheckoutStarted(plan: string, props: TrackingMetadata = {}): void {
  enqueue("checkout_started", { plan, ...props });
}

export function trackToolUsed(tool: ToolName, action?: string, props: TrackingMetadata = {}): void {
  enqueue("tool_used", { tool, action, ...props });
}

/** Student product areas tracked through `tool_used` (accepted by the deployed `track` function). */
export type FeatureName =
  | "journal"
  | "tracker"
  | "profile"
  | "onboarding"
  | "application_kit"
  | "nearby"
  | "tour"
  | "goal"
  | "checklist"
  | "hours"
  | "reminder"
  | "map"
  | "school"
  | "dashboard"
  | "feedback"
  // Any new product area works without a code change here: the server accepts arbitrary feature/action strings in `tool_used`.
  | (string & {});

/**
 * Product action in a student feature, e.g. trackFeature("journal", "entry_created", { words: 120 }).
 * Sent as tool_used with { tool: feature, feature, action } so admin timelines can group by feature.
 * Never put free text a student wrote into props; counts, ids and enums only.
 */
export function trackFeature(feature: FeatureName, action: string, props: TrackingMetadata = {}): void {
  enqueue("tool_used", { tool: feature, feature, action, ...props });
}

/** Legacy helpers kept so existing imports compile. */
export function trackButtonClick(buttonName: string, _userId?: string): void {
  enqueue("button_click", { button_name: buttonName });
}

export function trackProfileIncompleteBounce(step: string, fromPage: string, _userId?: string): void {
  enqueue("profile_incomplete_bounce", { step, from_page: fromPage });
}

/** Legacy hook name; PageViewTracker is the supported way to record page views. */
export function usePageViewTracking(_userId?: string): void {
  trackPageView();
}

// ---------------------------------------------------------------------------
// Quality signals
// ---------------------------------------------------------------------------

const IGNORED_ERRORS = [
  /ResizeObserver loop/i,
  /^Script error\.?$/i,
  /chrome-extension:|moz-extension:|safari-extension:/i,
  /Non-Error promise rejection captured/i,
  /Load failed$/i, // Safari aborted fetch on navigation
  /AbortError/i,
];

/** Sampled (25% of page loads), max 5 per page, message/stack truncated. */
export function trackClientError(error: unknown, props: TrackingMetadata = {}): void {
  if (!errorSampled || errorsThisPage >= ERROR_MAX_PER_PAGE) return;
  const err = error instanceof Error ? error : null;
  const message = (err?.message ?? (typeof error === "string" ? error : "")).slice(0, 300);
  if (!message || IGNORED_ERRORS.some((re) => re.test(message) || re.test(String(props.filename ?? "")))) return;
  errorsThisPage++;
  enqueue("client_error", {
    message,
    name: err?.name,
    stack: err?.stack ? err.stack.split("\n").slice(0, 5).join("\n").slice(0, 800) : undefined,
    ...props,
    sample_rate: ERROR_SAMPLE_RATE,
  });
}

let vitalsInstalled = false;

/** LCP / CLS / INP / FCP / TTFB via web-vitals (dynamic import), 50% of page loads. */
export async function trackWebVitals(): Promise<void> {
  if (vitalsInstalled || !isBrowser() || Math.random() >= VITALS_SAMPLE_RATE) return;
  vitalsInstalled = true;
  try {
    const { onLCP, onCLS, onINP, onFCP, onTTFB } = await import("web-vitals");
    const report = (m: { name: string; value: number; rating?: string; navigationType?: string }) => {
      enqueue("web_vitals", {
        metric: m.name,
        value: Math.round(m.name === "CLS" ? m.value * 1000 : m.value) / (m.name === "CLS" ? 1000 : 1),
        rating: m.rating,
        navigation_type: m.navigationType,
        path: window.location.pathname,
        sample_rate: VITALS_SAMPLE_RATE,
      });
    };
    onLCP(report);
    onCLS(report);
    onINP(report);
    onFCP(report);
    onTTFB(report);
  } catch {
    /* web-vitals unavailable: skip silently */
  }
}
