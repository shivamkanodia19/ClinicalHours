// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      getSession: () => Promise.resolve({ data: { session: null } }),
    },
  },
}));

describe("save / unsave tracking events", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends opportunity_saved and opportunity_unsaved with the opportunity id and source", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_ENABLE_TRACKING", "true");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);
    vi.resetModules();
    const t = await import("./tracking");
    t.trackOpportunitySaved("opp-1", { source: "list" });
    t.trackOpportunityUnsaved("opp-1", { source: "list" });
    await t.flush(false);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    const sent = body.events.filter((e: { event_type: string }) => e.event_type.startsWith("opportunity_"));
    expect(sent.map((e: { event_type: string }) => e.event_type)).toEqual(["opportunity_saved", "opportunity_unsaved"]);
    expect(sent[0].metadata).toEqual({ opportunity_id: "opp-1", source: "list" });
  });
});
