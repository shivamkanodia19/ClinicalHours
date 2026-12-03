// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { cleanup, click, mount } from "@/test-utils/dom";

const flags = vi.hoisted(() => ({ on: true, setOn: vi.fn().mockResolvedValue(true), status: "unknown" as string, uncheckable: new Set<string>() }));
vi.mock("./DirectoryStatus", () => ({
  useDirectoryStatus: () => ({ data: { status: flags.status, scope: "facility" } }),
  DirectoryStatusProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock("@/lib/savedAlerts", async (orig) => ({
  ...(await orig<typeof import("@/lib/savedAlerts")>()),
  useAlertFlags: () => ({ isOn: () => flags.on, setOn: flags.setOn, enabled: true, isLoading: false }),
  useUncheckableSaved: () => flags.uncheckable,
}));
vi.mock("@/hooks/useEmailConfigured", () => ({ useEmailConfigured: () => ({ configured: true }) }));
vi.mock("@/components/profile/EmailReachHint", () => ({ EmailReachHint: () => <p>reach hint</p> }));
vi.mock("@/lib/tracking", () => ({ trackFeature: vi.fn() }));

import { SavedAlertToggle } from "./SavedAlertToggle";

const show = () => mount(<MemoryRouter><SavedAlertToggle compact opportunityId="o1" slug="s" trackerStatus="Saved" /></MemoryRouter>).container;
afterEach(cleanup);

describe("tracker row bell (round 7: Settings said turn it off per place, no control was visible)", () => {
  it("is one icon button with a label, and no extra status lines", () => {
    flags.on = true;
    flags.status = "unknown";
    const c = show();
    const b = c.querySelector("button")!;
    expect(b.getAttribute("aria-label")).toMatch(/Alerts on for this place/);
    expect(c.querySelectorAll("p")).toHaveLength(0);
    expect(c.textContent).toBe("");
  });
  it("tapping turns it off", () => {
    flags.on = true;
    flags.setOn.mockClear();
    click(show().querySelector("button")!);
    expect(flags.setOn).toHaveBeenCalledWith("o1", false);
  });
  it("a never-crawled place shows no bell, only a label that says we cannot check it", () => {
    flags.status = "unknown";
    flags.uncheckable = new Set(["o1"]);
    const c = show();
    expect(c.querySelector("button")).toBeNull();
    expect(c.querySelector("[role=img]")?.getAttribute("aria-label")).toBe("We can't check this place automatically yet.");
    flags.uncheckable = new Set();
  });
  it("a place that is open now shows no bell (the chip says so)", () => {
    flags.status = "accepting";
    expect(show().querySelector("button")).toBeNull();
  });
});
