// Tracking ingest (analytics v2).
//
// Accepts BOTH payload shapes:
//   - legacy (old client): a single event object
//       { session_id, event_type, page_url, referrer_url?, user_agent?, screen_width?,
//         screen_height?, timezone?, user_id?, metadata? }
//   - v2 (src/lib/tracking.ts): { v: 2, events: [ ...up to 25 events ] } where each event
//       also carries event_id, anon_id, session_key, landing_path, first_referrer_host,
//       utm_source/medium/campaign, client_ts.
//
// Identity: user_id comes from the Authorization bearer JWT (auth.getUser). A body
// user_id is only honoured for legacy requests WITHOUT an Authorization header, and
// only while TRACK_ACCEPT_BODY_USER_ID != "false" (turn it off once the old client
// is gone).
//
// Classification done here: is_bot (UA + missing Origin/Referer), device/browser/os,
// country (edge geo headers; the IP is never stored), host, is_internal for
// non-production hosts and internal paths, source_channel. The DB trigger
// tracking_events_derive() adds internal-user/internal-device/dup flags and
// sessionizes legacy rows. See docs/revamp/tracking.md.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { validateOrigin, getCorsHeaders } from "../_shared/auth.ts";
import { isBotUserAgent } from "../_shared/botUa.ts";
import { BatchedLimit } from "../_shared/batchedLimit.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ACCEPT_BODY_USER_ID = (Deno.env.get("TRACK_ACCEPT_BODY_USER_ID") ?? "true") !== "false";

const MAX_BATCH = 25;
const MAX_METADATA_CHARS = 2000;
const RATE_WINDOW_SECONDS = 60;
const RATE_MAX_EVENTS = 120; // per session per minute (a real student is far below this)
// Counted in memory first; the shared database count hears of a session or an address only once it gets busy.
const sessionLimit = new BatchedLimit(RATE_WINDOW_SECONDS, RATE_MAX_EVENTS, 30);
const ipLimit = new BatchedLimit(RATE_WINDOW_SECONDS, RATE_MAX_EVENTS * 10, 120);

// Full taxonomy. Legacy names stay valid so the old client keeps working.
const VALID_EVENT_TYPES = new Set([
  // navigation / identity
  "page_view",
  "identify",
  "login",
  "logout",
  // signup funnel
  "auth_viewed",
  "signup_started",
  "signup_completed",
  "email_verified",
  "profile_completed",
  "guest_mode_entered",
  // discovery
  "opportunity_viewed",
  "opportunity_search",
  "filter_changed",
  // intent
  "opportunity_saved",
  "opportunity_unsaved",
  "tracker_status_changed",
  "outbound_apply_click",
  "apply_started",
  "apply_submitted",
  // hours tracker
  "hours_logged",
  "hours_edited",
  "hours_deleted",
  // premium / tools
  "premium_viewed",
  "checkout_started",
  "tool_used",
  // quality
  "client_error",
  "web_vitals",
  // legacy (old client)
  "signup",
  "button_click",
  "guest_conversion",
  "apply_link_clicked",
  "profile_incomplete_bounce",
]);

const PRODUCTION_HOSTS = new Set(["clinicalhours.org", "www.clinicalhours.org"]);

// Our own Vercel deployments (production alias + team previews). Allowed for CORS
// here only; their events are always marked internal.
const VERCEL_ORIGIN_RE = /^https:\/\/clinical-?hours[a-z0-9-]*\.vercel\.app$/i;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface IncomingEvent {
  event_id?: string;
  session_id?: string;
  session_key?: string;
  anon_id?: string;
  event_type?: string;
  page_url?: string;
  referrer_url?: string;
  user_agent?: string;
  screen_width?: number;
  screen_height?: number;
  timezone?: string;
  user_id?: string;
  metadata?: unknown;
  client_ts?: number | string;
  landing_path?: string;
  first_referrer_host?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
}

function isUUID(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function clean(str: unknown, max: number): string | null {
  if (typeof str !== "string") return null;
  // deno-lint-ignore no-control-regex
  // eslint-disable-next-line no-control-regex
  const s = str.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return s ? s.slice(0, max) : null;
}

function cleanLower(str: unknown, max: number): string | null {
  const s = clean(str, max);
  return s ? s.toLowerCase() : null;
}

function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

function cleanReferrerHost(host: string | null): string | null {
  if (!host) return null;
  const h = host.toLowerCase().replace(/^www\./, "");
  if (/(^|\.)clinicalhours\.org$/.test(h)) return null;
  if (/\.(vercel\.app|lovable\.app|lovableproject\.com|supabase\.co)$/.test(h)) return null;
  if (h === "localhost" || h === "127.0.0.1" || h === "[::1]") return null;
  if (h === "accounts.google.com" || h === "accounts.youtube.com") return null;
  if (/(^|\.)stripe\.com$/.test(h)) return null;
  return h.slice(0, 255);
}

function isInternalPath(path: string): boolean {
  return /^\/(hospital|admin|analytics|pending-approval)(\/|-|$)/.test(path) ||
    /^\/opportunities\/[^/]+\/admin(\/|$)/.test(path);
}

function pathOf(pageUrl: string): string {
  return pageUrl.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "").split("?")[0].split("#")[0];
}

function deviceType(ua: string | null, screenWidth: number | null, bot: boolean): string {
  if (bot) return "bot";
  const u = ua ?? "";
  if (/(ipad|tablet|kindle|silk\/|playbook)/i.test(u)) return "tablet";
  if (/android/i.test(u) && !/mobile/i.test(u)) return "tablet";
  if (/(mobi|iphone|ipod|android|windows phone|blackberry|opera mini)/i.test(u)) return "mobile";
  if (/macintosh/i.test(u) && screenWidth && screenWidth > 0 && screenWidth <= 1100) return "tablet";
  return "desktop";
}

function browserOf(ua: string | null): string | null {
  if (!ua) return null;
  if (/edg(e|a|ios)?\//i.test(ua)) return "Edge";
  if (/(opr\/|opera)/i.test(ua)) return "Opera";
  if (/samsungbrowser/i.test(ua)) return "Samsung Internet";
  if (/(crios|chrome\/|chromium)/i.test(ua)) return "Chrome";
  if (/(fxios|firefox\/)/i.test(ua)) return "Firefox";
  if (/safari/i.test(ua)) return "Safari";
  return "Other";
}

function osOf(ua: string | null): string | null {
  if (!ua) return null;
  if (/(iphone|ipad|ipod)/i.test(ua)) return "iOS";
  if (/android/i.test(ua)) return "Android";
  if (/windows/i.test(ua)) return "Windows";
  if (/cros/i.test(ua)) return "ChromeOS";
  if (/(mac os x|macintosh)/i.test(ua)) return "macOS";
  if (/linux/i.test(ua)) return "Linux";
  return "Other";
}

function aiAssistant(host: string | null, utmSource: string | null): string | null {
  const h = host ?? "";
  const s = utmSource ?? "";
  if (/(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$/.test(h) || /(chatgpt|openai)/.test(s)) return "chatgpt";
  if (/(^|\.)perplexity\.ai$/.test(h) || /perplexity/.test(s)) return "perplexity";
  if (/(^|\.)copilot\.(microsoft\.com|cloud\.microsoft)$/.test(h) || /^copilot\./.test(h) || /copilot/.test(s)) return "copilot";
  if (/(^|\.)(gemini|bard)\.google\.com$/.test(h) || /(gemini|bard)/.test(s)) return "gemini";
  if (/(^|\.)(claude\.ai|anthropic\.com)$/.test(h) || /(claude|anthropic)/.test(s)) return "claude";
  if (/(^|\.)(you\.com|phind\.com|poe\.com|meta\.ai|deepseek\.com|chat\.deepseek\.com|grok\.com|x\.ai|chat\.mistral\.ai)$/.test(h)) return "other_ai";
  return null;
}

// Mirrors public.analytics_classify_channel() in the v2 migration.
function classifyChannel(refHost: string | null, utmSource: string | null, utmMedium: string | null): string {
  const h = refHost ?? "";
  const s = utmSource ?? "";
  const m = utmMedium ?? "";
  // utm_medium=mcp is on every clinicalhours.org link the ClinicalHours MCP connector returns (utm_source = the calling app).
  if (aiAssistant(refHost, utmSource) || m === "mcp") return "ai_assistant";
  if (
    ["email", "e-mail", "newsletter"].includes(m) ||
    /(email|newsletter|mailchimp|sendgrid|resend|klaviyo)/.test(s) ||
    /(^|\.)(mail\.google\.com|outlook\.live\.com|outlook\.office\.com|outlook\.office365\.com|mail\.yahoo\.com|mail\.aol\.com)$/.test(h)
  ) return "email";
  if (
    ["social", "social-media", "social_media", "paid_social"].includes(m) ||
    /^(facebook|fb|instagram|ig|linkedin|twitter|x|tiktok|reddit|youtube|pinterest|snapchat|discord|threads)$/.test(s) ||
    /(^|\.)(facebook\.com|fb\.com|instagram\.com|linkedin\.com|lnkd\.in|t\.co|twitter\.com|x\.com|reddit\.com|tiktok\.com|youtube\.com|youtu\.be|pinterest\.com|snapchat\.com|discord\.com|threads\.net|quora\.com)$/.test(h)
  ) return "social";
  if (
    ["organic", "cpc", "ppc", "paid_search", "search"].includes(m) ||
    /^(google|bing|duckduckgo|yahoo|ecosia|brave)$/.test(s) ||
    /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.com|yahoo\.co\.[a-z]+|baidu\.com|yandex\.[a-z]+|ecosia\.org|search\.brave\.com|startpage\.com|aol\.com|qwant\.com)$/.test(h)
  ) return "organic_search";
  if (!refHost && !utmSource) return "direct";
  return "referral";
}

function utmFrom(pageUrl: string, key: string): string | null {
  const m = pageUrl.match(new RegExp(`[?&]${key}=([^&#]*)`));
  if (!m) return null;
  try {
    return cleanLower(decodeURIComponent(m[1].replace(/\+/g, " ")), 200);
  } catch {
    return cleanLower(m[1], 200);
  }
}

function sanitizeMetadata(md: unknown): Record<string, unknown> {
  if (!md || typeof md !== "object" || Array.isArray(md)) return {};
  try {
    const json = JSON.stringify(md);
    if (json.length > MAX_METADATA_CHARS) return { _dropped: "oversize", _size: json.length };
    return JSON.parse(json);
  } catch {
    return { _dropped: "unserializable" };
  }
}

function countryFrom(req: Request): string | null {
  const raw = req.headers.get("cf-ipcountry") ??
    req.headers.get("x-vercel-ip-country") ??
    req.headers.get("x-country-code") ??
    req.headers.get("x-geo-country");
  if (!raw) return null;
  const c = raw.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) && c !== "XX" && c !== "T1" ? c : null;
}

function corsFor(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = { ...getCorsHeaders(origin), Vary: "Origin" };
  if (origin && VERCEL_ORIGIN_RE.test(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function originAllowed(req: Request): { ok: boolean; source: string | null } {
  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");
  let source: string | null = origin;
  if (!source && referer) {
    try {
      source = new URL(referer).origin;
    } catch {
      source = null;
    }
  }
  if (source && VERCEL_ORIGIN_RE.test(source)) return { ok: true, source };
  return { ok: validateOrigin(req).valid, source };
}

// Small per-isolate cache so a batch every 2s doesn't hit GoTrue every time.
const tokenCache = new Map<string, { userId: string | null; exp: number }>();

async function userFromAuthHeader(
  admin: SupabaseClient,
  authHeader: string | null,
): Promise<{ present: boolean; userId: string | null }> {
  if (!authHeader || !/^Bearer\s+/i.test(authHeader)) return { present: false, userId: null };
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token || token.split(".").length !== 3) return { present: false, userId: null };

  // The anon/publishable key is also a JWT but carries no user.
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (!payload?.sub) return { present: false, userId: null };
  } catch {
    return { present: true, userId: null };
  }

  const now = Date.now();
  const cached = tokenCache.get(token);
  if (cached && cached.exp > now) return { present: true, userId: cached.userId };

  const { data, error } = await admin.auth.getUser(token);
  const userId = !error && data?.user?.id ? data.user.id : null;
  tokenCache.set(token, { userId, exp: now + 5 * 60 * 1000 });
  if (tokenCache.size > 2000) {
    for (const [k, v] of tokenCache) if (v.exp <= now) tokenCache.delete(k);
    if (tokenCache.size > 2000) tokenCache.clear();
  }
  return { present: true, userId };
}

const json = (body: unknown, status: number, cors: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...cors } });

// Counts in this isolate; a busy key is also counted in the database, which works across isolates.
// Fails open if the RPC errors.
async function underLimit(admin: SupabaseClient, limit: BatchedLimit, key: string, max: number, events: number): Promise<boolean> {
  const { allowed, report } = limit.add(key, events);
  if (!allowed) return false;
  if (report === 0) return true;
  const { data, error } = await admin.rpc("reserve_edge_rate_limit", {
    p_key: key,
    p_window_seconds: RATE_WINDOW_SECONDS,
    p_max: max,
    p_delta: report,
  });
  if (error || (data as { allowed?: boolean } | null)?.allowed !== false) return true;
  limit.block(key);
  return false;
}

const handler = async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin");
  const cors = corsFor(origin);

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405, cors);

  const originCheck = originAllowed(req);
  if (!originCheck.ok) return json({ success: false, error: "Invalid origin" }, 403, cors);

  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > 128 * 1024) return json({ success: false, error: "Payload too large" }, 413, cors);
    body = JSON.parse(text);
  } catch {
    return json({ success: false, error: "Invalid JSON body" }, 400, cors);
  }

  const isBatch = !!body && typeof body === "object" && Array.isArray((body as { events?: unknown }).events);
  const rawEvents: IncomingEvent[] = isBatch
    ? ((body as { events: IncomingEvent[] }).events ?? []).slice(0, MAX_BATCH)
    : [body as IncomingEvent];
  if (rawEvents.length === 0) return json({ success: true, accepted: 0 }, 200, cors);

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const auth = await userFromAuthHeader(admin, req.headers.get("authorization"));
    const country = countryFrom(req);
    const sourceHost = originCheck.source ? hostOf(originCheck.source) : null;
    const nonProdHost = !!sourceHost && !PRODUCTION_HOSTS.has(sourceHost) && !PRODUCTION_HOSTS.has(`www.${sourceHost}`);
    const missingOrigin = !originCheck.source;
    const headerUA = clean(req.headers.get("user-agent"), 500);

    const rows: Record<string, unknown>[] = [];
    let rejected = 0;

    for (const ev of rawEvents) {
      if (!ev || typeof ev !== "object") {
        rejected++;
        continue;
      }
      const sessionKey = isUUID(ev.session_key) ? ev.session_key.toLowerCase() : null;
      const sessionId = isUUID(ev.session_id) ? ev.session_id.toLowerCase() : sessionKey;
      const eventType = typeof ev.event_type === "string" ? ev.event_type : "";
      const pageUrl = scrubUrl(clean(ev.page_url, 2000));
      if (!sessionId || !VALID_EVENT_TYPES.has(eventType) || !pageUrl) {
        rejected++;
        continue;
      }

      const path = pathOf(pageUrl);
      const ua = clean(ev.user_agent, 500) ?? headerUA;
      const screenWidth = typeof ev.screen_width === "number" && ev.screen_width > 0 && ev.screen_width < 10000
        ? Math.floor(ev.screen_width)
        : null;
      const screenHeight = typeof ev.screen_height === "number" && ev.screen_height > 0 && ev.screen_height < 10000
        ? Math.floor(ev.screen_height)
        : null;
      const bot = missingOrigin || isBotUserAgent(ua);

      let userId: string | null = auth.userId;
      if (!auth.present && ACCEPT_BODY_USER_ID && !isBatch && isUUID(ev.user_id)) {
        userId = ev.user_id; // legacy client only
      }

      // First touch: v2 clients send it; legacy rows are sessionized by the DB trigger.
      let landingPath: string | null = null;
      let refHost: string | null = null;
      let utmSource: string | null = null;
      let utmMedium: string | null = null;
      let utmCampaign: string | null = null;
      let channel: string | null = null;
      if (sessionKey) {
        landingPath = clean(ev.landing_path, 500);
        refHost = cleanReferrerHost(cleanLower(ev.first_referrer_host, 255));
        utmSource = cleanLower(ev.utm_source, 200);
        utmMedium = cleanLower(ev.utm_medium, 200);
        utmCampaign = cleanLower(ev.utm_campaign, 200);
        channel = classifyChannel(refHost, utmSource, utmMedium);
      } else {
        utmSource = utmFrom(pageUrl, "utm_source");
        utmMedium = utmFrom(pageUrl, "utm_medium");
        utmCampaign = utmFrom(pageUrl, "utm_campaign");
      }

      let createdAt = new Date().toISOString();
      const ts = typeof ev.client_ts === "number" ? ev.client_ts : typeof ev.client_ts === "string" ? Date.parse(ev.client_ts) : NaN;
      // Trust the client clock only for queued events up to 10 minutes old.
      if (Number.isFinite(ts) && ts <= Date.now() + 5_000 && ts >= Date.now() - 10 * 60_000) {
        createdAt = new Date(Math.min(ts, Date.now())).toISOString();
      }

      rows.push({
        event_id: isUUID(ev.event_id) ? ev.event_id.toLowerCase() : null,
        session_id: sessionId,
        session_key: sessionKey,
        anon_id: isUUID(ev.anon_id) ? ev.anon_id.toLowerCase() : null,
        event_type: eventType,
        page_url: pageUrl,
        referrer_url: scrubUrl(clean(ev.referrer_url, 2000)),
        user_agent: ua,
        screen_width: screenWidth,
        screen_height: screenHeight,
        timezone: clean(ev.timezone, 100),
        user_id: userId,
        metadata: sanitizeMetadata(ev.metadata),
        is_bot: bot,
        is_internal: nonProdHost || isInternalPath(path),
        device_type: deviceType(ua, screenWidth, bot),
        browser: browserOf(ua),
        os: osOf(ua),
        country,
        host: sourceHost,
        landing_path: landingPath,
        first_referrer_host: refHost,
        utm_source: utmSource,
        utm_medium: utmMedium,
        utm_campaign: utmCampaign,
        source_channel: channel,
        created_at: createdAt,
      });
    }

    if (rows.length === 0) {
      return json({ success: false, error: "No valid events", rejected }, 400, cors);
    }

    // Bot traffic is not stored: on the free database it cost two writes per crawled page and helped overload it (2026-12-01).
    // Mixed batches keep their non-bot rows; only the bot rows are dropped.
    const botCount = rows.filter((r) => r.is_bot).length;
    if (botCount === rows.length) {
      return json({ success: true, accepted: 0, rejected, dropped_bot: rows.length }, 200, cors);
    }
    if (botCount > 0) {
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i].is_bot) rows.splice(i, 1);
    }

    // Two caps: one per session, and one on the network address (session ids are client-chosen, so rotating them
    // defeats the first). The second is generous: shared campus/hospital networks send many real students.
    const hops = (req.headers.get("x-forwarded-for") ?? "").split(",").map((h) => h.trim()).filter(Boolean);
    const ip = req.headers.get("cf-connecting-ip")?.trim() || hops[hops.length - 1] || "unknown";
    if (
      !(await underLimit(admin, sessionLimit, `track:${rows[0].session_id as string}`, RATE_MAX_EVENTS, rows.length)) ||
      !(await underLimit(admin, ipLimit, `track:ip:${ip}`, RATE_MAX_EVENTS * 10, rows.length))
    ) {
      return json({ success: false, error: "Rate limit exceeded" }, 429, cors);
    }

    const withIds = rows.filter((r) => r.event_id);
    const withoutIds = rows.filter((r) => !r.event_id);
    const ops: PromiseLike<{ error: unknown }>[] = [];
    if (withIds.length) {
      ops.push(admin.from("tracking_events").upsert(withIds, { onConflict: "event_id", ignoreDuplicates: true }));
    }
    if (withoutIds.length) {
      ops.push(admin.from("tracking_events").insert(withoutIds));
    }
    const results = await Promise.all(ops);
    const failed = results.find((r) => r.error);
    if (failed) {
      console.error("track: insert failed", (failed.error as { message?: string })?.message ?? "unknown");
      return json({ success: false, error: "Failed to record event" }, 500, cors);
    }

    return json({ success: true, accepted: rows.length, rejected, ...(botCount > 0 ? { dropped_bot: botCount } : {}) }, 200, cors);
  } catch (error) {
    console.error("track: unexpected error", error instanceof Error ? error.message : "unknown");
    return json({ success: false, error: "Internal server error" }, 500, cors);
  }
};

// Drop query params that may carry PII (email, uid, token, code, name...). Applies to old
// and new clients alike. Accepts relative paths or absolute URLs.
const SAFE_QUERY_KEYS = new Set(["q", "state", "type", "city", "radius", "near", "page", "sort", "tab", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref"]);
function scrubUrl(raw: string | null): string | null {
  if (!raw) return raw;
  try {
    const u = new URL(raw, "https://clinicalhours.org");
    const kept = new URLSearchParams();
    u.searchParams.forEach((v, k) => { if (SAFE_QUERY_KEYS.has(k.toLowerCase())) kept.set(k, v.slice(0, 200)); });
    const qs = kept.toString();
    const isAbs = /^https?:\/\//i.test(raw);
    return (isAbs ? u.origin : "") + u.pathname + (qs ? `?${qs}` : "");
  } catch {
    return raw.split("?")[0];
  }
}

serve(handler);
