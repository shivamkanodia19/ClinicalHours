// Bot detection by user agent, shared by the `track` edge function and its unit test (no imports, so Node can load it).
// Keep in sync with public.analytics_is_bot_ua() / analytics_is_crawler_fingerprint() in migration 20261214000300.

export const BOT_UA_RE =
  /(bot|crawl|spider|slurp|bingpreview|mediapartners|facebookexternalhit|embedly|quora link preview|whatsapp|telegrambot|discordbot|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|python-requests|python-urllib|aiohttp|httpx|curl\/|wget|axios|node-fetch|undici|go-http-client|okhttp|java\/|libwww|phantomjs|puppeteer|playwright|selenium|scrapy|httpclient|ahrefs|semrush|mj12|dataforseo|gptbot|claudebot|claude-web|anthropic-ai|perplexitybot|ccbot|bytespider|applebot|yandex|baiduspider|duckduckbot|petalbot|inspectiontool|vercel-screenshot|prerender)/i;

/**
 * Google's non-search fetchers. They run a real Chrome, send an Origin header and execute our JS, so they
 * pass every other check. "GoogleOther" is the one seen on 2026-12-01..02: about 570 sessions with
 * "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) ... Chrome/157.0.8103.78 Mobile Safari/537.36
 * (compatible; GoogleOther)", one page view per session, a different listing each time.
 * ("Googlebot", "Storebot-Google" and "Google-InspectionTool" already match BOT_UA_RE.)
 */
const GOOGLE_FETCHER_RE =
  /(googleother|google-extended|google-read-aloud|google-site-verification|google-safety|google-cloudvertexbot|googleproducer|apis-google|feedfetcher-google|google favicon|google web preview|duplexweb-google|google-pinpoint|google-adwords)/i;

/**
 * Chrome's frozen user agent (Chrome 110+) reports "Android 10; K" on every phone. A UA that claims an old
 * Android (<= 7)together with a modern Chrome (>= 110) cannot come from a real phone: it is a rendering
 * service or a spoofed client (the GoogleOther fleet uses "Android 6.0.1; Nexus 5X" with Chrome/157).
 */
export function isImpossibleAndroidUa(ua: string): boolean {
  const android = ua.match(/Android (\d+)(?:\.\d+)*/i);
  const chrome = ua.match(/Chrome\/(\d+)\./i);
  if (!android || !chrome) return false;
  return Number(android[1]) <= 7 &&Number(chrome[1]) >= 110;
}

/** True for a known crawler/fetcher fingerprint that BOT_UA_RE alone does not catch. */
export function isCrawlerFingerprint(ua: string | null | undefined): boolean {
  if (!ua) return false;
  return GOOGLE_FETCHER_RE.test(ua) || isImpossibleAndroidUa(ua);
}

export function isBotUserAgent(ua: string | null | undefined): boolean {
  if (!ua) return true;
  return BOT_UA_RE.test(ua) || isCrawlerFingerprint(ua);
}
