import { describe, expect, it } from "vitest";
import { logHoursHref, statusFollowUp, typedHoursEntry, untrackedTypedHours } from "./nextStep";
import { addDaysISO } from "./rows";

const today = "2026-12-01";
const base = { kind: "clinicalhours" as const, appliedOn: null, followUp: null, hours: 0, loggedHours: 0 };

describe("statusFollowUp", () => {
  it("Applied stamps today when empty and offers a follow-up a week out", () => {
    expect(statusFollowUp(base, "Applied", today)).toEqual({ extraPatch: { applied_on: today }, offer: "follow-up", followUpDate: "2026-12-08" });
  });
  it("keeps an existing applied date and skips the offer when a follow-up exists", () => {
    expect(statusFollowUp({ ...base, appliedOn: "2026-11-01", followUp: "2026-12-20" }, "Applied", today)).toEqual({ extraPatch: {}, offer: null });
  });
  it("Accepted offers logging the first shift only when no hours are logged", () => {
    expect(statusFollowUp(base, "Accepted", today).offer).toBe("log-hours");
    expect(statusFollowUp({ ...base, loggedHours: 4, hours: 4 }, "Accepted", today).offer).toBeNull();
  });
  it("other statuses do nothing", () => {
    expect(statusFollowUp(base, "Waiting", today)).toEqual({ extraPatch: {}, offer: null });
  });
});

describe("helpers", () => {
  it("builds the log-hours link by saved id or by name", () => {
    expect(logHoursHref({ kind: "clinicalhours", opportunityId: "o 1", name: "A" })).toBe("/hours?log=1&opp=o%201");
    expect(logHoursHref({ kind: "custom", opportunityId: null, name: "My Clinic" })).toBe("/hours?log=1&org=My%20Clinic");
  });
  it("typed hours only count on own clinics, and become one dated entry", () => {
    expect(untrackedTypedHours({ kind: "clinicalhours", priorHours: 5 })).toBe(0);
    expect(untrackedTypedHours({ kind: "custom", priorHours: 0 })).toBe(0);
    expect(untrackedTypedHours({ kind: "custom", priorHours: 12 })).toBe(12);
    expect(typedHoursEntry({ name: "Clinic", appliedOn: "2026-10-01", priorHours: 12 }, today)).toMatchObject({
      custom_organization_name: "Clinic",
      hours: 12,
      entry_date: "2026-10-01",
      moment: "Imported hours at Clinic",
    });
    expect(typedHoursEntry({ name: "Clinic", appliedOn: null, priorHours: 3 }, today).entry_date).toBe(today);
    expect(typedHoursEntry({ name: "Clinic", appliedOn: "2027-01-01", priorHours: 3 }, today).entry_date).toBe(today);
  });
  it("adds days across month ends", () => {
    expect(addDaysISO("2026-12-28", 7)).toBe("2027-01-04");
  });
});
