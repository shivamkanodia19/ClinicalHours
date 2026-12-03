// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { cleanup, click, mount } from "@/test-utils/dom";

vi.mock("@/components/profile/NearbyOpenings", () => ({ CityPrompt: () => <input aria-label="city" /> }));
vi.mock("@/lib/tracking", () => ({ trackFeature: vi.fn() }));

import { SetupCardView } from "./SetupCard";
import type { SetupCardState } from "./useSetupCard";

const state = (over: Partial<SetupCardState> = {}) =>
  ({
    open: true,
    visible: true,
    surface: "inline",
    profile: { pre_med_track: null, hours_goal: null },
    questions: { path: true, city: true },
    forced: false,
    close: vi.fn(),
    answered: vi.fn(),
    update: vi.fn().mockResolvedValue(true),
    startExpanded: true,
    canEdit: true,
    userId: "u1",
    ...over,
  }) as unknown as SetupCardState;

afterEach(cleanup);

describe("expanded setup card (round 7: compact, one exit)", () => {
  it("has one exit (Done) plus the X, and no 'Skip for now'", () => {
    const c = mount(<MemoryRouter><SetupCardView state={state()} /></MemoryRouter>).container;
    expect(c.textContent).not.toContain("Skip for now");
    const buttons = [...c.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(buttons).toContain("Done");
    expect(buttons).toContain("Close and skip setup");
    expect(c.querySelector('input[aria-label="city"]')).not.toBeNull();
  });

  it("the six path chips sit in a three-column grid (two rows)", () => {
    const c = mount(<MemoryRouter><SetupCardView state={state()} /></MemoryRouter>).container;
    const group = c.querySelector('[role="group"]')!;
    expect(group.className).toContain("grid-cols-3");
    expect(group.querySelectorAll("button")).toHaveLength(6);
  });

  it("Done ends it as done", () => {
    const s = state();
    const c = mount(<MemoryRouter><SetupCardView state={s} /></MemoryRouter>).container;
    click([...c.querySelectorAll("button")].find((b) => b.textContent === "Done")!);
    expect(s.close).toHaveBeenCalledWith("done", expect.anything());
  });
});
