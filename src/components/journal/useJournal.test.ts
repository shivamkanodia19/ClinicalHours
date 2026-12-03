import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({}) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/tracking", () => ({ trackFeature: vi.fn() }));

import { fetchAllPages, JournalConflictError } from "./useJournal";

describe("fetchAllPages", () => {
  it("reads past one page and stops on a short page", async () => {
    const calls: Array<[number, number]> = [];
    const rows = await fetchAllPages(
      async (from, to) => {
        calls.push([from, to]);
        return Array.from({ length: from === 6 ? 2 : 3 }, (_, i) => from + i);
      },
      3,
    );
    expect(rows).toHaveLength(8);
    expect(calls).toEqual([[0, 2], [3, 5], [6, 8]]);
  });

  it("makes one more call when the last page is exactly full", async () => {
    const fetchPage = vi.fn(async (from: number) => (from === 0 ? [1, 2, 3] : []));
    expect(await fetchAllPages(fetchPage, 3)).toEqual([1, 2, 3]);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("stops at the page cap", async () => {
    const fetchPage = vi.fn(async () => [1, 2]);
    expect(await fetchAllPages(fetchPage, 2, 4)).toHaveLength(8);
    expect(fetchPage).toHaveBeenCalledTimes(4);
  });
});

describe("JournalConflictError", () => {
  it("uses plain messages", () => {
    expect(new JournalConflictError("deleted", null).message).toBe("This entry was deleted in another tab or device.");
    expect(new JournalConflictError("changed_elsewhere", null).message).toContain("changed in another tab");
  });
});
