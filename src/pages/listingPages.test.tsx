// @vitest-environment jsdom
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, mount } from "@/test-utils/dom";

// The two public pages, rendered with a stand-in backend: nothing leaves the test.
let directory: Record<string, unknown> = {};
const row = {
  id: "11111111-1111-1111-1111-111111111111", name: "Test Methodist Hospital", type: "hospital", slug: "test-methodist",
  location: "Houston, TX", address: null, latitude: null, longitude: null, hours_required: "Varies", requirements: [],
  phone: "+1 555 010 0000", email: null, website: "https://hospital.example/", review_count: 0, avg_rating: null,
};

vi.mock("@/integrations/supabase/client", () => {
  const query = () => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "in", "order", "limit", "range"]) q[k] = () => q;
    q.maybeSingle = async () => ({ data: row, error: null });
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(ok);
    return q;
  };
  return {
    supabase: {
      from: query,
      rpc: async (fn: string) => ({ data: fn === "mcp_get_opportunity" ? directory : null, error: null }),
      functions: { invoke: async () => ({ data: null, error: null }) },
      auth: { getSession: async () => ({ data: { session: null } }) },
    },
  };
});
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null, isGuest: false, isReady: true }) }));
vi.mock("@/hooks/usePremiumStatus", () => ({ usePremiumStatus: () => ({ isPremium: false }) }));
vi.mock("@/hooks/useEmailConfigured", () => ({ useEmailConfigured: () => ({ configured: false }) }));
vi.mock("@/components/opportunities/SignInPrompt", () => ({ useAccountGate: () => ({ ensure: () => false, gate: null }) }));
vi.mock("@/components/opportunities/useSavedOpportunities", () => ({
  useSavedOpportunities: () => ({ savedIds: new Set(), pendingIds: new Set(), toggle: async () => {} }),
}));
vi.mock("@/components/layout", async (orig) => ({
  ...(await orig<typeof import("@/components/layout")>()),
  PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/wall/ListingNudges", () => ({ ListingNudges: () => null }));
vi.mock("@/components/stickiness/ListingSurvey", () => ({ ListingSurvey: () => null }));
vi.mock("@/components/ReminderDialog", () => ({ ReminderDialog: () => null }));

import OpportunityDetail from "./OpportunityDetail";
import VolunteerOpenings from "./VolunteerOpenings";
import { OpenNow } from "@/components/landing/OpenNow";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function show(path: string, route: string, element: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = mount(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={element} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  for (let i = 0; i < 5; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
  return container;
}
const listing = () => show("/opportunities/test-methodist", "/opportunities/:slug", <OpportunityDetail />);

describe("listing page", () => {
  it("shows the requirements and the apply link we have", async () => {
    directory = {
      opportunity: {
        application: { status: "rolling", program: "general_volunteer", apply_url: "https://vsys.example/apply" },
        requirements: { hours: "a minimum of 150 hours", screening: ["tb_test"], checked_on: "2027-01-01", source_url: "https://hospital.example/volunteer" },
      },
    };
    const text = (await listing()).textContent!;
    expect(text).toContain("A minimum of 150 hours");
    expect(text).toContain("TB test");
    expect(text).not.toContain("Not listed");
    expect(text).not.toContain("Find their volunteer or shadowing page");
    expect(text).toContain("Applications happen on vsys.example");
    const links = [...document.querySelectorAll('a[href="https://vsys.example/apply"]')].map((a) => a.textContent);
    expect(links.some((t) => t!.startsWith("Apply on their site"))).toBe(true);
  });

  it("keeps the search steps, and claims nothing, when we have neither", async () => {
    directory = { opportunity: { application: { status: "unknown" } } };
    const text = (await listing()).textContent!;
    expect(text).toContain("Find their volunteer or shadowing page");
    expect(text).toContain("We don't have their requirements on file");
    expect(text).not.toContain("Apply on their site");
  });
});

describe("volunteer openings", () => {
  it("lists rolling programs by state and high school programs apart", async () => {
    const opening = (slug: string, status: string, program = "general_volunteer") => ({
      slug, name: slug, place: "Austin, TX", stateName: "Texas", status, program,
    });
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({
        generatedAt: "2027-01-01T00:00:00Z",
        counts: { accepting: 2, rolling: 1, opening_soon: 0, closed: 0 },
        items: [opening("adult-open", "accepting"), opening("teen-open", "accepting", "teen_volunteer"), opening("year-round", "rolling")],
      }),
    }));
    const c = await show("/volunteer-openings", "/volunteer-openings", <VolunteerOpenings />);
    expect(c.querySelector("#rolling")?.textContent).toBe("Rolling applications (1)");
    expect(c.querySelector('details a[href="/opportunities/year-round"]')).not.toBeNull();
    expect(c.querySelector("#accepting")?.textContent).toBe("Accepting applications (1)");
    expect(c.querySelector("#teen")?.textContent).toBe("High school (teen) programs (1)");
    expect(c.querySelector('a[href="/opportunities?open=1"]')).not.toBeNull();
  });
});

describe("home page openings block", () => {
  it("lists only accepting or opening soon adult programs and quotes the openings page counts", async () => {
    const opening = (slug: string, status: string, stateName: string, program = "general_volunteer") => ({
      slug, name: slug, place: stateName, stateName, status, program, checked_on: "2027-01-01",
      ...(status === "opening_soon" ? { opens_on: "2099-01-01" } : {}),
    });
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({
        generatedAt: "2027-01-01T00:00:00Z",
        counts: { accepting: 2, rolling: 2, opening_soon: 1, closed: 4 },
        items: [
          opening("adult-open", "accepting", "Texas"),
          opening("teen-open", "accepting", "Ohio", "teen_volunteer"),
          opening("opens-later", "opening_soon", "Florida"),
          opening("year-round", "rolling", "California"),
          opening("teen-year-round", "rolling", "New York", "teen_volunteer"),
        ],
      }),
    }));
    const home = await show("/", "/", <OpenNow />);
    const rows = [...home.querySelectorAll("li a")].map((a) => a.getAttribute("href"));
    expect(rows).toEqual(["/opportunities/adult-open", "/opportunities/opens-later"]);
    expect(home.textContent).toContain("2 places are accepting applications, 1 open soon and 2 take applications all year");
    expect(home.textContent).toContain("See all 3 open or opening soon");

    cleanup();
    const page = (await show("/volunteer-openings", "/volunteer-openings", <VolunteerOpenings />)).textContent!;
    expect(page).toContain("2Accepting now1Opening soon2Rolling");
    expect(page).toContain("The counts include 2 high school (teen) programs");
  });
});
