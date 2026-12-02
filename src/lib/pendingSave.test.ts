import { beforeEach, describe, expect, it } from "vitest";
import { rememberPendingSave, takePendingSave } from "./pendingSave";

describe("pendingSave", () => {
  beforeEach(() => sessionStorage.clear());
  it("is taken once", () => {
    rememberPendingSave("opp1", 1000);
    expect(takePendingSave(2000)).toMatchObject({ opportunityId: "opp1", action: "save" });
    expect(takePendingSave(2000)).toBeNull();
  });
  it("expires after 30 minutes", () => {
    rememberPendingSave("opp1", 0);
    expect(takePendingSave(31 * 60 * 1000)).toBeNull();
  });
  it("ignores junk", () => {
    sessionStorage.setItem("clinicalhours:pending-save", "{nope");
    expect(takePendingSave()).toBeNull();
  });
});
