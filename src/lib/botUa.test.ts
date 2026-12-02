import { describe, expect, it } from "vitest";
import { isBotUserAgent, isCrawlerFingerprint, isImpossibleAndroidUa } from "../../supabase/functions/_shared/botUa";

// The exact user agent of the crawler that was 60% of "clean" sessions on 2026-12-01..02.
const GOOGLE_OTHER =
  "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.8103.78 Mobile Safari/537.36 (compatible; GoogleOther)";

const REAL = {
  androidChrome: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36",
  oldAndroidOldChrome: "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/88.0.4324.93 Mobile Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36 Edg/139.0.0.0",
};

describe("crawler fingerprint", () => {
  it("flags the GoogleOther crawler seen in tracking_events", () => {
    expect(isCrawlerFingerprint(GOOGLE_OTHER)).toBe(true);
    expect(isBotUserAgent(GOOGLE_OTHER)).toBe(true);
  });

  it("flags GoogleOther even without the Android/Chrome-version giveaway", () => {
    expect(isBotUserAgent("Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0.0.0 Safari/537.36 (compatible; GoogleOther)")).toBe(true);
    expect(isBotUserAgent("Mozilla/5.0 (compatible; Google-Extended)")).toBe(true);
  });

  it("flags a Chrome 110+ UA that claims Android 7 or older, which no real phone sends", () => {
    expect(isImpossibleAndroidUa(GOOGLE_OTHER.replace("; compatible; GoogleOther", ""))).toBe(true);
    expect(isImpossibleAndroidUa("Mozilla/5.0 (Linux; Android 7.1.1; Pixel) Chrome/120.0.0.0 Mobile Safari/537.36")).toBe(true);
  });

  it("keeps real browsers", () => {
    for (const ua of Object.values(REAL)) expect(isBotUserAgent(ua)).toBe(false);
  });

  it("still catches the crawlers the old pattern caught, and empty user agents", () => {
    expect(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)")).toBe(true);
    expect(isBotUserAgent("python-requests/2.31")).toBe(true);
    expect(isBotUserAgent(null)).toBe(true);
    expect(isBotUserAgent("")).toBe(true);
  });
});
