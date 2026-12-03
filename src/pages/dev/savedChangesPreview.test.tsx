// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { cleanup, mount } from "@/test-utils/dom";

vi.mock("@/lib/tracking", () => ({ trackFeature: vi.fn() }));
vi.mock("@/components/layout/PageShell", () => ({ PageShell: ({ children }: { children: unknown }) => <div>{children as never}</div> }));

import SavedChangesPreview, { SAMPLE_SAVED_EVENTS } from "./SavedChangesPreview";

afterEach(cleanup);

describe("/dev/saved-changes-preview", () => {
  it("renders the card with one row per sample event and the right links", () => {
    const c = mount(<MemoryRouter><SavedChangesPreview /></MemoryRouter>).container;
    expect(c.textContent).toContain("Changes at your saved places");
    expect(c.querySelectorAll("li")).toHaveLength(SAMPLE_SAVED_EVENTS.length);
    expect(c.textContent).toContain("Mercy General Hospital started taking applications");
    expect(c.textContent).toContain("Riverside Hospice stopped taking applications");
    expect(c.querySelector('a[href="/opportunities/mercy-general-hospital"]')?.textContent).toBe("See how to apply");
    expect(c.querySelector('a[href="/opportunities/riverside-hospice"]')?.textContent).toBe("See the listing");
  });
});
