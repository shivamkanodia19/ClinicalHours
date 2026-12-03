import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));

import { NEW_USER_WINDOW_MS, oauthReturnKind } from "./signupContext";

const NOW = 1_800_000_000_000;
const fresh = NOW - 30_000;
const old = NOW - NEW_USER_WINDOW_MS - 1;

describe("oauthReturnKind", () => {
  it("pending flag + new account = sign-up; pending + old account = login", () => {
    expect(oauthReturnKind({ pending: true, createdAtMs: fresh, nowMs: NOW, isGoogle: true, alreadyTracked: false })).toBe("signup");
    expect(oauthReturnKind({ pending: true, createdAtMs: old, nowMs: NOW, isGoogle: true, alreadyTracked: false })).toBe("login");
  });

  it("counts a new Google account as a sign-up even when the sessionStorage flag was lost (new tab, in-app browser)", () => {
    expect(oauthReturnKind({ pending: false, createdAtMs: fresh, nowMs: NOW, isGoogle: true, alreadyTracked: false })).toBe("signup");
  });

  it("never emits a second sign-up for the same user (refresh on /auth within two minutes)", () => {
    expect(oauthReturnKind({ pending: false, createdAtMs: fresh, nowMs: NOW, isGoogle: true, alreadyTracked: true })).toBe("none");
  });

  it("does nothing for a plain visit to /auth by a signed-in email user or an old account", () => {
    expect(oauthReturnKind({ pending: false, createdAtMs: fresh, nowMs: NOW, isGoogle: false, alreadyTracked: false })).toBe("none");
    expect(oauthReturnKind({ pending: false, createdAtMs: old, nowMs: NOW, isGoogle: true, alreadyTracked: false })).toBe("none");
  });

  it("treats a missing created_at as not new", () => {
    expect(oauthReturnKind({ pending: true, createdAtMs: NaN, nowMs: NOW, isGoogle: true, alreadyTracked: false })).toBe("login");
  });
});
