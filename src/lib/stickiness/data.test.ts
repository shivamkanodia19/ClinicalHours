import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { fetchListingStatus } from "./data";

beforeEach(() => rpc.mockReset());

describe("fetchListingStatus", () => {
  it("throws when the request fails, so the failure is not cached as an unknown status", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(fetchListingStatus("some-hospital")).rejects.toThrow("boom");
  });

  it("returns null when there is no row for the place", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(fetchListingStatus("some-hospital")).resolves.toBeNull();
  });

  it("returns null for a slug that cannot have a status, without calling the server", async () => {
    await expect(fetchListingStatus("NOPE!")).resolves.toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});
