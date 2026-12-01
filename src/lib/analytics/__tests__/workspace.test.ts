import { describe, expect, it } from "vitest";
import type { TimelineItem } from "../api";
import { groupFeatureActivity, profileCompleteness, truncate, unifyTracker, type WorkspaceProfile } from "../workspace";

const ev = (detail: Record<string, unknown>, at: string, type = "tool_used"): TimelineItem => ({
  occurred_at: at,
  kind: "event",
  event_type: type,
  path: null,
  detail,
  pre_signup: false,
});

describe("groupFeatureActivity", () => {
  it("groups tool_used by feature/action with count and latest time", () => {
    const rows = groupFeatureActivity([
      ev({ feature: "journal", action: "entry_created" }, "2026-12-01T10:00:00Z"),
      ev({ feature: "journal", action: "entry_created" }, "2026-12-03T10:00:00Z"),
      ev({ feature: "tracker", action: "row_added" }, "2026-12-02T10:00:00Z"),
      ev({ tool: "legacy" }, "2026-12-02T11:00:00Z"),
      ev({ feature: "journal" }, "2026-12-02T11:00:00Z", "page_view"),
    ]);
    expect(rows).toHaveLength(3);
    const j = rows.find((r) => r.feature === "journal")!;
    expect(j.count).toBe(2);
    expect(j.lastAt).toBe("2026-12-03T10:00:00Z");
    expect(rows.find((r) => r.feature === "legacy")?.action).toBe("-");
  });
});

describe("profileCompleteness", () => {
  it("counts filled fields and treats blanks as empty", () => {
    const p = { university: "MIT", graduation_year: 2028, bio: "  ", resume_url: "x", city: null, state: "MA" } as WorkspaceProfile;
    const c = profileCompleteness(p);
    expect(c.items.find((i) => i.key === "bio")?.filled).toBe(false);
    expect(c.items.find((i) => i.key === "location")?.filled).toBe(true);
    expect(c.filled).toBe(4);
    expect(profileCompleteness(null).filled).toBe(0);
  });
});

describe("truncate / unifyTracker", () => {
  it("truncates and collapses whitespace", () => {
    expect(truncate("a  b\nc", 10)).toBe("a b c");
    expect(truncate("abcdefghij", 4)).toBe("abcd...");
  });
  it("merges saved and own rows newest first", () => {
    const rows = unifyTracker(
      [{ id: "s", opportunity_id: "o", status: "Saved", created_at: "2026-01-01", opportunity: { id: "o", name: "Hosp", slug: "h", type: null, location: null } } as never],
      [{ id: "t", organization_name: "Clinic", status: "Applied", created_at: "2026-02-01", contact_name: "Dr A", contact_email: "a@b.c" } as never],
    );
    expect(rows.map((r) => r.id)).toEqual(["t", "s"]);
    expect(rows[0].contact).toBe("Dr A · a@b.c");
  });
});
