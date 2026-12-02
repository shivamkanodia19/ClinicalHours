import { describe, it, expect } from "vitest";
import { verifiedByProvider } from "./useEmailVerified";

const u = (app_metadata: Record<string, unknown>, identities: { provider: string }[] = []) =>
  ({ app_metadata, identities }) as never;

describe("verifiedByProvider", () => {
  it("treats a Google sign-in as verified", () => {
    expect(verifiedByProvider(u({ provider: "google", providers: ["google"] }))).toBe(true);
  });
  it("treats an email account later linked to Google as verified", () => {
    expect(verifiedByProvider(u({ provider: "email", providers: ["email", "google"] }))).toBe(true);
    expect(verifiedByProvider(u({ provider: "email" }, [{ provider: "google" }]))).toBe(true);
  });
  it("does not trust a plain email sign-up", () => {
    expect(verifiedByProvider(u({ provider: "email", providers: ["email"] }))).toBe(false);
  });
  it("handles no user", () => {
    expect(verifiedByProvider(null)).toBe(false);
  });
});
