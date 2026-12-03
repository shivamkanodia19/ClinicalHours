import { describe, expect, it } from "vitest";
import { buildMigrationRows } from "./guestMigration";

const id = "11111111-1111-4111-8111-111111111111";

describe("buildMigrationRows", () => {
  it("keeps organization, activity type, supervisor and hours; moment joins reflection and notes", () => {
    const rows = buildMigrationRows(
      "u1",
      [
        { id, custom_organization_name: " City Clinic ", activity_type: "shadowing", session_date: "2026-10-01", hours: 3, supervisor_name: "Dr. Lee", notes: "Typed notes" },
        { id: "22222222-2222-4222-8222-222222222222", custom_organization_name: "B", session_date: "2026-10-02", hours: 1, notes: "Only notes" },
      ],
      [{ id: "r1", activity_log_id: id, what_happened: "Did X", what_stood_out: null, what_learned: "Y" }],
    );
    expect(rows[0]).toMatchObject({ id, user_id: "u1", custom_organization_name: "City Clinic", activity_type: "shadowing", supervisor_name: "Dr. Lee", hours: 3, entry_date: "2026-10-01", moment: "Did X — Y\n\nTyped notes" });
    expect(rows[1]).toMatchObject({ activity_type: "other", supervisor_name: null, moment: "Only notes" });
  });

  it("reuses the local id so a retry cannot double-insert, and generates one for a non-UUID id", () => {
    const [a, b] = buildMigrationRows(
      "u1",
      [
        { id, custom_organization_name: "A", session_date: "2026-10-01", hours: 1 },
        { id: "legacy-1", custom_organization_name: "B", session_date: "2026-10-01", hours: 1 },
      ],
      [],
    );
    expect(a.id).toBe(id);
    expect(b.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("adds the department to the note and skips logs without positive hours", () => {
    const rows = buildMigrationRows(
      "u1",
      [
        { id, custom_organization_name: "A", session_date: "2026-10-01", hours: 2, department: " ER ", notes: "n" },
        { id: "22222222-2222-4222-8222-222222222222", custom_organization_name: "B", session_date: "2026-10-02", hours: 0 },
        { id: "33333333-3333-4333-8333-333333333333", custom_organization_name: "C", session_date: "2026-10-03", hours: Number.NaN },
      ],
      [],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].moment).toBe("n\n\nDepartment: ER");
  });
});
