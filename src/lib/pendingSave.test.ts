import { beforeEach, describe, expect, it } from "vitest";
import { pendingSaveMessage, rememberPendingSave, takePendingSave } from "./pendingSave";

describe("pendingSaveMessage", () => {
  it("says what happened and why", () => {
    expect(pendingSaveMessage("Mercy Hospital")).toBe("Saved Mercy Hospital as you asked before signing in. We'll show changes on your dashboard.");
    expect(pendingSaveMessage(null)).toContain("Saved that place as you asked");
  });
});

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
