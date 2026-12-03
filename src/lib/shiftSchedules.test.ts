import { beforeEach, describe, expect, it, vi } from "vitest";

const inserts: Array<{ rows: unknown; error: { code: string } | null }> = [];
let insertPlan: Array<{ code: string } | null> = [];
vi.mock("@/integrations/supabase/client", () => {
  const lookup = { select: () => lookup, eq: () => lookup, gte: () => lookup, lte: () => Promise.resolve({ data: [], error: null }) };
  return {
    supabase: {
      from: () => ({
        ...lookup,
        insert: (rows: unknown) => {
          const error = insertPlan.length ? (insertPlan.shift() ?? null) : null;
          inserts.push({ rows, error });
          return Promise.resolve({ error });
        },
      }),
    },
  };
});

import { confirmShifts, isMissingTable, scheduleHref, validateScheduleInput } from "./shiftSchedules";
import type { PendingShift } from "./pendingShifts";

describe("isMissingTable", () => {
  it("recognizes a table that is not in the database yet", () => {
    expect(isMissingTable({ code: "42P01", message: 'relation "public.shift_schedules" does not exist' })).toBe(true);
    expect(isMissingTable({ code: "PGRST205", message: "Could not find the table 'public.shift_schedules' in the schema cache" })).toBe(true);
    expect(isMissingTable({ message: "Could not find the table" })).toBe(true);
  });
  it("does not treat other errors as missing", () => {
    expect(isMissingTable({ code: "42501", message: "permission denied" })).toBe(false);
    expect(isMissingTable({ message: "Failed to fetch" })).toBe(false);
    expect(isMissingTable(null)).toBe(false);
  });
});

describe("validateScheduleInput", () => {
  const ok = { organization_name: "Mercy", weekday: 2, hours: 4, starts_on: "2026-12-01", ends_on: null };
  it("accepts a good schedule", () => expect(validateScheduleInput(ok)).toBe(""));
  it("rejects bad input", () => {
    expect(validateScheduleInput({ ...ok, organization_name: "  " })).not.toBe("");
    expect(validateScheduleInput({ ...ok, weekday: -1 })).not.toBe("");
    expect(validateScheduleInput({ ...ok, weekday: 7 })).not.toBe("");
    expect(validateScheduleInput({ ...ok, hours: 0 })).not.toBe("");
    expect(validateScheduleInput({ ...ok, hours: NaN })).not.toBe("");
    expect(validateScheduleInput({ ...ok, hours: 24.5 })).not.toBe("");
    expect(validateScheduleInput({ ...ok, starts_on: "" })).not.toBe("");
    expect(validateScheduleInput({ ...ok, ends_on: "2026-11-01" })).not.toBe("");
    expect(validateScheduleInput({ ...ok, hours: 24 })).toBe("");
  });
});

describe("scheduleHref", () => {
  it("links a saved place by id and a free-text one by name", () => {
    expect(scheduleHref({ opportunityId: "abc", name: "X" })).toBe("/hours?schedule=1&src=tracker_accepted&opp=abc");
    expect(scheduleHref({ opportunityId: null, name: "My Clinic & Co" })).toBe("/hours?schedule=1&src=tracker_accepted&org=My+Clinic+%26+Co");
  });
});

describe("confirmShifts duplicate handling", () => {
  const shift = (scheduleId: string): PendingShift => ({
    key: `${scheduleId}|2026-12-01`,
    scheduleId,
    date: "2026-12-01",
    organization_name: "Mercy",
    opportunity_id: null,
    activity_type: "clinical_volunteering",
    care_level: null,
    hours: 4,
  });
  beforeEach(() => {
    inserts.length = 0;
    insertPlan = [];
  });

  it("writes the source schedule and date on each row", async () => {
    const res = await confirmShifts("u1", [{ shift: shift("a") }]);
    expect(res?.ids).toHaveLength(1);
    expect(inserts[0].rows).toMatchObject([{ source_schedule_id: "a", source_shift_date: "2026-12-01" }]);
  });

  it("treats a unique violation from a racing tab as already confirmed, not as a failure", async () => {
    insertPlan = [{ code: "23505" }, { code: "23505" }]; // batch fails, then the only row fails
    const res = await confirmShifts("u1", [{ shift: shift("a") }]);
    expect(res).toEqual({ ids: [], duplicates: 1 });
  });

  it("keeps the non-duplicate rows of a batch when one of them raced", async () => {
    insertPlan = [{ code: "23505" }, { code: "23505" }, null]; // batch, row a (dup), row b (ok)
    const res = await confirmShifts("u1", [{ shift: shift("a") }, { shift: shift("b") }]);
    expect(res?.ids).toHaveLength(1);
    expect(res?.duplicates).toBe(1);
  });

  it("still reports other insert errors as a failure", async () => {
    insertPlan = [{ code: "42501" }];
    expect(await confirmShifts("u1", [{ shift: shift("a") }])).toBeNull();
  });
});
