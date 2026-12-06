import { describe, expect, it } from "vitest";
import { describeActivity, engagementLines, share } from "./delivery";
import { parseDeliveryEvent } from "../../../supabase/functions/_shared/email/webhook";
import {
  CLICK_PATH,
  clickKey,
  clickUrl,
  isSiteUrl,
  looksLikeScanner,
  shouldTrack,
  trackLinks,
  verifyClick,
  withUtm,
} from "../../../supabase/functions/_shared/email/clicks";

const SITE = "https://www.clinicalhours.org";
const SB = "https://abc.supabase.co";
const USER = "11111111-2222-4333-8444-555555555555";

describe("click links", () => {
  it("signs and verifies, and rejects any change", async () => {
    const key = (await clickKey("root-secret"))!;
    const p = { k: "announcement", u: USER, d: "announcement:x", to: `${SITE}/opportunities` };
    const url = new URL(await clickUrl(SB, key, p));
    expect(url.pathname).toBe(CLICK_PATH);
    const sig = url.searchParams.get("s")!;
    expect(await verifyClick(key, p, sig)).toBe(true);
    expect(await verifyClick(key, { ...p, to: "https://evil.example" }, sig)).toBe(false);
    expect(await verifyClick(key, { ...p, u: "99999999-2222-4333-8444-555555555555" }, sig)).toBe(false);
    expect(await verifyClick((await clickKey("other"))!, p, sig)).toBe(false);
    expect(await clickKey("")).toBeNull();
  });

  it("never wraps unsubscribe, settings or alert-off links", () => {
    expect(shouldTrack(`${SITE}/opportunities`)).toBe(true);
    expect(shouldTrack(`${SITE}/unsubscribe?token=x`)).toBe(false);
    expect(shouldTrack(`${SITE}/settings?tab=notifications`)).toBe(false);
    expect(shouldTrack(`${SITE}/opportunities/a?alerts=off`)).toBe(false);
    expect(shouldTrack("mailto:a@b.c")).toBe(false);
  });

  it("rewrites trackable hrefs only and keeps escaping", async () => {
    const html = `<a href="${SITE}/a?x=1&amp;y=2">A</a><a href="${SITE}/unsubscribe?token=t">U</a><a href="${SITE}/a?x=1&amp;y=2">A2</a>`;
    const seen: string[] = [];
    const out = await trackLinks(html, async (u) => {
      seen.push(u);
      return `${SB}${CLICK_PATH}?to=${encodeURIComponent(u)}&s=1`;
    });
    expect(seen).toEqual([`${SITE}/a?x=1&y=2`]);
    expect(out).toContain(`href="${SB}${CLICK_PATH}?to=${encodeURIComponent(`${SITE}/a?x=1&y=2`)}&amp;s=1"`);
    expect(out).toContain(`href="${SITE}/unsubscribe?token=t"`);
  });

  it("adds utm tags only to site links and only once", () => {
    expect(withUtm(`${SITE}/opportunities`, "announcement", SITE)).toBe(`${SITE}/opportunities?utm_source=email&utm_medium=email&utm_campaign=announcement`);
    expect(withUtm("https://clinicalhours.org/x?utm_source=a", "digest", SITE)).toBe("https://clinicalhours.org/x?utm_source=a");
    expect(withUtm("https://hospital.example/apply", "digest", SITE)).toBe("https://hospital.example/apply");
    expect(isSiteUrl("https://evil.example/www.clinicalhours.org", SITE)).toBe(false);
  });

  it("spots mail scanners", () => {
    expect(looksLikeScanner(null, "GET")).toBe(true);
    expect(looksLikeScanner("Mozilla/5.0 (Windows NT 10.0) Chrome/120", "HEAD")).toBe(true);
    expect(looksLikeScanner("Microsoft Office SafeLinks", "GET")).toBe(true);
    expect(looksLikeScanner("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Mobile/15E148", "GET")).toBe(false);
  });
});

describe("engagement wording", () => {
  it("shares and lines", () => {
    expect(share(0, 200)).toBe("0");
    expect(share(undefined, 200)).toBe("0");
    expect(share(4, 200)).toBe("4 (2.0%)");
    expect(engagementLines({ opens: 0, clicks: 0, visited_at: null, page_views: 0 })).toEqual([]);
    expect(engagementLines({ opens: 2, clicks: 1, visited_at: "2026-12-06T00:00:00Z", page_views: 5 })).toEqual([
      "Opened 2 times",
      "Clicked a link",
      "Used the site (5 pages)",
    ]);
  });

  it("describes activity in plain words and hides noise", () => {
    expect(describeActivity({ source: "site", at: "", what: "opportunity_saved", detail: `${SITE}/opportunities/x`, likely_bot: false })).toEqual({
      label: "Saved a place",
      where: "/opportunities/x",
      bot: false,
    });
    expect(describeActivity({ source: "click", at: "", what: "Clicked a link", detail: "https://hospital.example/apply", likely_bot: true })).toEqual({
      label: "Clicked a link",
      where: "hospital.example/apply",
      bot: true,
    });
    expect(describeActivity({ source: "site", at: "", what: "web_vitals", detail: null, likely_bot: false })).toBeNull();
  });

  it("reads email.opened from the webhook", () => {
    const ev = parseDeliveryEvent({ type: "email.opened", created_at: "2026-12-06T10:00:00Z", data: { email_id: "abc-123", to: ["a@b.co"] } });
    expect(ev?.type).toBe("opened");
    expect(parseDeliveryEvent({ type: "email.clicked", data: { email_id: "abc-123" } })).toBeNull();
  });
});
