import { describe, expect, it } from "vitest";
import {
  FIRST_TOUCH_KEY,
  FIRST_TOUCH_TTL_MS,
  buildFirstTouch,
  captureFirstTouch,
  firstTouchMetadata,
  parseFirstTouch,
  readFirstTouch,
  signupSourceJson,
  type StorageLike,
} from "./firstTouch";

function memoryStore(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

const blocked: StorageLike = {
  getItem() {
    throw new Error("blocked");
  },
  setItem() {
    throw new Error("blocked");
  },
};

const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);
const base = { pathname: "/opportunities/mercy-hospital", search: "", referrer: "", host: "clinicalhours.org", now: NOW };

describe("first touch capture", () => {
  it("records landing path, external referrer host and utm params", () => {
    const ft = buildFirstTouch({
      ...base,
      search: "?utm_source=Newsletter&utm_medium=email&utm_campaign=Dec&utm_term=x&utm_content=y&q=ignored",
      referrer: "https://www.reddit.com/r/premed/comments/abc",
    });
    expect(ft).toMatchObject({
      landing_path: "/opportunities/mercy-hospital",
      referrer_host: "reddit.com",
      utm_source: "newsletter",
      utm_medium: "email",
      utm_campaign: "dec",
      utm_term: "x",
      utm_content: "y",
      captured_at: NOW,
    });
  });

  it("ignores self, Google OAuth, Stripe and preview-host referrers", () => {
    for (const referrer of [
      "https://clinicalhours.org/guides/x",
      "https://www.clinicalhours.org/",
      "https://accounts.google.com/o/oauth2/auth",
      "https://checkout.stripe.com/pay",
      "https://clinicalhours-git-x.vercel.app/",
    ]) {
      expect(buildFirstTouch({ ...base, referrer })?.referrer_host).toBeNull();
    }
  });

  it("never records staff tools, the OAuth callback or an OAuth return trip", () => {
    expect(buildFirstTouch({ ...base, pathname: "/analytics/growth" })).toBeNull();
    expect(buildFirstTouch({ ...base, pathname: "/hospital-dashboard" })).toBeNull();
    expect(buildFirstTouch({ ...base, pathname: "/auth/google/callback" })).toBeNull();
    expect(buildFirstTouch({ ...base, pathname: "/auth", oauthReturn: true })).toBeNull();
  });

  it("captures once per visitor: a later page never overwrites the first", () => {
    const local = memoryStore();
    const first = captureFirstTouch({ ...base, pathname: "/guides/how-to-get-clinical-hours", referrer: "https://www.google.com/" }, { local });
    const later = captureFirstTouch({ ...base, pathname: "/auth", now: NOW + 60_000 }, { local });
    expect(first?.landing_path).toBe("/guides/how-to-get-clinical-hours");
    expect(later?.landing_path).toBe("/guides/how-to-get-clinical-hours");
    expect(later?.referrer_host).toBe("google.com");
  });

  it("survives the OAuth round trip: the record saved before the redirect is still there on return", () => {
    const local = memoryStore();
    captureFirstTouch({ ...base, pathname: "/" }, { local }); // arrival on home
    // Google redirects back to /auth with a fresh page load: nothing in memory, only storage.
    const afterReturn = captureFirstTouch({ ...base, pathname: "/auth", referrer: "https://accounts.google.com/", oauthReturn: true, now: NOW + 30_000 }, { local });
    expect(afterReturn?.landing_path).toBe("/");
    expect(readFirstTouch(NOW + 30_000, { local })?.landing_path).toBe("/");
  });

  it("falls back to sessionStorage when localStorage is blocked, and never throws when both are", () => {
    const session = memoryStore();
    captureFirstTouch(base, { local: blocked, session });
    expect(session.data[FIRST_TOUCH_KEY]).toBeDefined();
    expect(() => captureFirstTouch(base, { local: blocked, session: blocked })).not.toThrow();
  });

  it("treats a first touch older than 90 days as stale and starts a new one", () => {
    const local = memoryStore();
    captureFirstTouch({ ...base, pathname: "/old" }, { local });
    const later = captureFirstTouch({ ...base, pathname: "/new", now: NOW + FIRST_TOUCH_TTL_MS + 1 }, { local });
    expect(later?.landing_path).toBe("/new");
  });

  it("rejects corrupt storage values", () => {
    expect(parseFirstTouch("not json", NOW)).toBeNull();
    expect(parseFirstTouch(JSON.stringify({ v: 2 }), NOW)).toBeNull();
    expect(parseFirstTouch(null, NOW)).toBeNull();
  });

  it("flattens to signup_completed metadata and profile source json", () => {
    const ft = buildFirstTouch({ ...base, search: "?utm_source=ig", referrer: "https://l.instagram.com/" })!;
    expect(firstTouchMetadata(ft)).toMatchObject({ landing_path: "/opportunities/mercy-hospital", referrer_host: "l.instagram.com", utm_source: "ig" });
    expect(firstTouchMetadata(null)).toEqual({});
    expect(signupSourceJson(ft)).toEqual({ first_touch_at: new Date(NOW).toISOString(), utm_source: "ig" });
  });
});
