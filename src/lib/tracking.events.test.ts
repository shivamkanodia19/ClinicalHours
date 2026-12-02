// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      getSession: () => Promise.resolve({ data: { session: null } }),
    },
  },
}));

// The events section 8 of the usage analysis called "never logged". Each must (1) leave the client, (2) be in the
// `track` function's allow-list, and (3) be accepted by the tracking_events CHECK constraint. Production rows
// confirm the pipeline: premium_viewed has 2 rows = the 2 /premium page views since 2026-11-30; tool_used has rows.
const trackSource = readFileSync("supabase/functions/track/index.ts", "utf8");
const allowList = new Set([...trackSource.slice(trackSource.indexOf("VALID_EVENT_TYPES"), trackSource.indexOf("]);", trackSource.indexOf("VALID_EVENT_TYPES"))).matchAll(/"([a-z_]+)"/g)].map((m) => m[1]));
const migration = readFileSync("supabase/migrations/20261130000003_tracking_event_types.sql", "utf8");
const constraint = new Set([...migration.slice(migration.indexOf("ARRAY[")).matchAll(/'([a-z_]+)'/g)].map((m) => m[1]));

async function load() {
  vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("VITE_ENABLE_TRACKING", "true");
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal("fetch", fetchMock);
  vi.resetModules();
  for (const name of ["localStorage", "sessionStorage"] as const) {
    const data = new Map<string, string>();
    Object.defineProperty(window, name, {
      configurable: true,
      value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k) },
    });
  }
  window.history.replaceState(null, "", "/");
  const t = await import("./tracking");
  return { t, fetchMock };
}

function sentEvents(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.flatMap((c) => JSON.parse(c[1].body).events as { event_type: string; metadata: Record<string, unknown> }[]);
}

describe("events that were reported as never logging", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("the server allow-list and the DB constraint both contain every event type the client can send", async () => {
    expect(allowList.size).toBeGreaterThan(20);
    for (const type of ["signup_completed", "login", "premium_viewed", "checkout_started", "tool_used", "identify", "page_view"]) {
      expect(allowList.has(type), `track allow-list: ${type}`).toBe(true);
      expect(constraint.has(type), `DB constraint: ${type}`).toBe(true);
    }
    expect([...allowList].sort()).toEqual([...constraint].sort());
  });

  it("sends signup_completed (Google), login, premium_viewed, checkout_started and setup-card/import tool_used events", async () => {
    const { t, fetchMock } = await load();
    t.trackSignupCompleted("google");
    t.trackLogin("u1", "google");
    t.trackPremiumViewed({ source: "premium_page" });
    t.trackCheckoutStarted("premium_monthly");
    t.trackFeature("onboarding", "shown", { surface: "inline", forced: false });
    t.trackFeature("hours", "import_completed", { rows: 3 });
    t.trackFeature("journal", "import_completed", { format: "csv", count: 2 });
    await t.flush(false);

    const events = sentEvents(fetchMock);
    const types = events.map((e) => e.event_type);
    expect(types).toEqual(expect.arrayContaining(["signup_completed", "login", "premium_viewed", "checkout_started"]));
    expect(events.filter((e) => e.event_type === "tool_used").map((e) => `${e.metadata.feature}/${e.metadata.action}`)).toEqual([
      "onboarding/shown",
      "hours/import_completed",
      "journal/import_completed",
    ]);
    for (const e of events) expect(allowList.has(e.event_type), e.event_type).toBe(true);
  });

  it("attaches the visitor's first touch to signup_completed", async () => {
    const { t, fetchMock } = await load();
    // First page load of a visitor who arrived from a guide via a utm link; then a later page.
    window.history.replaceState(null, "", "/guides/how-many-clinical-hours-for-medical-school?utm_source=newsletter&utm_medium=email");
    t.initTracking();
    window.history.replaceState(null, "", "/auth");
    t.trackSignupCompleted("google");
    await t.flush(false);
    const signup = sentEvents(fetchMock).find((e) => e.event_type === "signup_completed")!;
    expect(signup.metadata).toMatchObject({
      method: "google",
      landing_path: "/guides/how-many-clinical-hours-for-medical-school",
      utm_source: "newsletter",
      utm_medium: "email",
    });
  });

  it("accepts any feature and action string in tool_used without a code change", async () => {
    const { t, fetchMock } = await load();
    t.trackFeature("brand_new_area_2027", "some_new_action", { n: 1 });
    await t.flush(false);
    const e = sentEvents(fetchMock).find((x) => x.event_type === "tool_used")!;
    expect(e.metadata).toMatchObject({ tool: "brand_new_area_2027", feature: "brand_new_area_2027", action: "some_new_action", n: 1 });
  });
});
