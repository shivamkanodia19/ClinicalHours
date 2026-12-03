import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const path = vi.hoisted(() => ({ value: null as string | null }));
vi.mock("@/components/profile/usePath", () => ({ usePath: () => path.value }));

import { EntryForm } from "./EntryForm";

const base = { entry_date: "2026-12-02", title: "", body: "Held a hand.", experience_label: null, opportunity_id: null, tracker_item_id: null, hours: null, tags: [], is_most_meaningful: false, source: "web" };
const html = (p: string | null, over: Record<string, unknown> = {}) => {
  path.value = p;
  return renderToStaticMarkup(<EntryForm value={{ ...base, ...over } as never} onChange={() => {}} sites={[]} meaningfulOthers={0} />);
};

describe("journal: Most Meaningful is AMCAS-only (round 7, Ruth)", () => {
  it("pre-med sees Most Meaningful and the 1,325 limit", () => {
    const h = html("pre_med");
    expect(h).toContain("Most Meaningful");
    expect(h).toContain("1,325");
  });
  it("pre-nursing, pre-PA and an unset path do not", () => {
    for (const p of ["pre_nursing", "pre_pa", "pre_dental", null]) {
      const h = html(p);
      expect(h, String(p)).not.toContain("Most Meaningful");
      expect(h, String(p)).not.toContain("1,325");
    }
  });
  it("an entry already marked keeps its switch so it can be turned off", () => {
    expect(html("pre_nursing", { is_most_meaningful: true })).toContain("Most Meaningful");
  });
});
