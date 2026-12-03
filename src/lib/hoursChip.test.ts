import { describe, expect, it } from "vitest";
import { hoursChip } from "@/components/opportunities/opportunityUtils";

describe("hoursChip (round 7: bare 'Varies' on cards read as a status)", () => {
  it("turns a bare Varies into an hours phrase, not the status phrase", () => {
    expect(hoursChip("Varies")).toBe("Hours not listed");
    expect(hoursChip(" varies. ")).toBe("Hours not listed");
  });
  it("keeps real values and hides junk", () => {
    expect(hoursChip("4-8 hours/week")).toBe("4-8 hours/week");
    expect(hoursChip("Varies by role")).toBe("Varies by role");
    expect(hoursChip("")).toBeNull();
    expect(hoursChip("12.123456")).toBeNull();
  });
});
