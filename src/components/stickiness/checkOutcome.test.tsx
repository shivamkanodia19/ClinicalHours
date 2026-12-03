// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { cleanup, click, mount } from "@/test-utils/dom";
import { CheckOutcome } from "./CheckOutcome";

const idle = { phase: "idle" } as const;
const show = (ui: React.ReactElement) => mount(<MemoryRouter>{ui}</MemoryRouter>).container;
afterEach(cleanup);

describe("CheckOutcome request lifecycle", () => {
  it("no website: says so at once, shows the phone and a way to tell us their site", () => {
    const c = show(
      <CheckOutcome
        state={idle}
        panel={{ kind: "none" }}
        signedIn
        websiteUrl={null}
        noSite
        phone="(555) 010-0000"
        opportunity={{ id: "11111111-1111-1111-1111-111111111111", name: "Hope Clinic" }}
      />,
    );
    expect(c.textContent).toContain("We don't have a website for this place, so we can't check it automatically");
    expect(c.querySelector('a[href="tel:(555) 010-0000"]')).not.toBeNull();
    expect(c.querySelector('a[href="/contact"]')?.textContent).toBe("Tell us");
    expect(c.textContent).not.toMatch(/looking for their volunteer page/i);
  });

  it("queued with a website: 'Requested <date>. Usually 1–3 days.'", () => {
    const c = show(<CheckOutcome state={idle} panel={{ kind: "requested", on: new Date(2026, 11, 2) }} signedIn websiteUrl="https://x.org" />);
    expect(c.textContent).toContain("Requested Dec 2. Usually 1–3 days.");
  });

  it("after 7 days: 'We couldn't find their volunteer page' with an Ask again button that asks", () => {
    const again = vi.fn();
    const c = show(<CheckOutcome state={idle} panel={{ kind: "stalled", on: new Date(2026, 10, 20) }} signedIn websiteUrl="https://x.org" onAskAgain={again} />);
    expect(c.textContent).toContain("We couldn't find their volunteer page.");
    const btn = Array.from(c.querySelectorAll("button")).find((b) => b.textContent === "Ask again")!;
    click(btn);
    expect(again).toHaveBeenCalledTimes(1);
  });
});
