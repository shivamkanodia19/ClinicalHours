// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { act } from "react";
import { cleanup, click, mount } from "@/test-utils/dom";

const auth = vi.hoisted(() => ({ value: { user: { id: "u1", created_at: new Date().toISOString() }, isGuest: false } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth.value }));
vi.mock("@/lib/feedbackApi", () => ({ submitFeedback: vi.fn().mockResolvedValue("ok") }));
vi.mock("@/lib/tracking", () => ({ trackFeature: vi.fn() }));

import { FeedbackCard } from "./FeedbackCard";
import { FeedbackForm, FEEDBACK_THANKS } from "./FeedbackForm";

afterEach(cleanup);
const show = (ui: React.ReactElement) => mount(<MemoryRouter>{ui}</MemoryRouter>).container;

describe("dashboard feedback box (round 7: hidden on day one, so nobody found it)", () => {
  it("is hidden on a brand-new account with nothing done", () => {
    expect(show(<FeedbackCard />).textContent).toBe("");
  });
  it("shows once the student has logged hours, even on day one", () => {
    expect(show(<FeedbackCard hasActivity />).textContent).toContain("What would you like to see here?");
  });
  it("shows from day two", () => {
    auth.value = { user: { id: "u1", created_at: new Date(Date.now() - 2 * 86_400_000).toISOString() }, isGuest: false };
    expect(show(<FeedbackCard />).textContent).toContain("What would you like to see here?");
  });
});

describe("Help > Send feedback confirms", () => {
  it("says 'Thanks. We read every one.' after sending", async () => {
    const c = show(<FeedbackForm kind="wish" label="Your feedback" />);
    const ta = c.querySelector("textarea")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, "Add a dark mode");
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      click(c.querySelector('button[type="submit"]')!);
    });
    expect(c.textContent).toContain(FEEDBACK_THANKS);
  });
});
