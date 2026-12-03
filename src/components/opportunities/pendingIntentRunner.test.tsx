// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router-dom";
import { act } from "react";
import { cleanup, mount } from "@/test-utils/dom";

const auth = vi.hoisted(() => ({ value: { user: { id: "u1" } as unknown, isGuest: false, isReady: true } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth.value }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/tracking", () => ({ trackOutboundApplyClick: vi.fn() }));

import { PendingIntentRunner, INTENT_EVENTS } from "./PendingIntentRunner";
import { peekPendingIntent, rememberPendingIntent } from "@/lib/pendingSave";

let here = "";
function Where() {
  const l = useLocation();
  here = l.pathname + l.search;
  return null;
}
const show = (start: string) =>
  mount(
    <MemoryRouter initialEntries={[start]}>
      <PendingIntentRunner />
      <Where />
    </MemoryRouter>,
  );

describe("PendingIntentRunner (round 7: sign-up from an emailed link landed on /dashboard)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    auth.value = { user: { id: "u1" }, isGuest: false, isReady: true };
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  for (const start of ["/dashboard", "/", "/onboarding"]) {
    it(`from ${start} it goes back to the stored listing path, then finishes the action there`, () => {
      const events: string[] = [];
      window.addEventListener(INTENT_EVENTS.openReminder, () => events.push("reminder"), { once: true });
      rememberPendingIntent({ action: "reminder", opportunityId: "opp-1" }, "/opportunities/mercy-general?from=list");
      show(start);
      expect(here).toBe("/opportunities/mercy-general?from=list");
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(events).toEqual(["reminder"]);
      expect(peekPendingIntent()).toBeNull();
    });
  }

  it("waits while sign-in itself is still on screen", () => {
    rememberPendingIntent({ action: "reminder", opportunityId: "opp-1" }, "/opportunities/mercy-general");
    show("/auth");
    expect(here).toBe("/auth");
    expect(peekPendingIntent()).not.toBeNull();
  });

  it("does nothing until auth is ready", () => {
    auth.value = { user: null, isGuest: false, isReady: false };
    rememberPendingIntent({ action: "reminder", opportunityId: "opp-1" }, "/opportunities/mercy-general");
    show("/dashboard");
    expect(here).toBe("/dashboard");
    expect(peekPendingIntent()).not.toBeNull();
  });
});
